# 09 — Monetization & Live Ops

## Model

Free-to-play with **cosmetic-only monetisation**. No gameplay-affecting purchases,
no power, no stat advantages, no "pay to win" in any form (including subtle ones like
paid crosshair colour that reveals enemies more clearly).

This is the model that fits a tactical shooter with skill-based play and a PC-first
audience. It also protects the long-term community: a skill game with pay-to-win is
a short-lived business and a hostile environment.

## Revenue streams (prioritised)

| Stream | Contents | Notes |
| --- | --- | --- |
| **Operator skins / cosmetics** | Full operator models, weapon wraps, weapon skins, melee skins | Primary stream. Visible at distance = valuable (see `05-world.md`) |
| **Season pass (free + premium track)** | ~50 tiers: 1 operator skin, 1 weapon skin, currency, an emote bundle | The standard, player-expected model. Open question Q4 |
| **Direct purchase** | Individual skins, bundles, currency packs | Always available; the pass must be *better value* but never *the only way* |
| **Battle pass equivalent** | "ZARQ Core" — if chosen in Q4 | Only if it doesn't create a gameplay tier. Keep it cosmetic |
| **VYORA integration** | Highlight publishing, creator tools | Not a revenue stream directly — an acquisition and retention channel |

## What we will not sell

| Not selling | Why |
| --- | --- |
| Weapon stat upgrades | Pay-to-win |
| Character stat upgrades | Pay-to-win |
| Loot box with power | Pay-to-win + regulatory risk (many jurisdictions require disclosure) |
| Matchmaking priority / ranked boost | Pay-to-win |
| Advantage-creating "cosmetics" (high-visibility vs low-visibility) | Pay-to-win in disguise. All cosmetics must be equally visible to *both* sides |
| XP / unlock shortcuts | Marginalises grind; also cheap to undermine trust |

**The rule of thumb:** if it changes the *outcome* of a fair fight, it is not for sale.
If it changes only the *appearance* of the fight, it is.

## Pricing

| Item | Price (indicative) |
| --- | --- |
| Currency: 1,000 units ("ZQ") | $4.99 |
| Weapon skin (standard) | 1,600 ZQ |
| Weapon skin (premium) | 2,400 ZQ |
| Operator skin | 3,200 ZQ |
| Season pass (premium track) | $9.99 |
| Bundle (5 items) | $24.99 |

Regional pricing tiers mandatory (see standards for mobile; expect ~50–60% lower in
emerging markets, which materially affects conversion).

## Season structure

- **10 weeks per season**, ~5–6 per year.
- Each season: a narrative beat (environmental), a map change, a new operator or two,
  a new objective template, a weapon balance pass, a free-track cosmetic.
- **Balance philosophy:** weapons are *rebalanced*, not replaced. Rotating the
  meta into a cliff (as some games do) is hostile to a skill audience and destroys
  mastery investment.
- **No seasonal wipes of progression.** Rank is permanent-with-decay-inactive.
  Cosmetics are permanent. This is the retention-friendly choice.

## Live ops cadence

| Cadence | Activity |
| --- | --- |
| Daily | Matchmaking adjustments, bot tuning parameters (hot-configurable), event rotation |
| Weekly | Double-XP weekends, community challenges, VYORA featured clip |
| Biweekly | Store rotation, balance micro-patch |
| Every 10 weeks | Season launch: content + narrative + pass |

**Bot tuning must be hot-configurable from day one.** Live ops on a game whose
population may be small often means the *bots are the main opponent*, so tuning bots
is the highest-leverage live-ops lever you have — and it should be a data change, not
a code deploy.

## Player trust & policy

| Policy | Detail |
| --- | --- |
| Battle pass | Free track always earnable by playing; premium track optional |
| Purchases | No loot boxes of any kind for randomised power. Cosmetic-only random (if any) must disclose odds and allow direct purchase — better: **no random cosmetics at all** |
| Refunds | Standard store policy; cosmetic purchases refundable if used in under 14 days (accidental purchases) |
| Privacy | Telemetry is gameplay telemetry. No personal data beyond account. No purchase-linked gameplay advantage. Regional compliance (GDPR, etc.) |
| Fairness | All bot/rubber-banding rules in `04-ai.md` are published to players |

## Economies of scale reality check

A F2P battle royale is a **network-effect business**. It is the hardest genre to
break into: the largest competitors have hundreds of millions of players. Two honest
paths:

1. **Lead with the systems, not the scale.** ZARQ's identity is adaptive bots +
   evolving world + cinematic pipeline. A focused, high-quality experience for a
   smaller, loyal audience is more achievable than competing on population.
2. **Use bots as a first-class population.** This is the sneaky advantage: a match
   with 30 real players + 70 good adaptive bots is a legitimate, high-quality
   experience — and it's how you have a game at launch with zero players.

Path 2 only works if bots are genuinely good (Phase 3 gate) and if the game is
transparent about it without being apologetic about it. Design the queue so bot-filled
matches are *normal*, and the matchmaking surface never lies about the count.

## Early revenue timeline (realistic)

| Stage | Players | Revenue realistic? |
| --- | --- | --- |
| Pre-launch (Phase 0–3) | 0 | No. Funded by self/savings/angel. This is where you spend money, not make it |
| Steam Next Fest demo | — | Wishlist conversion is the metric, not revenue |
| Launch (Phase 6) | 5k–30k | Modest. Cosmetics on a small base ≈ low five figures/month at best |
| 6–12 months post-launch | 50k–150k | Only if retention and word-of-mouth work. Steam reviews are the gate |
| Year 2+ | — | Seasonal content + international + possibly mobile |

**Therefore: don't build a business model that assumes a large population.** Build
one that assumes a small, loyal, spending minority — because that's what's achievable,
and it aligns with the "don't compete on scale" thesis in `01-vision.md`.
