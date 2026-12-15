# 10 — Prototype Spec (web vertical slice)

## Purpose

A **browser-playable vertical slice** that validates the core loop (shoot → loot →
rotate → survive → win) and, critically, the *differentiation*: adaptive bots and
readable world state.

**Why web and not Godot?** Three reasons:
1. It runs in this sandbox and is playable via a preview link — you can iterate and
   test today.
2. It isolates *design* questions (does the loop work? do bots feel fair? are the
   numbers right?) from *engine* questions, which Godot will answer later.
3. It's throwaway in code terms but not in knowledge terms. Build it to answer
   questions, not to be ported.

**Cost of the choice:** the web slice is not the game. Physics, netcode, asset
pipeline and mobile are untested by it. It validates *feel and structure* only.

## Stack

| Component | Choice | Note |
| --- | --- | --- |
| Runtime | Three.js (WebGL2) in the existing Next.js app | Three.js is the pragmatic pick: mature, typed, no engine download |
| Language | TypeScript | Matches the repo |
| State | Plain TS modules + a small event bus | No framework needed; avoid React re-render churn in the game loop |
| Rendering loop | `requestAnimationFrame` with fixed-step simulation (60Hz) + interpolated rendering | Deterministic sim, like the server design |
| Backend | None for the slice — all in-browser | The slice is single-player vs bots |
| Persistence | `localStorage` for the settings and a local "Combat Analysis" log | No account system in the slice |

**Hard rule:** the game loop runs **outside React**. React renders only the shell
(menus, HUD text is drawn in DOM but updated via direct DOM writes, not setState
per frame).

## Scope

### Must have (acceptance gates)

| # | Feature | Acceptance criterion |
| --- | --- | --- |
| M1 | First-person movement | WASD, shift-sprint (stamina), crouch (Ctrl), space jump, mouse look with pointer lock. Feels responsive: <50ms input-to-move |
| M2 | Hitscan weapon | One rifle: 24 body / 43 head damage, 640 RPM, 30 mag, reload, spread grows with sustained fire, recoil recovers |
| M3 | Health + armour + regeneration | 100 hp, armour absorbs 55%, regen to 75 after 6s |
| M4 | Hit feedback | Hitmarker (body/armour/kill variants), audio, damage direction arc, blood decal |
| M5 | Shrinking zone (polygon) | 8–12 vertex convex polygon, matches `02-core-loop.md` timings, renders as a wall shader, damage outside |
| M6 | 15 AI bots | Behaviour tree: seek loot → rotate to zone → engage → flank → suppress → retreat. Perception-limited (LOS + hearing) |
| M7 | Adaptive bot behaviour | Bots track each player's aggression/skill estimate and adapt (hold range vs push, flank earlier, retreat earlier). Visible via a debug overlay toggle |
| M8 | Loot | Ground items with 4 rarity tiers, pickup, weapon swap, 2 weapon slots |
| M9 | Minimap + compass | Zone polygon, self, known enemies (only what you perceived), objectives |
| M10 | Objective | One objective type (`RECOVER`) to prove the objective layer |
| M11 | Weather | At minimum: clear + heavy rain (visibility + sound masking + grip modifier) and a fog variant, with a visible forecast |
| M12 | Match flow | Drop (simplified: choose one of 3 spawn points), match start → zone phases → placement, result screen |
| M13 | Combat Analysis readout | Post-match: what bots inferred about you ("You fought 71% of engagements within 25m — bots adapted to hold range") |
| M14 | Debug overlay (toggle) | FPS, agent count, bot perception state, zone vertices, seed, hitbox log |
| M15 | Second map | A second greybox with a different combat profile, selectable from the start screen |
| M16 | Exportable feed | The VYORA highlight feed downloads as JSON |
| M17 | Collective model | A shared, match-level model learns the player's push lane from perceived-only observations and bots act on it. The post-match readout names the lane and the share, so the adaptation is legible |
| M18 | Telemetry export | A JSON-lines event stream the player can download; same event schema the live service would consume |

### Should have (if time)

| # | Feature |
| --- | --- |
| S1 | Third-person camera toggle (to validate the FPP/TPP balance claim) |
| S2 | Second weapon class (SMG) |
| S3 | Squad mode with 3 bots (duo/squad feel validation) — **built** |
| S4 | Storm/lightning event — **built** (storm cells) |
| S5 | VYORA-style clip detection → downloadable clip (web) to validate the highlight pipeline — **built** (rule-based detector) |

### Explicitly out of scope for the slice

Vehicles, mobile controls, real netcode, real matchmaking, cosmetics, seasons,
multi-map, level *art* (greybox only), full objective library, 100 players,
reconnection, VOIP.

## Map (greybox)

A single hand-built greybox, ~500m × 500m, divided into three regions to test the
"distinct combat profile" rule:

| Region | Combat profile |
| --- | --- |
| **Containers** | Medium range, hard cover lanes, broken sightlines |
| **Blocks** | Close range, interiors, verticality via stairs |
| **Ridge** | Long range, high ground, sparse cover |

Built with primitive geometry (boxes, ramps, a cylinder ridge) plus a generated
navmesh grid for bot pathing. Each region must be visually distinguishable by
lighting/colour (a cheap proxy for the art pass).

## Bot implementation (the part that matters)

### Minimum viable perception

- FOV 100°, range 120m, raycast against greybox colliders.
- Hearing: gunshots (radius 60m), footsteps (radius scaled by surface material),
  reload (12m).
- Confidence-decaying last-known-position memory (TTL 3–6s).

### Minimum viable behaviour tree

```
Root
├── if dead → nothing
├── if inZone == false → SEEK_ZONE (highest priority)
├── if threat.confidence > threshold → COMBAT
│   ├── if health < 30 → RETREAT/COVER
│   ├── if flank available and adaptiveProfile says player is camper → FLANK
│   ├── if distance > preferredRange → ADVANCE
│   └── else → ENGAGE (aim with error model, burst fire)
├── if objective nearby and assigned → OBJECTIVE
├── else → LOOT / ROTATE (toward zone centre-ish, toward cover between)
```

### Adaptive model (minimum)

Per bot, track for each engaged player: `aggression`, `skill`, `preferredRange`.
Adjust:
- `preferredRange` ← EMA of engagement distances.
- `aggression` ← EMA of push/withdraw behaviour.
- `skill` ← hit rate against that player.

Behaviour response:
- If the player is aggressive/close → bot increases preferred range, uses cover
  transitions, prefers the SMG-equivalent at close range, and holds fire longer.
- If the player is a camper (long-range, static) → bot takes flanking routes and
  approaches from behind cover.
- If the player is skilled (high hit rate on the bot) → bot breaks contact more
  often and prioritises the zone over the fight.

**Fairness assertions (automated in the headless-equivalent test):** a bot must
never target a player it has not perceived; a bot's damage output vs a
perception-matched human must be within the band defined in `04-ai.md`.

## Tech spike (do this first, 1–2 days)

Before any game features, verify:
1. Three.js renders a greybox with a moving camera at 60fps in the preview.
2. Pointer lock works inside the cross-origin iframe (this may require
   `allow="pointer-lock"` / permissions policy on the preview host — **verify early**,
   it is a known iframe limitation).
3. Pointer-lock input latency is acceptable.
4. `bun run typecheck` passes with the Three.js types installed.

If pointer lock is blocked in the iframe, fallback: **mouse-drag look** (no pointer
lock) — a real limitation worth knowing, and the reason to also test in a normal tab.

## Acceptance criteria for the slice

The slice is a success if, after a 20-minute playtest, the following are true:

| # | Criterion | How measured |
| --- | --- | --- |
| A1 | The core loop is fun enough to play twice back-to-back | Playtester chooses to replay unprompted |
| A2 | A human beats bots 60–70% of the time | Session telemetry over 20 matches |
| A3 | Bots are described as human-like, not cheating | Playtester interview: "did any death feel unfair?" — target ≤10% "yes" |
| A4 | Zone timings produce a 20–24 min match | Measured match length |
| A5 | Adaptive behaviour is *detectable* by a good player | In interview: "did you notice bots changing behaviour?" — target ≥50% "yes" |
| A6 | No unwinnable states (bot vs bot) | 500 simulated matches, no crash, no stalemate >5 min |
| A7 | The player can articulate their next objective within 5s of any death | Observation during playtest |

**Failure means redesign the loop, not polish the graphics.**

## Timeline estimate

| Chunk | Estimate | Depends on |
| --- | --- | --- |
| Tech spike | 1–2 days | — |
| M1 movement + greybox | 2 days | spike |
| M2/M3/M4 shooting + feedback | 2–3 days | M1 |
| M5 zone | 1–2 days | M1 |
| M6 bots (perception + tree) | 4–5 days | M1, M5 |
| M7 adaptive layer | 2–3 days | M6 |
| M8/M9 loot + minimap | 2 days | M1 |
| M10/M11 objectives + weather | 2 days | M5, M8 |
| M12/M13 match flow + analysis | 2 days | all |
| M14 debug overlay | 0.5 day | — |
| **Total (M1–M14)** | **~18–22 days** | |
| S1–S5 should-haves | +5–8 days | |

This is a **single-developer** estimate with the benefit of hindsight. Budget 50%
more.

## Suggested build order (dependency-correct)

1. Tech spike
2. Fixed-step loop + input + player movement + greybox
3. Shooting + health/armour + hit feedback
4. Zone (polygon, timings, damage, rendering)
5. Bots: perception → navigation → behaviour tree → aim error model
6. Adaptive model + debug overlay (**tune here, with the overlay open, every session**)
7. Loot + minimap + objectives + weather
8. Match flow + Combat Analysis
9. Playtest, gather telemetry, tune numbers
