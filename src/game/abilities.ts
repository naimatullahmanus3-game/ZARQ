import { ABILITY } from "./balance";
import type { Barrier, Box, Entity } from "./types";

/**
 * Operator abilities.
 *
 * Every operator carries one active ability with a cooldown. The abilities are
 * the tactical layer the game is built around: they turn a sightline into a
 * decision. The Vanguard's wall answers a bot that has learned your push
 * lane; the Phantom's scan answers a bot that has hidden; the Runner's
 * adrenaline answers a zone that is closing.
 *
 * The same abilities are available to bots. That symmetry matters: a player
 * who learns an operator's power must face the same power from the other side.
 */

/** Snap a facing to the nearest axis-aligned orientation. */
export function snapYaw(yaw: number): number {
  return Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2);
}

/**
 * The collision box for a barrier.
 *
 * The world is axis-aligned, so barriers snap their long axis to the nearest
 * cardinal direction. The wall therefore blocks bullets, line of sight and
 * movement exactly like the rest of the geometry — no special cases in the
 * raycaster.
 */
export function barrierBox(barrier: Barrier): Box {
  const alongX = Math.abs(Math.cos(barrier.yaw)) > 0.5;
  const sx = alongX ? barrier.width : barrier.thickness;
  const sz = alongX ? barrier.thickness : barrier.width;
  return {
    minX: barrier.x - sx / 2,
    maxX: barrier.x + sx / 2,
    minY: 0,
    maxY: barrier.height,
    minZ: barrier.z - sz / 2,
    maxZ: barrier.z + sz / 2,
    material: "barrier",
    barrierId: barrier.id,
  };
}

/**
 * Where a barrier lands: in front of the entity, along the given facing.
 * The wall is placed perpendicular to that facing so it actually covers the
 * direction being faced.
 *
 * A player deploys along their own view direction — the wall covers what they
 * are looking at. A bot deploys along the direction of its threat — the wall
 * covers what is shooting at it.
 */
export function deployBarrier(entity: Entity, id: number, facingYaw = entity.yaw): Barrier {
  const def = ABILITY.barrier;
  const facing = Math.atan2(Math.sin(facingYaw), -Math.cos(facingYaw));
  const offset = def.offset;
  const x = entity.x + Math.sin(facing) * offset;
  const z = entity.z - Math.cos(facing) * offset;
  return {
    id,
    x,
    z,
    yaw: snapYaw(facing),
    width: def.width,
    height: def.height,
    thickness: def.thickness,
    hp: def.hp,
    maxHp: def.hp,
    expiresAt: 0,
    ownerId: entity.id,
  };
}

/** Health restored by the trauma kit, capped at the entity's maximums. */
export function applyTraumaKit(entity: Entity): { healed: number; armoured: number } {
  const def = ABILITY.traumakit;
  const before = entity.health.hp;
  entity.health.hp = Math.min(entity.health.maxHp, entity.health.hp + def.heal);
  entity.health.bleed = 0;
  const armourBefore = entity.health.armour;
  entity.health.armour = Math.min(entity.health.maxArmour, entity.health.armour + def.armour);
  return { healed: entity.health.hp - before, armoured: entity.health.armour - armourBefore };
}
