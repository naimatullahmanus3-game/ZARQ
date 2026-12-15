# 07 — Technical

## Engine decision: Godot 4 — confirmed, with conditions

Godot 4 is right for the reasons stated (open source, royalty-free, lightweight, strong
2D/3D tooling, good C++ GDExtension path). Conditions:

| Condition | Reason |
| --- | --- |
| **Renderer: Forward+ (Vulkan)** for PC, **Mobile renderer** for mobile, **Compatibility (OpenGL3)** only as a low-end fallback | "Vulkan / Compatibility" was ambiguous in the original proposal; they are not interchangeable. Three targets, three configs |
| **C# vs GDScript**: GDScript for gameplay iteration speed; **C++ (GDExtension)** only for hot paths (netcode packets, physics broadphase, AI perception) | GDScript is ~5–20× slower; a 30 Hz server sim with 100 entities needs the C++ path for networking at minimum |
| **Third-party server build** (Godot headless export) | Dedicated servers need no rendering |
| **Determinism**: physics must be deterministic across server and client for prediction — this is a hard constraint on which physics features you use | Godot's physics is deterministic on the same binary/platform, but not across different platforms; so shared-prediction code must avoid platform-dependent float behaviour (see below) |
| **Asset pipeline**: Blender → glTF → import with a standard material set | 3D asset interchange |

### Godot-specific risks to plan around

1. **Mobile support in Godot 4 is improving but still the weakest platform.** Vulkan
   on Android is not uniform. Budget for a fallback path and test on a real device
   matrix early, not at the end.
2. **No official console support** — irrelevant now, but note that "PC + mobile" is
   the console-free path.
3. **Shader variants**: Forward+ has more shader permutations than Compatibility;
   keep a material budget.
4. **Determinism**: float precision differences between server (Linux) and client
   (Windows/Android) break prediction. Mitigation: run the **simulation-critical
   movement code in fixed-point or integer arithmetic** where possible, and/or
   accept server-authoritative correction with a small rubber band (the standard
   approach: client predicts, server snaps with a smooth correction).

## Rendering & performance budget

Targets: **PC 1080p / 60fps mid-spec (GTX 1660 / RX 5500XT)**, **PC 1440p / 60fps
on target high-spec**, **mobile 720p / 30fps** (low-end Android) to 1080p/60 (flagship).

| Metric | PC budget | Mobile budget |
| --- | --- | --- |
| Draw calls | ≤ 1,200 | ≤ 400 |
| Triangles (visible) | ≤ 3.5M | ≤ 900k |
| Materials / unique shader instances | ≤ 250 | ≤ 90 |
| Textures resident | ≤ 4 GB | ≤ 900 MB |
| Lights (real-time, shadowed) | ≤ 4 cascaded | ≤ 1 (baked + 1 dynamic) |
| Shadow resolution | 2048–4096 cascaded | 1024 |
| Post-processing | TAA, SSAO (optional), bloom (quality-gated), tone map | Tonemap + FXAA only, optional bloom |
| Draw distance | 400–600m with LOD + occlusion | 120–200m aggressive LOD |
| **Network tick** | 30 Hz sim / 20 Hz snapshot | 30 Hz (device-driven tick rate option) |

**Occlusion culling is mandatory** for a 4 km map. Use Godot's `VisibilityRange` LOD +
a baked occlusion solution, or split the world into streamed chunks.

**Weather must not cost much**: rain as a GPU particle system at low particle counts +
screen-space wetness, fog as a cheap volumetric-less depth fog. No real volumetric
clouds. Lightning = a single directional flash + audio.

### Lighting & art direction

"Realistic cinematic" on a game budget means:
- **Baked lighting** for interiors and static geometry (lightmaps / SDFGI baked).
- One directional sun with cascaded shadows + screen-space contact shadows.
- Post: ACES tonemap, filmic bloom, subtle vignette, colour grading LUT per map
  region (so Kestrel reads different from The Yard).
- **No real-time reflections** on mobile; use probes sparingly on PC.

## The tooling stack

| Area | Choice |
| --- | --- |
| Engine | Godot 4.x (pin the exact minor version — Godot's API churns) |
| Language | GDScript + C++ GDExtension (godot-cpp) for hot paths |
| DCC | Blender (Blender 4.x LTS), plus Substance for materials |
| Version control | Git + Git LFS for binary assets |
| Version control hosting | GitHub (private repo, branch protection, CI) |
| Asset pipeline | glTF 2.0 export, custom Blender export scripts, headless Blender render for bake jobs |
| Database | PostgreSQL (with a migration tool — see the database skill) |
| ORM / access | Drizzle ORM (typed, matches the web stack) or raw SQL via a typed client |
| CI | GitHub Actions: import test, headless server boot test, unit tests, build artefacts |
| Dedicated servers | Godot headless export → Docker image → managed cloud |
| Observability | Sentry (crashes), Prometheus + Grafana (server metrics), structured logs |
| Analytics | Custom event pipeline into the time-series store (see `06-netcode.md`) |

**Important:** the current web app in this repository is Next.js. The game is a
separate codebase (Godot). The web app's role is: **marketing site, patch notes,
player stats/dashboard, VYORA integration surface, and possibly a web-based playable
prototype**. Keep them in separate repositories or at least a strict `game/` boundary —
do not mix a Godot project into a Next.js app.

## Data model (initial)

PostgreSQL schema sketch:

```
users            (id uuid pk, external_id, created_at, display_name, country, ...)
accounts         (user_id pk/fk, platform, platform_id, last_seen)  -- platform auth
operators        (id, class, name, passive_id, tactical_id, ultimate_id)
loadouts         (id, owner, name, primary_id, secondary_id, attachments[], cosmetics{})
inventory_items  (id, owner, item_def_id, tier, quantity, acquired_at)
match_definitions(id, seed, mode, map_id, started_at, ended_at, player_count)
match_players    (match_id, user_id, team_id, kills, deaths, damage, placement, ...)
player_stats     (user_id, weapon_id, shots, hits, kills, damage, time_to_first_kill)
telemetry_events (id, user_id, match_id, ts, kind, payload jsonb)  -- rollups at 90d
unlocks          (user_id, cosmetic_id, source, granted_at)
```

**Item definitions and weapon stats belong in versioned JSON/YAML files in the repo**,
not the database — they are design data, need code review, and are diffable. The
database holds *instances* and *player progress*.

## Balance data is shared, not duplicated

`shared/balance.json` is the single source of truth for weapons, zone steps,
perception, squad and storm tuning. The web prototype (`src/game/balance.ts`)
and the Godot build read the same file, so the two cannot drift apart.

Rule for the project: **a tuning number lives in `shared/balance.json` or it
does not exist.** Behaviour code may read it; behaviour code may not set it.

## Telemetry (designed in from v1)

The prototype emits a **JSON-lines event stream** — one JSON object per line,
each with a stable `type` field and a match-time `t`:

```
{"t":0,"type":"match_start","seed":4242,"map":"quartermaster","operators":16}
{"t":312.5,"type":"kill","killer":"Operator-3","victim":"You","weapon":"DMR-Lance","distance":88,"remaining":4}
{"t":420,"type":"zone_step","step":1,"scale":0.72,"damage":1.2}
{"t":1330,"type":"match_end","placement":3,"duration":1330,"lane":"north-east"}
```

Event types in the prototype: `match_start`, `kill`, `zone_step`, `storm_cell`,
`objective`, `match_end`. The player can export the stream from the result
screen ("Export telemetry"), which downloads a `.jsonl` file.

This is deliberately the same shape the live service would consume
(`telemetry_events` table, `kind` + `payload jsonb`). Retrofitting telemetry
later is painful and the data decays, so the schema is designed in from the
start — the Godot build writes the same event types.

## Testing strategy

| Layer | Tool | What it covers |
| --- | --- | --- |
| Simulation unit tests | GUT / gdUnit4 (Godot) | Zone polygon generation, damage calc, seed reproducibility, loot tables |
| Headless match sim | Custom (Godot headless) | Run 500 matches with all bots; assert no crashes, TTK distribution in range, zone always solvable |
| Netcode tests | Custom | Latency emulation (e.g. 50/120/200ms + 3% loss), desync detection, rewind correctness |
| Performance | Godot profiler + CI frame-time budget test on a target machine | Draw calls, tick time |
| Balance | Telemetry dashboards | Weapon pick/win matrix, TTK percentiles |

**The headless bot-only match sim is the highest-leverage test in the project**: it
lets you tune zone timings, loot rates and bot skill across hundreds of matches in
minutes. Build it early (it falls out of the bot work anyway).

## Build & release

- Three export presets: `PC (Windows/Linux)`, `Mobile (Android/iOS)`, `Server (headless)`.
- Signed Android (AAB) + iOS (IPA) builds; PC via Steam or itch.io later.
- Patch system: for PC, ship content patches via the launcher; mobile is locked to
  store updates (design consequence: **no live content patching on mobile** — keep
  mobile on a 4–6 week cadence).
