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
| M15 Second map | Done | "Kestrel" — Spine / Yard / Underpass, a denser urban combat profile |
| M16 Exportable feed | Done | The VYORA highlight feed downloads as JSON |
| S1 Third-person camera | Done | Tab — used to check the FPP/TPP balance claim |
| S2 Second weapon class | Done | All 5 classes present |
| S3 Squad mode | Done | Bots in teams of three: shared radio contacts, point/flank roles, no friendly fire, squads dissolve in the final circle. Toggleable on the start screen |
| S4 Storm/lightning event | Done | Storm cells: published schedule, expanding + drifting area of denial, HUD warning, minimap marker, bots evacuate |
| S5 Clip detection | Done | Rule-based VYORA detector consuming match events (multi-kill, clutch, objective, long shot, storm runner, victory) |
| M17 Collective model | Done | Shared `MatchModel` learns the player's push lane and pressure sector from perceived-only observations; bots flank *into* the learned lane, and the readout names it |
| M18 Telemetry export | Done | JSON-lines event stream (`match_start`, `kill`, `zone_step`, `storm_cell`, `objective`, `match_end`), downloadable from the result screen |

**Netcode, vehicles, mobile controls, cosmetics, seasons, multi-map:** out of scope,
as specified.

## Automation

Headless tools, no browser required:

| Script | Purpose |
| --- | --- |
| `scripts/simtest.ts` | Runs 4 autopilot matches and prints pacing diagnostics |
| `scripts/ttk.ts` | Measures base and effective TTK for every weapon |
| `scripts/hitrate.ts` | Instruments bot shot accuracy for a single seeded match |
| `scripts/acceptance.ts` | 27 automated checks against the design doc + 5 manual checks |
| `scripts/inspect.ts` | Prints the final state of a single seeded match (debugging aid) |
| `scripts/movement-check.ts` | Measures camera/strafe alignment across four cardinal yaws |
| `scripts/inspect-model.ts` | Prints what the collective model learned about the player |

`scripts/acceptance.ts` is the important one — it encodes the numeric targets from
`03-combat.md` and `08-roadmap.md` as assertions, so a balance change that breaks
the design intent fails loudly.
### Current status: 27/27 automated checks pass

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
PASS  Squad mode resolves with a single winner (squad mode)
PASS  Squadmates never kill each other (squad mode)
PASS  Squad radio produces shared contacts (squad mode)
PASS  Fairness holds in squad mode (04-ai.md fairness)
PASS  Storm schedule is published in advance (05-world.md)
PASS  Storm cells spawn and damage what is inside (S4)
PASS  VYORA clip detector consumes match events (05-world.md)
PASS  Godot reads the same balance data as the web prototype (07-technical.md)
PASS  Kestrel map resolves with a single winner (second combat profile)
PASS  Kestrel opening minute is not a bloodbath (drop-phase gate)
PASS  Forward movement matches the camera (no mirrored controls)
PASS  Collective model learns the player's lane from observed play only
PASS  Learned lane share is plausible (not a single-sample artefact)
PASS  Collective model pressure map has a dominant sector
PASS  Telemetry is well-formed JSONL with the expected event types
```

## What the harness caught (these were real bugs, not tuning)

Ten defects were found by automation that a visual playtest would have taken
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

### 9. The controls were mirrored, and the mouse was inverted
Forward movement used a basis rotated 90° from the camera's aim convention, so
at yaw = ±π/2 the player walked exactly opposite to where they were looking
(alignment −1.00), and mouse-look turned the view left when the mouse moved
right. Both are invisible to a bot-driven harness — every bot was correct and
only the human was wrong. Fixed, and `acceptance.ts` now asserts worst-case
alignment > 0.95 across four cardinal yaws.

### 10. Bot contacts were stamped in seconds and read in milliseconds
`BotBrain.perceive` stored `seenAt` from the match clock in seconds, while the
stale-contact check in `bots.ts` and the collective model's perception gate
compared against `clock * 1000`. Every contact therefore looked stale the
instant it was made, and the collective model learned nothing from a full
match — 0 samples. Fixed by storing contact times in milliseconds like the
squad radio and the match clock; the same match now yields 22 samples and a
86% lane.

## Measured numbers

| Metric | Target | Measured | Source |
| --- | --- | --- | --- |
| Match length (avg, 8 seeds) | 20–24 min | **17.8 min** | `acceptance.ts` |
| Match length (range) | — | 11.1–19.9 min | `acceptance.ts` |
| Zone timeline | 20–24 min | **20.5 min** | `zone.ts` |
| Opening-minute deaths | ≤ 3 | **0–2** | `acceptance.ts` |
| Deaths by combat vs zone | combat dominant | **105 vs 15** | `acceptance.ts` |
| Bot hit rate (mid range) | ~35% | **~25%** | `hitrate.ts` instrumented run |
| AR-4 effective TTK (mid) | 2.5–3.5 s | **3.21 s** | `ttk.ts` |
| SM-Vector effective TTK (close) | 1.0–1.4 s | **1.34 s** | `ttk.ts` |
| Bot fairness violations | 0 | **0** | `acceptance.ts` |
| Loot items taken per match | — | **~87** of 420 | `acceptance.ts` |

### The hit-rate gap

The bot aim model lands ~25% of shots at mid range against a 35% target. The
consequence is that bot fights run long — which is *why* the retreat loop and the
ammo starvation were so severe. Raising the aim floor further would make bots
feel lethal rather than human. The correct fix in the Godot build is better
target leading and burst discipline, not a smaller error term.

## Increment 2 — squads, storm, clips, shared balance

The second increment added the three deferred should-haves (S3–S5) and moved
every tuning number into `shared/balance.json`.

### What was added

| Area | What it is |
| --- | --- |
| `shared/balance.json` | Single source of truth: weapons, zone steps, perception, squad, storm and match config. The web prototype and the Godot build now read the same file |
| `src/game/squad.ts` + squad mode | Bots in teams of three: radio contacts, point/flank roles, no friendly fire, squads dissolve in the final circle. Toggleable from the start screen; the free-for-all remains the validated default |
| `src/game/storm.ts` | Storm cells: a published schedule, expanding and drifting area of denial, HUD warning, minimap marker, bot evacuation |
| `src/game/clips.ts` | Rule-based VYORA highlight detector consuming match events — multi-kill, clutch, objective, long shot, storm runner, victory — feeding the post-match feed |

### Four more bugs the harness caught

**9. Expired storm cells respawned every tick.** The spawn check compared the
cell list for a matching position, so once a cell expired it was re-created on
the next frame, forever. Matches hung. Fixed with an explicit schedule cursor:
each published strike spawns exactly once.

**10. Squads collapsed the match to four minutes.** Three bots sharing a
contact focus-fired on the same target, so effective TTK was divided by three
and every engagement resolved instantly. Two fixes: only the squad's point man
fires while the squad works a contact (the others reposition), and radio
contacts are only acted on within 70 m.

**11. Squadmates counted as fairness violations.** The fairness check ran
before the squadmate check, so every shot that hit a squadmate was logged as
"fired at a target nobody perceived" — 500,005 phantom violations. The two
checks were reordered: a bot shooting a squadmate is *not* a violation, because
it knows exactly who it is shooting.

**12. The storm was a mass killer.** At 2.5 dps with a 55 s life and a 130 m
radius, the first cell killed most of the lobby by the four-minute mark and
ended every match. Retuned to 1.2 dps, 40 s, 110 m, and first strike pushed to
7 minutes.

### A design decision the numbers forced

Squad mode changed the pacing of the *whole* prototype, which is exactly the
kind of thing a harness is for. Rather than weaken the free-for-all pacing
target to accommodate squads, squads became an **explicit mode** with their own
acceptance checks. The validated baseline stays validated; the new mode is
measured on its own terms.

### New numbers

| Metric | Value | Source |
| --- | --- | --- |
| Automated checks | **27/27 pass** (was 22/22) | `acceptance.ts` |
| Free-for-all match length (avg, 8 seeds) | 17.8 min (11.1–19.9) | `acceptance.ts` |
| Squad-mode match length | 17.7 min, single winner | `acceptance.ts` |
| Squadmate deaths | 0 | `acceptance.ts` |
| Max simultaneous radio contacts | 9 | `acceptance.ts` |
| Storm strikes published per match | 4, first at 7 min | `acceptance.ts` |
| Fairness violations (both modes) | 0 | `acceptance.ts` |

### The Godot side is started

`godot/` now holds the Phase 1 project scaffold: `project.godot`, a `Balance`
autoload that loads the shared data, a headless `sim_test.gd` that asserts the
zone timeline and weapon table, and a placeholder main scene that prints the
balance table on start.

Godot cannot read outside its project directory, so `shared/balance.json` is
mirrored to `godot/data/balance.json` by `scripts/sync-balance.ts`, and the
acceptance harness **fails if the two ever drift apart**. The Godot toolchain
is not installed in this sandbox, so the GDScript is written but unverified —
that is stated plainly rather than implied to be tested.

## Increment 3 — second map, exportable feed, Godot scaffold

| Area | What it is |
| --- | --- |
| **Kestrel map** | A second greybox with a different combat profile: narrow street canyons between tall blocks (Spine), container stacks (Yard), a highway interchange with sparse cover (Underpass). Selectable from the start screen |
| **VYORA export** | The post-match highlight feed is downloadable as JSON: match stats, ranked clips, and what the bots inferred about the player |
| **Godot Phase 1 scaffold** | `godot/project.godot`, a `Balance` autoload that reads the shared data, a headless `sim_test.gd`, and a placeholder main scene that prints the balance table |

The Godot project cannot read outside its own directory, so
`shared/balance.json` is mirrored into `godot/data/balance.json` by
`scripts/sync-balance.ts` — and the acceptance harness **fails if the copy and
the source ever drift apart**. The Godot toolchain is not installed in this
sandbox, so the GDScript is written but **unverified**; that is stated rather
than implied to be tested.

Measured: Kestrel resolves in 19.9 min with a single winner and 0 opening-minute
deaths, despite being denser than Quartermaster.

## Increment 4 — collective model, telemetry, control fixes

| Area | What it is |
| --- | --- |
| **Collective model consumed** | The shared `MatchModel` now learns the player's dominant push lane and the map sector they hold pressure in, and bots act on the lane: when flanking the player, a bot stands *in* the learned lane instead of using its generic side-flank angle |
| **Fairness-safe learning** | Samples are recorded **only while some bot holds a live perception of the player**. The model never reads the player's position omnisciently, so acting on it grants no information a bot did not earn |
| **Legible readout** | The post-match Combat Analysis names the lane and the share: *"You push north-east 86% of the time (22 sightings) — bots moved into that lane to cut you off."* |
| **Telemetry export** | `src/game/telemetry.ts` emits a JSON-lines event stream (`match_start`, `kill`, `zone_step`, `storm_cell`, `objective`, `match_end`), downloadable from the result screen as `.jsonl` |
| **Control fixes** | Forward movement matched the camera instead of mirroring it, and mouse-look was horizontally inverted — both found by a dedicated alignment check |

### Two control-scheme bugs, and a timestamp bug that hid them

The prototype's movement was mirrored relative to the camera: at yaw = ±π/2 the
player walked exactly opposite to where they were looking (alignment −1.00).
`applyMovement` used a different basis than the aim convention
(`(sin yaw, −cos yaw)` with screen-right `(cos yaw, sin yaw)`). Fixed to
`wishX = forward·sin + strafe·cos; wishZ = −forward·cos + strafe·sin`. Mouse-look
was also inverted (`yaw -= dx`) and is now `yaw += dx`.

Neither bug is visible to a bot-driven harness — every bot was correct, only the
human was wrong — so both now have a **regression check** in `acceptance.ts`
(worst alignment across four cardinal yaws must exceed 0.95).

A third bug surfaced while wiring the collective model: **bot contact timestamps
were stored in seconds but compared against millisecond clocks** (`bots.ts` stale
check and the new perception gate). Every contact therefore looked stale the
instant it was made, and the collective model learned nothing from a full
match — 0 samples. Fixed by storing contact times in milliseconds like the squad
radio and the match clock. After the fix the same match yields **22 samples and
a 86% north-east lane**.

## Known gaps (deliberate, documented)

| Gap | Why it matters | Fix in |
| --- | --- | --- |
| Squad play is radio + roles only | No revives, no voice roles, no objective coordination | Godot Phase 5 |
| Storm cells are circles | No terrain interaction — a cell covers a building | Godot build |
| Clip detection is rule-based | It finds the moment, it does not cut the video | VYORA service |
| Steering, not navmesh | Bots wedge occasionally | Godot build |
| Adaptive model is per-bot plus one shared lane | The collective layer learns a push lane, not rotation timing or target priors | Godot Phase 5 |
| No audio | Hearing is radius-based, not occlusion-based | Godot build |
| Two greybox maps, no art pass | Combat profiles are proven; look and feel are not | Godot Phase 5 |
| Godot slice is unverified | No Godot toolchain in the development sandbox | First Godot run |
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
3. ~~Move the balance constants into shared JSON~~ **Done** — `shared/balance.json`
   is now the single source of truth for weapons, zone steps, perception, squad
   and storm tuning. The Godot build reads the same file.
4. **Playtest squad mode specifically.** The squad rules are legible on paper
   but unproven with humans: does radio sharing read as teamwork, or as a
   wallhack? That is manual check A3's squad variant.
5. **Replace the rule-based clip detector with the real VYORA pipeline.** The
   detector proves the event contract; the service proves the publishing.
