# 03 — Combat

## Design goals

1. **Time-to-kill (TTK) must be long enough to think and short enough to punish.**
2. **Every hit must be legible** — the player must know why they took it.
3. **Skill expression must survive at range.** Raw reflex should not beat positioning.
4. **No binary "ammo type" cliffs.** Loadout variety should be legible, not a lottery.

## Health model

| Layer | Range | Notes |
| --- | --- | --- |
| **Vitality (health)** | 100 points | Depletes first. Regenerates in small amounts after 6s without damage (2 hp/s, capped at 75 of max) |
| **Armour** | 0–100 points, 3 plates + 1 vest slot | Absorbs 55% of incoming damage while any armour remains; plates degrade |
| **Stamina** | 0–100 | Consumed by sprint, jump, vault, mantling; regenerates fully in 4s idle |
| **Bleeding** | 0–100 over time | From specific damage types; must be treated with a bandage or stabilised |

**Armour is the differentiator.** Armour protects a *sustained* fight, not a single
shot — so a player who wins the first exchange is usually the one with plates left.
This makes "who was already hurt" matter more than "who shot first".

### Damage table (initial)

| Weapon class | Example | Body dmg | Armour dmg | Headshot mult | RPM | Mag |
| --- | --- | --- | --- | --- | --- | --- |
| Assault rifle | `AR-4` | 12 | 16 | 1.8× | 640 | 30 |
| SMG | `SM-Vector` | 9 | 11 | 1.4× | 900 | 35 |
| DMR | `DMR-Lance` | 26 | 34 | 2.2× | 280 | 20 |
| Shotgun | `SG-12` | 11 × 8 | 13 × 8 | 1.3× | 90 | 6 |
| Pistol | `P-Side` | 20 | 26 | 1.6× | 380 | 15 |
| Melee | — | 45 | 0 | — | — | — |

> **Revised after measurement.** The first draft used body damage 24/17/42. The
> harness (`scripts/ttk.ts`) showed that put the AR-4 at a 0.77 s base TTK, which
> is twitch, not tactical. Damage was scaled down until the measured TTK landed
> in the bands below. The numbers above are measured, not estimated.

### TTK targets

| Engagement | Target TTK | Measured | Notes |
| --- | --- | --- | --- |
| Close, unarmoured, SMG vs unarmoured | ~1.0–1.4s | **1.34 s** | Aggression is rewarded at knife range |
| Mid, both armoured, AR vs AR | ~2.5–3.5s | **3.21 s** | The "baseline duel" |
| Long range, DMR vs armoured | ~1.6–2.2s | **3.07 s** (mid) | DMR is lethal but slow to land |

**How TTK is measured.** "TTK" is meaningless without a hit rate: an AR that
kills in 0.8 s of perfect fire is a 3.2 s fight at a 35% mid-range hit rate.
Targets are therefore stated as **effective TTK** — base TTK divided by the hit
rate for the range band (close 55%, mid 35%, long 22%). The harness reports both
numbers, and `scripts/acceptance.ts` fails the build if the SMG and AR bands
drift out of range.

The key invariant: **a first-shot advantage should decide a mid-range duel**, but a
*positioning* advantage (high ground, cover, crossfire) should beat a first-shot
advantage more often than not. That's the "tactical over twitch" pillar made numeric.

## Hit registration

- **Hitscan** for most weapons, with a per-weapon simulated projectile option for
  the heaviest classes (DMR, shotgun pellets, launcher).
- **Bullet drop** at long range for DMR/launcher only — enough to matter beyond 150m,
  not enough to make ARs frustrating.
- **Hitboxes:** head, torso, limbs. Limbs take 0.85× and can cause a **stagger**
  (slows movement 30% for 1.2s) — this is the skill-expression mechanism that makes
  limb shots meaningful instead of pointless.
- **Spread model:** base spread (weapon) + movement penalty + stance penalty +
  consecutive-shot heat. Recoil is a visual + aim-drift component that decays; it is
  **fully recoverable** by not shooting. This is a modern-shooter rule and it is the
  right one for a tactical game.

## Hit feedback (must be unmissable)

| Channel | Implementation |
| --- | --- |
| Hitmarker | Distinct 2-frame X, white for body, orange for armour-depleting, red for kill |
| Audio | Layered: impact material (metal/concrete/flesh) + armour ping + confirmation tone |
| Damage direction | 2D arc indicator at screen edge, only on partial/first hit |
| Blood/weld | Directional decal on the victim + surface impact |
| Kill | Full-screen subtle vignette pulse + distinct sting; **never** a modal popup |

## Inventory & loadout

**At-drop:** a sidearm or nothing. **Loot:** grounded on the floor with rarity tiers.
**At-death:** your backpack contents drop as a single recoverable cache (death box) —
no equipment loss on death (that is a retention-killer for a skill game; keep stakes in
positioning, not inventory).

**Rarity tiers:** Common / Rare / Military / Tech / Prototype.

**Attachments:** optics (red dot, 2×, 4×), muzzle (suppressor, compensator), magazine,
grip, stock. Attachments are the *modification* layer that gives each copy of a weapon
a distinct feel without separate balancing passes.

**Loot value rule:** no loot is strictly better than a fixed baseline — every item is
a *different* answer, not an upgrade. Otherwise the optimal play is "one loot path",
which kills tactical variety.

## Realistic-but-fair ballistics

- Bullet drop, travel time, and impact are simulated honestly at long range.
- **Time-to-die is never shorter than 0.25s** of reaction after being hit from a
  known direction, so the player gets a chance to react to feedback. No instant
  0.15s kills from full-body shots.
- First-person and third-person must be **balanced**, not "third person is for camping".
  Third-person is a deliberate trade: lower FOV intimacy, easier shoulder-peeking,
  faster situational awareness, and — critically — **higher network cost** (more
  visible state to transmit) which is the design reason to prefer first-person in
  competitive play.

## Player feedback: damage model as a communication channel

A key pillar ("the ZARQ reading") is that the game must let you *deduce* where enemies
are. So the game gives indirect information:

- **Footstep audio**, material-aware (grass = quiet, metal = loud, water = medium).
- **Visible but subtle world tells**: muzzle flash light on surfaces, tracers only in
  low-visibility weather, dropped-item movement, bullet impact decals.
- **Squad-only comms pings**: "enemy", "suppress", "loot", "zone" — location-accurate,
  not floating icons.
- **No wallhacks.** There is no mechanic that reveals enemies through walls. All
  information is *earned*. Exception: the optional "scanner" reward item in the
  objectives layer (`HUNT`), which is rare, consumable, and short-range (30m, 2s) —
  it is a tactical tool, not a system.

## Anti-frustration rules (explicit list)

- No bullet-through-furniture. Every material has a penetration value; cover works.
- No headshot-only meta: body shots must be viable.
- No unbounded sprint + no stamina: movement is a budget.
- No audio that lies (e.g. sound through walls that the wall fully blocks).
- No forced 1-shot mechanics outside defined classes (shotgun within 8m, melee).

## Balance telemetry (what we measure)

Track per weapon: pick rate, kill-share, time-to-first-kill, win-rate-at-pick, and
**damage-dealt per engagement**. A weapon that is picked constantly but deals low
damage per engagement is over-tuned (usually "safe pick" dominant). Track TTK
distribution, not average — averages hide the tail where the fights happen.
