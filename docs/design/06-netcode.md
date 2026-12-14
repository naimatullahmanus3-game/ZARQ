# 06 — Netcode

## The core decision

**Authoritative dedicated servers**, as proposed. This is correct and non-negotiable for
a tactical shooter: the client cannot be trusted with hit detection, loot rolls, zone
state, or match results.

But the practical reality:

- Your hardware cannot host these. Plan for rented/managed instances later.
- v1 does **not** need 100 players online. Start at **16 players** (all bots) to
  validate the *feel*, then **24 real players**, then scale.

### Simulation authority split

| System | Authority | Notes |
| --- | --- | --- |
| Movement, firing, hit detection | Server | Client sends input, not positions |
| Player position | Server (client-predicted locally) | Client predicts, server reconciles |
| Loot generation | Server | Seeded per match, reproducible |
| Zone geometry | Server | Seeded; client renders the same polygon |
| Bot brains | Server | See `04-ai.md`; all bots authoritative |
| Cosmetics, UI, audio, particles | Client | Pure presentation |
| Damage, armour, healing | Server | Single source of truth |
| Match results, XP, unlock progress | Server | Never client-reported |

## Transport & sessions

- **Transport:** UDP for game state (custom reliable-ordered-unreliable mix),
  reliable channel for events (pickups, inventory ops, results).
- **Server tick:** 30 Hz simulation, 20 Hz snapshot broadcast (delta-compressed),
  client renders interpolated between snapshots.
- **Prediction & reconciliation:** client predicts local player movement using the
  same movement code as the server (shared module — GDScript module or a C++ shared
  library; do not reimplement in two languages).
- **Entity interest management (AOI):** the server only sends entities within an
  interest radius; "relevant entities" per client. This is what makes 100 players
  feasible at all.

## Lag compensation

- **Server keeps a 1.0s history buffer** of client positions.
- On a hit report, the server rewinds the target to the reported shot's timestamp,
  clamped to the rewound window, then tests the shot.
- **Rewind clamp is capped** so a laggy player cannot be shot at their *old* position
  indefinitely: cap = min(client latency estimate + 50ms, 250ms).
- **Anti-spoof:** the server validates shot origin against the shooter's *current*
  position and validates max weapon range; a report that implies travelling
  faster than physically possible is rejected.

**The design consequence that binds the combat doc:** lag compensation makes hits feel
fair for the *shooter*, which means the *victim* can be shot behind cover. That is why
`03-combat.md` requires real penetration values and no wallhacks — the game's fairness
story must be "cover works", not "the server is right".

## Client-side performance & prediction of "the fake feel"

The #1 complaint about shooters is "I shot first but I died". Mitigations, in order of
cost:

1. **Feedback latency:** hitmarker + audio within 1 frame of the server ack. The
   *perceived* TTK must be lower than the real TTK — the player should feel the
   confirmation before the death screen.
2. **Damage indicators** showing direction and magnitude.
3. **Death recap**: a 3-second kill replay (server-recorded) shown on the death screen.
   This is a retention feature and a learning tool — ship it early.

## Match lifecycle (server side)

```
lobby → matchmaking(seed, skill) → server alloc → drop → simulate(tick 30Hz) → results → persist → lobby
```

**Match seeding:** a single integer seed per match drives map, loot, zone polygon,
weather, and objectives. This means:
- The server can reproduce any match from the seed (replay + bug reports).
- Clients don't need to sync these separately — they derive them from the seed.
- This is a huge engineering simplification. Do it from day one.

## Anti-cheat posture (honest, not magical)

At launch there is no kernel-level anti-cheat and no attempt at one. The posture:

| Threat | Mitigation |
| --- | --- |
| Speed hack / teleport | Server-side movement validation, max-speed clamp, position sanity checks |
| Memory editing (health, loot) | Values exist only server-side; client renders a prediction |
| Aimbot | Behavioural heuristics (too-consistent hit patterns), optional later ML classifier. Also: telemetry flags anomalies for review |
| Wallhack / ESP overlay | Not preventable technically. Detect by impossible-information behaviours (tracking a hidden target) |
| Teaming / cross-play abuse | Behavioural scoring + sanctions |
| Packet flooding | Rate limiting, token buckets |

**Long-term:** given the target platforms (PC + mobile), the realistic anti-cheat is
**server authority + behavioural detection + stat-based sanctions**, not kernel
anti-cheat. Be explicit about this in the roadmap; do not promise something you
cannot ship. Mobile makes kernel anti-cheat impossible anyway, so designing around it
is correct, not a compromise.

## Voice comms (open question Q6)

v1: **ping wheel + text quick-chat**, no voice. Voice is a huge moderation and
netcode cost. Design the audio pipeline to allow voice later without rework (channel
slots reserved).

## Storage & persistence

| Data | Where | Retention |
| --- | --- | --- |
| Player profile, unlocks, rank, stats | PostgreSQL | permanent |
| Match result & XP | PostgreSQL | permanent (for progression + leaderboards) |
| Match replay seed + inputs | Object storage (compressed) | 30 days hot, then archive |
| Telemetry (movement, engagement, bot model) | Time-series store (or Postgres + rollups) | 90 days raw, then aggregate |
| Clips / VYORA uploads | Object storage + CDN | permanent |

**Telemetry is not optional** — it is the fuel for the adaptive bots, the balance
telemetry in `03-combat.md`, and matchmaking fairness. Design the schema before you
need it.

## Failure modes to plan for

| Failure | Behaviour |
| --- | --- |
| Server crash mid-match | Clients return to lobby with a "match ended" screen; no progress penalty (avoid punishing players for our failure) |
| Host migration | Seamless migration for dedicated servers: keep the session on a shared process or support session hand-off |
| 15s+ network hitch | Client enters "stalled" state, shows a black HUD + "reconnecting"; input is buffered, not dropped |
| Clock drift between clients | Server time is authoritative; clients never simulate outcome |
| Player disconnect | Bot takeover (see `04-ai.md`) |
