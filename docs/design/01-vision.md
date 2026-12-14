# 01 — Vision

## One-line pitch

**ZARQ** is a tactical battle royale where the map reads the players and the players
read each other — built on simulation-first gunplay, an evolving theatre, and opponents
that remember how you fight.

## The three pillars

### 1. Tactical over twitch
A bullet is a decision, not a reflex test. The game rewards information (sound, sight
lines, weather, bot telegraphs) over raw reaction speed. Concretely:

- No hitscan snap-fights at 100m with zero skill expression — see `03-combat.md`.
- Cover is dense and readable. Every engagement has at least one meaningful decision
  (peek, flank, suppress, withdraw) within 2 seconds.
- **Success metric:** a first-time player should reach ~15% win rate after 10 matches,
  and the median loss should be traceable to a *readable* mistake, not a pixel-peep.

### 2. The world is a participant
The map is not a static level. It changes state during a match — weather fronts, storm
cells, collapsing structures, shifting frontlines — and these changes are *readable*, so
players can plan around them. The world changes to create new tactical possibilities,
not to punish randomly.

- **Success metric:** in playtests, players can predict where the next safe pocket is
  within 30 seconds of the zone reveal.

### 3. Opponents that learn (and that's fair)
Bots are not aimbot sponges. They behave like degraded human players with a model of
*you*. Crucially, they must be **legible**: if a bot flanks you, you can tell it was
flanking. Adaptive difficulty must never feel like cheating.

- **Success metric:** players describe bot behaviour in human terms ("that squad
  rotated early", "it was waiting for me to peek") rather than "that bot was cheating".

## Non-goals (explicit, so we don't drift)

- **Not** a "shooter with a shrinking circle" clone. If a design decision can be
  explained as "PUBG but X", it needs an additional justification in the pillars above.
- **Not** cartoony/hero-shooter stylised at launch. Cinematic realism is the target;
  "realistic" is a lighting and material budget decision, not a fidelity guarantee.
- **Not** "AI-generated everything". AI is a *content amplifier* (missions, narratives,
  bot brains), not a substitute for authored systems. Players must never be able to
  describe a match as "randomly generated nonsense".
- **Not** a mobile-first game. Mobile is a port target with a bespoke control scheme
  (Q5), not the design centre. The design centre is PC.
- **Not** a live service on day one. Release is a product with a plan, not a treadmill.

## The differentiators, costed

Your original list was good. Here it is with honest cost/risk, because four of the six
are cheap and two are expensive and should be deferred.

| Differentiator | Cost | Risk | Verdict |
| --- | --- | --- | --- |
| **Intelligent bots that adapt** | Medium (2–4 dev-months for a decent behaviour + learning system) | Medium — adaptation that feels unfair kills trust | **Build in v1.** This is the identity. |
| **Dynamic environments (map evolves)** | High (map state machine + navigation re-baking) | High — can look arbitrary | **Build a narrow version in v1** (weather fronts + zone-front migration), full in v2 |
| **AI-generated missions per match** | Low–Medium (templates + authored variants, LLM-authored flavour) | Medium — repetition, tone collapse | **Build in v1**, but as *structured templates with authored slots*, never free-form |
| **Cinematic seasonal stories (HONEY)** | Low for the game (it's an external tool) | Low | **Integrate as a pipeline**, not a game feature — it's marketing/clip content |
| **Intelligent matchmaking** | Medium (needs telemetry; needs a real player base) | Low technically, but useless at 5k DAU | **Design now, ship later.** Document the fairness algorithm, don't build it yet |
| **VYORA highlight publishing** | Low–Medium (capture + clip detection + upload) | Low | **Build in v1** — it's a distribution feature and genuinely differentiated |

### The one-paragraph version

Your defensibility is **bots + world-state + content pipeline**. The first two are real
game design and hard to copy well; the third is operational and compounds over time.
Graphics fidelity and map size are *not* defensible — PUBG has infinite money and would
out-AA you. Don't compete there.

## Identity

- **Name:** ZARQ (working). Short, hard consonants, sci-fi, ownable.
- **Tone:** grounded-military near-future, not sci-fi power armour. The world is
  recognisably Earth-adjacent; the *threat* is not.
- **Player fantasy:** you are a competent specialist in a bad situation, reading
  information and making calls. Not a superhero, not a soldier-at-arms.
- **Signature moment (design target):** the *ZARQ reading* — a 2–3 second beat where
  you deduce where the remaining enemies are from a single sound cue + a world-state
  change, and act before being seen. The game should be built to create this beat.
