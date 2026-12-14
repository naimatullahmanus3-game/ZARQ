# 08 — Roadmap (revised)

## What changed from the original proposal

| Original | Revised | Why |
| --- | --- | --- |
| 01 Core engine → 02 Combat → 03 BR prototype → **04 Multiplayer** | 03 BR prototype (bots) → **04 Netcode on top of a stable sim** | Netcode is constrained by gameplay; building it against a moving gameplay target guarantees rework |
| 100 players eventually | **16 (bots) → 24 real → 64 → 100** | Incremental; each step surfaces a different bottleneck |
| Multiplayer "small online matches" | Explicit: **dedicated server from day one**, 24 real players | "Small online matches" with P2P is a trap you don't want to walk back from |
| — | **Added: headless match simulation harness** | Tunes balance across hundreds of matches in minutes; the highest-leverage tool in the project |
| — | **Added: telemetry schema + balance dashboard** | Required by adaptive bots, weapon balance, and matchmaking fairness |
| 05 Expansion → 06 Commercial release | Same, with gates added | Content without a monetization/ops spine is a hobby |

## Phase 0 — Pre-production (this document)

**Exit criteria:** design docs approved; name cleared for trademark in class 9/41;
toolchain installed (Godot 4 pinned, Blender, Git LFS); repository + CI created.

**Output:** the doc set you're reading now.

## Phase 1 — Core engine (Godot)

Movement (walk/sprint/crouch/prone/vault/mantle), first & third person cameras,
basic physics + collision, weapon handling (viewmodel, sway, recoil, spread model),
stamina, hit registration, health/armour model.

**Exit criteria:**
- Movement feels good in a greybox at 60fps; no camera clipping; prone/blend works.
- The gunplay prototype (from `03-combat.md`) hits TTK targets ±15% in the headless
  sim, and a human tester confirms the mid-range duel TTK feels right.

**Status:** started. `godot/` holds the project scaffold, the `Balance` autoload
that reads `shared/balance.json` (mirrored into `godot/data/` by
`scripts/sync-balance.ts`, with a drift check in the acceptance harness), a
headless `sim_test.gd` that asserts the zone timeline and weapon table, and a
placeholder main scene. The Godot toolchain is not installed in the development
sandbox, so the GDScript is **unverified** — that is the first thing to run
when a Godot 4 binary is available.

## Phase 2 — Combat complete

Full weapon set (6 classes), attachments, loot tiers, inventory, drop/death-cache,
reload animations, hit feedback channels, melee, armour plates, healing items,
bleeding, footsteps with material awareness.

**Exit criteria:** all feedback channels implemented; TTK matrix validated; audio
mix passes on headphones and phone speaker.

## Phase 3 — Battle Royale prototype (offline, bots)

Map "Quartermaster" greybox → art pass later; zone polygon system; loot generation
(seeded); drop phase; objectives (3 templates); bot system (behaviour trees, perception,
aim error model); match flow and scoring; **headless match sim harness**.

**Exit criteria:**
- 500 headless bot-only matches complete with no crashes and no unwinnable states.
- Placement distribution is roughly bell-shaped: no cliff where 20% of players die
  in the first 90 seconds (drop-phase balance check).
- Median match length 20–24 min.
- A human playtest session confirms a *human* beats bots ~60–70% of the time at
  medium skill — the fairness check.

## Phase 4 — Multiplayer (the hard one)

Dedicated server (headless Godot export), authoritative sim, lag compensation,
AOI, prediction/reconciliation, disconnect bot takeover, anti-cheat heuristics,
Docker + deployment, load test at 24 concurrent players.

**Exit criteria:** 100ms RTT / 3% loss soak test of 2h shows no desyncs; kill
feed correctness across 5,000 simulated engagements; server tick budget < 8ms.

## Phase 5 — Expansion

Vehicles, squads (duo → squad → 4), operator roster (8), full map art, weather
system, dynamic events, adaptive-bot model v1 (per-match), objectives library
growth, third & fourth map regions.

## Phase 6 — Commercial release

Mobile port (control scheme, touch UI, device perf matrix), cosmetics pipeline,
season structure + Season 1 content, VYORA highlight integration, onboarding and
tutorial, store pages, moderation & sanctions tooling, live-ops dashboards.

## Phase 7 — Post-launch

Persistent map vs discrete maps (Q2), matchmaking fairness algorithm, full learning
bots (v2), seasonal narrative pipeline (HONEY), console assessment (Godot's
console gap is real — this is a business decision, not a tech one).

## Explicitly deferred (and why)

| Deferred | Reason |
| --- | --- |
| 100 players in one match | Cost; the content and netcode don't exist yet. Not the thing that makes the game good |
| Vehicles | Large implementation cost, and they can trivially break a BR's flow. Only after the core loop is proven fun |
| Real-time voice | Moderation + netcode cost; pings suffice for v1 |
| Kernel anti-cheat | Impossible on mobile (our target). Server authority + behavioural detection is the honest plan |
| Full learning bots | Needs telemetry data that only exists after months of matches. Ship the *data collection* in Phase 3, the model in Phase 5 |
| Matchmaking fairness algorithm | Useless at small player counts. Design the algorithm, ship it when the population justifies it |

## Risk register

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Godot mobile performance insufficient | Medium | High | Test on low-end Android in Phase 1, not Phase 6. Fallback: a separate lightweight mobile build with reduced scope |
| Core loop not fun (the real risk) | Medium | Fatal | Phase 3 exit criteria include human playtest gates; a failed gate means redesign, not polish |
| Bots feel unfair / cheating | Medium | High | Fairness rules in `04-ai.md`; the "Combat Analysis" readout turns hidden adaptation into a teaching tool |
| Netcode desync | Medium | High | Seeded determinism, shared simulation module, headless soak tests from day one |
| Scope creep into AAA content | High | High | Non-goals in `01-vision.md`; every feature must map to a pillar |
| Art quality gap vs PUBG | High | Medium | Do not compete on fidelity; compete on systems. Cinematic *lighting* is achievable; AAA *asset volume* is not |
| Small player base / matchmaking | High | High | Bot-rich matches at low populations (bots are good, not a failure mode — make them a feature) |
| Solo dev burnout | Medium | High | Milestone gates; ship Phase 3 publicly as a vertical slice early |
