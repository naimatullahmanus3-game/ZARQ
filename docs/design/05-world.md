# 05 — World, Maps, Weather, Operators

## Map structure

### v1 map: **"Quartermaster"** — 4 km × 4 km, 100 players

> **Prototype note.** The web slice uses a **1.6 km** greybox, not 4 km. The
> reason is density: the design doc's 4 km for 100 players implies ~16,000 m²
> per player, and a 500 m map for 16 players is 2.5× denser than that — which
> measurably produced a bloodbath (9–12 deaths in the opening minute, matches
> over in under 3 minutes). Scaling the map to 1.6 km restored the intended
> player density: opening-minute deaths fell to 0–2 and match length returned to
> the 17–20 minute band. **Density, not absolute size, is the design
> constraint** — and it is a lever the 100-player map must respect.

Structure is chosen to create *routes and choices*, not to fill area.

| Region | Share | Character | Purpose |
| --- | --- | --- | --- |
| **The Yard** (industrial/logistics) | 25% | Shipping containers, gantry cranes, forklifts, wide lanes | Long sightlines that are *broken* by cover — teaches long-range reads |
| **The Ridge** (mountains/highland) | 30% | Rock formations, ridges, tree cover, two bunkers | Verticality; high ground; long flanks |
| **Kestrel** (mid-rise city block) | 25% | 4–8 storey blocks, interiors, alleys, overpass | Close-range fights; interior combat; squad coordination |
| **The Vault** (abandoned facility) | 20% | Concrete halls, cooling towers, tunnels | High-risk high-reward loot; vertical, enclosed, ambush-heavy |

> **Prototype note — two maps.** The web slice ships **two** greyboxes so more
> than one combat profile is proven:
>
> | Map | Regions | Combat profile |
> | --- | --- | --- |
> | **Quartermaster** | Containers · Blocks · Ridge | Medium-range broken sightlines, close-range verticality, long-range high ground |
> | **Kestrel** | Spine · Yard · Underpass | A dense mid-rise city: narrow street canyons, container stacks, and a highway interchange with sparse cover and long sightlines |
>
> Kestrel is deliberately *denser* than Quartermaster. Measured (seed 2468):
> 19.9 min match, single winner, **0** deaths in the opening minute — the
> spread-out spawns and the 45 s opening looting window keep a dense map from
> becoming a bloodbath.

**Rules for map design:**

1. **Every region has a distinct combat profile** — range, sightlines, verticality.
   Players should be able to name the region from a screenshot.
2. **No region is a death trap.** Every region has at least two exits.
3. **Rotation time between adjacent regions: 90–150 seconds.** This is the number that
   makes the zone timings in `02-core-loop.md` work.
4. **Loft/rooftop access** exists in all regions, but the rooftop of a region is
   *visible from another region* — you are never fully safe above.
5. **Cover is 60% "hard"** (blocks bullets) and 40% "soft" (blocks line of sight but
   not bullets) — soft cover adds texture without creating false safety.

### The map evolves during a match (v1 narrow version)

Full dynamic map mutation is expensive. v1 ships **two** mutation systems only:

**A. Weather fronts.** A front (rain cell, dust storm, fog bank, lightning storm)
  sweeps across the map on a visible path. Effects: visibility, sound masking,
  and weapon handling modifiers (grip). Players can see the front approaching on
  the world map and hear it. **Readability is mandatory.**

**B. Structural collapse.** In the final two phases, a limited set of marked
  structures in the current zone collapses (pre-authored collapse points, not
  arbitrary geometry). This reshapes routes in the endgame — and it is telegraphed
  (dust fall, creaking audio, HUD warning) several seconds in advance.

**v2 candidate:** zone-front migration (structures on the next polygon edge become
  more valuable), destructible cover, and dynamic path hazards.

**C. Storm cells (prototype implementation).** A storm cell is a *published,
scheduled* area of denial: the schedule (time and position of every cell) is
generated from the match seed at match start, so a storm is a planning input
rather than a random slap. Each cell expands from a point, drifts, and damages
anything inside it (1.2/s, ramping to 1.8/s over its 40 s life, 110 m radius).
Bots leave a cell when they enter it and start moving away when a cell forms
within 45 m. The player gets the same information: a HUD warning inside 60 m
and a marked area on the minimap.

Measured effect (seed 909): cells spawn on schedule, damage applies inside,
bots evacuate. The cell is a *displacement* tool — it pushes a fight to
another location — not a second zone.

## Weather system

Dynamic weather is a *tactical* system, not decoration. Each weather type changes:

| Weather | Visibility | Sound | Handling | Counterplay |
| --- | --- | --- | --- | --- |
| Clear | 100% | full | 100% | — |
| Overcast | 100% | full | 100% | — |
| Light rain | 85% | footsteps −20% | 98% | DMRs regain value |
| Heavy rain | 60% | footsteps −40% | 95% | Close-range favoured |
| Fog | 40% | footsteps −30% | 100% | Audio cues become primary |
| Sandstorm | 45% | footsteps −35% | 92% | Dense cover favoured |
| Thunderstorm | 70% | footsteps −25% | 95% | Lightning flashes reveal positions (both ways) |
| Night | 55% | footsteps −15% | 100% | Optics and flares matter |

**Rule:** the weather timeline is published *in advance* for the whole match at the
start (forecast). So weather is a planning input, not a random slap — this preserves
"the world is a participant" without feeling arbitrary.

**Lightning** is a designed mechanic: strikes telegraph a location, illuminating
anything in a radius for ~80ms. It reveals *both* players. It's a shared event, a
moment of mutual vulnerability, and a great thing to clip for VYORA.

## Dynamic events (mid-match)

Events occur on a schedule with visible telegraphs, giving players reasons to move:

| Event | Trigger | Effect |
| --- | --- | --- |
| **Supply drop** | Random, ~2 per match | Crate with high-tier loot + a scanner; high risk, marked on map |
| **Orbital scan** | Late phases | A slow, sweeping beam reveals positions in a band — readable for both sides |
| **Structure breach** | Vault region | One wall in the facility collapses, opening a new route |
| **Jammer field** | Random | Disables scanners/optics within an area (not core sights) |
| **Convoy** | Random, roads | Moving armoured vehicle with a squad + loot, creating a moving fight |

## Operators

### Design decision (open question Q1)

At launch, operators are **loadout-defining but skill-neutral**: each operator brings
a passive that changes *how* you play (e.g. "sprint is quieter", "can deploy a
decoy beacon once per match", "carry one extra plate but reload 10% slower"). No
operator gets a stat advantage that a less-skilled player can't use.

### Operator framework

| Slot | Choice | Meaning |
| --- | --- | --- |
| Class | Assault / Scout / Support / Recon | Determines starting kit and passive family |
| Passive | 1 per operator | Small, always-on modifier |
| Tactical | 1 per operator, cooldown 60–120s | A single, learnable utility (flare, decoy, pulse, smoke) |
| Ultimate | Charged by team performance, 1 per match | High-impact, readable, telegraphed |

**Rules:** utilities are **information or space tools**, not damage multipliers. A
smoke that hides a squad is more interesting than an ultimate that deletes a team.
Ultimates are limited-use and create windows for counterplay.

**V1 roster: 8 operators** (2 per class), to allow permutations without balance
explosion.

## Cosmetics & identity

- Cosmetics must be **visibly distinct at 50m in bad light** — that is the only
  monetisation that matters in a tactical game. "Nice" is worthless; "readable" sells.
- **No functional skins.** No recoil or spread changes, ever, including in paid
  bundles. This is a trust contract with the audience.
- Seasonal cosmetic sets ship every ~10 weeks.

## Narrative & seasonal story

The story is **environmental and short**: a season is 10 weeks, told through
(a) operator voice lines, (b) map state changes (a facility starts working again,
a city block is evacuated), (c) 3–5 short "HONEY"-produced cinematics, (d) log
fragments and intel documents found in the world. No cutscene campaign, no story
menus. The narrative must never interrupt play.

## VYORA integration points (cross-doc)

| Point | What ZARQ produces | What VYORA does |
| --- | --- | --- |
| Auto-highlight | Detected moments (long-range kill, clutch, zone escape) | Clip extraction + publish |
| Clip metadata | Match id, mode, timestamp, operator | Link to public VYORA page |
| Community | — | Player uploads of ZARQ footage, discoverable in-game |
| Season recap | Season stats | Generated video summary |
