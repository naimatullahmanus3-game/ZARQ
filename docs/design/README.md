# ZARQ — Design Documentation

> Codename: **ZARQ**. Working title subject to trademark clearance (class 9 + 41, EUIPO / USPTO / UKIPO).
> Status: **pre-production design spec**. Nothing here is final; everything here is testable.

## Why the doc exists

The roadmap in the original proposal had a sequencing bug: multiplayer (step 04) was
scheduled before the content that multiplayer constrains. Every netcode decision
(server authority, lag compensation, hit validation, interpolation) is a function of
how the *gameplay* behaves. So the order is inverted in practice.

This doc set fixes the order and pins down exact rules, so the prototype is built
against numbers rather than vibes.

## Documents

| Doc | Purpose |
| --- | --- |
| [01-vision.md](./01-vision.md) | Identity, pillars, non-goals, differentiators and their cost |
| [02-core-loop.md](./02-core-loop.md) | Match flow, phase timings, the shrinking zone, the loop that must feel good |
| [03-combat.md](./03-combat.md) | Gunplay, health/armor, TTK targets, hit registration, inventory |
| [04-ai.md](./04-ai.md) | Bot behaviour, the adaptive-bot system, difficulty budget |
| [05-world.md](./05-world.md) | Map structure, dynamic events, weather, operators |
| [06-netcode.md](./06-netcode.md) | Authority model, lag compensation, transport, anti-cheat posture |
| [07-technical.md](./07-technical.md) | Engine stack, rendering budget, performance targets, data model |
| [08-roadmap.md](./08-roadmap.md) | Revised milestone order with exit criteria |
| [09-monetization.md](./09-monetization.md) | Free-to-play model, cosmetics, seasons, VYORA/HONEY integration |
| [10-prototype-spec.md](./10-prototype-spec.md) | The web vertical slice we build next, and its acceptance criteria |

## Reading order for a new contributor

1. `01-vision.md` — what the game *is*.
2. `02-core-loop.md` — what a match *does*.
3. `03-combat.md` — why a match is decided.
4. `10-prototype-spec.md` — what you build first.

## Open questions (tracked, not silently decided)

| # | Question | Blocks | Owner |
| --- | --- | --- | --- |
| Q1 | Are operators gameplay-relevant or cosmetic-only at launch? | 05, 09 | Design |
| Q2 | Is the map a persistent one (seasons) or discrete (each match)? | 05 | Design + Backend |
| Q3 | Does the zone shrink on a timer, on player pressure, or both? | 02 | Design |
| Q4 | Monetisation target: cosmetics-only, or a "ZARQ Core" battle-pass style? | 09 | Product |
| Q5 | Mobile control scheme: shooter-style twin-stick, or gyro-aim with virtual sticks? | 07 | Design + Mobile |
| Q6 | Will the slice ship with voice chat, or is comms ping-only for v1? | 06 | Tech |
