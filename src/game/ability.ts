import { ABILITY, OPERATORS } from "./balance";
import { applyTraumaKit, deployBarrier, barrierBox } from "./abilities";
import type { Barrier, Box, Entity, OperatorId } from "./types";

/**
 * The ability layer.
 *
 * Every operator has exactly one active ability and a cooldown. Activating it
 * costs nothing but time, so the decision is always tactical: hold the wall
 * for the push you know is coming, or spend the cooldown now and be blind for
 * the next thirty seconds.
 *
 * Both sides have the same abilities. That symmetry is deliberate — a player
 * who masters the Phantom's scan has to face bots that scan too.
 */

export type AbilityOutcome =
  | { ok: false; reason: "cooldown" | "unknown" }
  | { ok: true; ability: string; detail: string };

export interface AbilityWorld {
  /** Deploy a barrier into the world. */
  spawnBarrier(barrier: Barrier): void;
  /** Remove a barrier (expired or destroyed). */
  removeBarrier(id: number): void;
  /** Current barrier list. */
  barriers(): readonly Barrier[];
  /** All boxes, static geometry plus live barriers. */
  worldBoxes(): Box[];
  /** Entities the ability may reveal (all other living entities). */
  others(entity: Entity): Entity[];
  /** Record that a reveal happened, for the HUD and telemetry. */
  onReveal?(entity: Entity, by: Entity): void;
}

/** The operator definition for an entity. */
export function operatorFor(id: OperatorId) {
  return OPERATORS.find((op) => op.id === id) ?? OPERATORS[0];
}

/** Seconds remaining on the ability, for the HUD. */
export function cooldownRemaining(entity: Entity): number {
  return Math.max(0, entity.abilityCooldown);
}

/**
 * Activate an entity's ability if it is off cooldown.
 *
 * The ability's effect is applied immediately; the cooldown starts on use.
 */
export function useAbility(entity: Entity, world: AbilityWorld, now: number): AbilityOutcome {
  const op = operatorFor(entity.operator);
  if (entity.abilityCooldown > 0) {
    return { ok: false, reason: "cooldown" };
  }
  entity.abilityCooldown = op.cooldown;
  entity.effectUntil = now + op.duration;

  switch (op.ability) {
    case "barrier": {
      const barrier = deployBarrier(entity, nextBarrierId(world));
      barrier.expiresAt = now + ABILITY.barrier.ttl;
      world.spawnBarrier(barrier);
      return { ok: true, ability: "barrier", detail: "Hardlight wall deployed" };
    }
    case "scan": {
      const radius = ABILITY.scan.radius;
      let found = 0;
      for (const other of world.others(entity)) {
        if (Math.hypot(other.x - entity.x, other.z - entity.z) > radius) continue;
        found += 1;
        world.onReveal?.(other, entity);
      }
      // The scan marks enemies for the whole match duration: it is a reveal,
      // not a wallhack, so it only reaches what is in range.
      return {
        ok: true,
        ability: "scan",
        detail: found > 0 ? `Scan marked ${found} contact${found === 1 ? "" : "s"}` : "Scan found nothing",
      };
    }
    case "traumakit": {
      const result = applyTraumaKit(entity);
      return {
        ok: true,
        ability: "traumakit",
        detail: `Trauma kit: +${Math.round(result.healed)} hp, +${Math.round(result.armoured)} armour`,
      };
    }
    case "adrenaline": {
      entity.speedMultiplier = ABILITY.adrenaline.speedMultiplier;
      entity.reloadMultiplier = ABILITY.adrenaline.reloadMultiplier;
      return { ok: true, ability: "adrenaline", detail: "Adrenaline surge active" };
    }
    default:
      return { ok: false, reason: "unknown" };
  }
}

let barrierCounter = 0;

function nextBarrierId(world: AbilityWorld): number {
  barrierCounter += 1;
  // Keep ids unique even if the counter wraps or two worlds coexist.
  let id = barrierCounter;
  while (world.barriers().some((b) => b.id === id)) {
    barrierCounter += 1;
    id = barrierCounter;
  }
  return id;
}

/**
 * Advance ability state for one entity: cooldowns tick down, timed effects
 * expire.
 */
export function updateAbility(entity: Entity, dt: number, now: number): void {
  if (entity.abilityCooldown > 0) entity.abilityCooldown = Math.max(0, entity.abilityCooldown - dt);
  if (entity.effectUntil > 0 && now >= entity.effectUntil) {
    entity.effectUntil = 0;
    entity.speedMultiplier = 1;
    entity.reloadMultiplier = 1;
  }
}

/**
 * Apply damage to a barrier. Returns true if the barrier was destroyed.
 */
export function damageBarrier(barrier: Barrier, amount: number): boolean {
  barrier.hp -= amount;
  return barrier.hp <= 0;
}

/** The collision box a barrier currently occupies. */
export { barrierBox };
