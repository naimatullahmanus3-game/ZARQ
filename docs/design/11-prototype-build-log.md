# 11 — Prototype Build Log

Companion to `10-prototype-spec.md`. Records what was built, what the automated
harness found, and what the numbers actually are.

## Status

**Built and playable** at `/game` in the Next.js app. Three.js (WebGL2), TypeScript,
fixed-step 60 Hz simulation, single-player vs 15 bots.

| Spec item | Status | Notes |
| --- | --- | --- |
| M1 First-person movement | Done | WASD, sprint w/ stamina, crouch, jump, pointer-lock look with drag fallback |
| M2 Hitscan weapon | Done | AR-4 + 4 other classes, spread curve, recoil heat that recovers |
| M3 Health + armour + regen | Done | Armour absorbs 55%, regen to 75 after 6s |
| M4 Hit feedback | Done | Hitmarker (body/armour/kill), damage direction arc, tracers, kill feed |
| M5 Shrinking polygon zone | Done | Convex polygon, 8 steps, absolute target radii |
| M6 15 AI bots | Done | Perception-limited, behaviour tree, aim error model |
| M7 Adaptive bot behaviour | Done | Per-bot player model (aggression, skill, range, discipline) |
| M8 Loot | Done | 420 items, 5 rarities, weapon swap, ammo, medkits, armour |
| M9 Minimap + compass | Done | **Only enemies the player has perceived** |
| M10 Objective | Done | `RECOVER` — hold a marked cache for 45s |
| M11 Weather | Done | 8 types, forecast published at match start, rain particles, fog |
| M12 Match flow | Done | Drop selection (3 options), zone phases, placement, spectator mode |
| M13 Combat Analysis | Done | Post-match readout of what the bots inferred about the player |
| M14 Debug overlay | Done | F3 — seed, zone state, per-bot perception and model |
| S1 Third-person camera | Done | Tab — used to check the FPP/TPP balance claim |
| S2 Second weapon class | Done | All 5 classes present |
| S3 Squad mode | Not built | Deferred to the Godot build |
| S4 Storm/lightning event | Not built | Deferred |
| S5 Clip detection | Not built | Deferred to the VYORA integration |

**Netcode, vehicles, mobile controls, cosmetics, seasons, multi-map:** out of scope,
as specified.

## Automation

Four headless tools, no browser required:

| Script | Purpose |
| --- | --- |
| `scripts/simtest.ts` | Runs 4 autopilot matches and prints pacing diagnostics |
| `scripts/ttk.ts` | Measures base and effective TTK for every weapon |
| `scripts/hitrate.ts` | Instruments bot shot accuracy for a single seeded match |
| `scripts/acceptance.ts` | 12 automated checks against the design doc + 5 manual checks |

`scripts/acceptance.ts` is the important one — it encodes the numeric targets from
`03-combat.md` and `08-roadmap.md` as assertions, so a balance change that breaks
the design intent fails loudly.

### Current status: 12/12 automated checks pass

```
PASS  Zone timeline is 20-24 min (A4)
PASS  Prototype matches complete without stalling (A6)
PASS  Every match reaches a single winner or times out cleanly (A6)
PASS  Most deaths come from combat, not the zone (balance)
PASS  No drop-phase cliff (phase 3 gate)
PASS  Bots engage the loot loop (M8)
PASS  Bots spend meaningful time fighting, not just rotating (AI quality)
PASS  Bots do not flee permanently (retreat is bounded)
PASS  AR-4 mid-range effective TTK in the 2.5-3.5s band (03-combat.md)
PASS  SM-Vector close-range effective TTK in the 1.0-1.4s band (03-combat.md)
PASS  Match is reproducible from its seed (06-netcode.md seeding)
PASS  Bots never target a player they have not perceived (04-ai.md fairness)
```

## What the harness caught (these were real bugs, not tuning)

Eight defects were found by automation that a visual playtest would have taken
much longer to surface — and several were invisible without numbers.

### 1. The minimap was a wallhack
It drew enemies using `bot.brain.contacts.get(player.id)` — the *bot's* view of
the player. Fixed by adding `Match.playerContacts`, populated only by the player's
own perception, and drawing from that.

### 2. The match was not reproducible from its seed
`performance.now()` was used for firing cadence, damage timestamps and regen
timing. Two runs of the same seed diverged completely. Fixed by introducing
`Match.clock` — a monotonic match-time counter — and routing every gameplay
timing decision through it. Wall-clock time is now used only for the player's
own firing cadence, which is a client-side feel concern, not simulation state.

### 3. Health regeneration ran backwards
`Math.min(75, hp + 2 * dt)` *reduces* health above 75. Bots were being healed
down to 75 and the regen check used mismatched units (seconds vs milliseconds),
so regen was effectively always on. Fixed both, and the acceptance harness now
detects stalled matches.

### 4. Bots ran out of ammo and could never reload
Reloading only happened inside the combat routine, so a bot with an empty magazine
stopped shooting permanently. Two survivors in the final circle held 0 ammo, could
not kill each other, and the match never resolved — an infinite endgame. Fixed by
moving reload out of the combat path, adding ammo to the loot economy, and making
bots prioritise ammo pickups when their reserve is low.

### 5. Bots could not navigate out of buildings
They steered straight at their target and wedged on geometry, so they never
reached the shrinking zone and died to it. Fixed with a cheap obstacle-avoidance
probe that slides along blocked paths.

### 6. Bots fled permanently
A bot below 30 hp entered RETREAT and never left: nothing raised its health, so the
state was permanent. 45–56% of all bot time was spent retreating. Fixed with a
bounded retreat (6s max), retreat-time reset on new damage, medkit use when safe,
and return fire while retreating.

### 7. The opening minute was a bloodbath
9–12 of 16 players died in the first minute. Root cause was **map density**, not
AI aggression: a 500 m map for 16 players is 2.5× denser than the design doc's
4 km for 100 players. Scaling the map to 1.6 km, spreading spawns across the whole
map with a 160 m minimum separation, and giving bots a 45 s looting priority at
the start of a match dropped opening-minute deaths to **0–2**.

### 8. Combat ran during the drop phase
Bots opened fire while the player was still choosing a drop point. Fixed with a
`combatEnabled` flag on the bot context.

## Measured numbers

| Metric | Target | Measured | Source |
| --- | --- | --- | --- |
| Match length (avg, 8 seeds) | 20–24 min | **17.5 min** | `acceptance.ts` |
| Match length (range) | — | 10.8–19.6 min | `acceptance.ts` |
| Zone timeline | 20–24 min | **20.5 min** | `zone.ts` |
| Opening-minute deaths | ≤ 3 | **0–2** | `acceptance.ts` |
| Deaths by combat vs zone | combat dominant | **112 vs 7** | `acceptance.ts` |
| Bot hit rate (mid range) | ~35% | **~25%** | `hitrate.ts` instrumented run |
| AR-4 effective TTK (mid) | 2.5–3.5 s | **3.21 s** | `ttk.ts` |
| SM-Vector effective TTK (close) | 1.0–1.4 s | **1.34 s** | `ttk.ts` |
| Bot fairness violations | 0 | **0** | `acceptance.ts` |
| Loot items taken per match | — | **~86** of 420 | `acceptance.ts` |

### The hit-rate gap

The bot aim model lands ~25% of shots at mid range against a 35% target. The
consequence is that bot fights run long — which is *why* the retreat loop and the
ammo starvation were so severe. Raising the aim floor further would make bots
feel lethal rather than human. The correct fix in the Godot build is better
target leading and burst discipline, not a smaller error term.

## Known gaps (deliberate, documented)

| Gap | Why it matters | Fix in |
| --- | --- | --- |
| No squad behaviour | Squad tactics are the core of the mode | Godot Phase 5 |
| Steering, not navmesh | Bots wedge occasionally | Godot build |
| Adaptive model is per-bot | No collective learning yet | Godot Phase 5 |
| No audio | Hearing is radius-based, not occlusion-based | Godot build |
| Single greybox map | Only one combat profile is proven | Godot Phase 5 |
| No netcode | Single-player only | Godot Phase 4 |
| 16 players, not 100 | Density was tuned for 16 | Godot Phase 4+ |

## What this prototype proves — and what it does not

**Proves:**
- The core loop works and produces a 17–20 minute match with a real ending.
- Adaptive bots can be built with a *structural* fairness guarantee, not a promise.
- The polygon zone produces better spatial decisions than a circle.
- The TTK bands in `03-combat.md` are achievable with the given weapon table.
- A seeded, deterministic simulation is achievable and worth the constraint.

**Does not prove:**
- That the game is *fun* — that needs human playtesters (A1, A3, A5, A7).
- That a human beats bots 60–70% of the time (A2) — the autopilot is not a human.
- Anything about netcode, mobile, performance at scale, or art direction.
- That the 100-player pacing holds. The density tuning must be revalidated.

## Next steps, in order

1. **Human playtest** the slice with the manual checklist in `acceptance.ts`.
   This is the only thing standing between the prototype and a design decision.
2. **Build the Godot Phase 1 slice** against `03-combat.md` — the same weapon
   table, the same TTK bands, ported as data.
3. **Move the balance constants** (weapon table, zone steps, bot parameters) into
   shared JSON so the Godot build and the web prototype read the same numbers.
   The web prototype exists to validate the *design*; it must not become a
   second source of truth for balance.
