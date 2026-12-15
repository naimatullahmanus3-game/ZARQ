import {
  CROUCH_HEIGHT,
  MAP_HALF,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  RNG,
  clamp,
  damp,
  dist2D,
  dist3D,
} from "./core";
import { hasLineOfSight, raycastWorld, type Greybox } from "./map";
import { WEAPONS } from "./content";
import type { Box, Entity, Health, OperatorId, WeaponState } from "./types";

export const GRAVITY = -18;
export const WALK_SPEED = 4.4;
export const SPRINT_SPEED = 7.2;
export const CROUCH_SPEED = 2.4;
export const JUMP_VELOCITY = 6.2;
export const EYE_HEIGHT = 1.62;

export interface MoveInput {
  forward: number;
  strafe: number;
  jump: boolean;
  sprint: boolean;
  crouch: boolean;
}

export function createEntity(
  id: number,
  kind: Entity["kind"],
  name: string,
  x: number,
  z: number,
  operator: OperatorId = "vanguard",
): Entity {
  const health: Health = {
    hp: 100,
    maxHp: 100,
    armour: 0,
    maxArmour: 100,
    plates: 0,
    bleed: 0,
    lastDamageAt: -999,
  };
  return {
    id,
    kind,
    name,
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    pitch: 0,
    health,
    primary: null,
    secondary: null,
    activeSlot: 0,
    stamina: 100,
    crouching: false,
    alive: true,
    kills: 0,
    placement: 0,
    speed: 0,
    operator,
    abilityCooldown: 0,
    effectUntil: 0,
    speedMultiplier: 1,
    reloadMultiplier: 1,
  };
}

export function createWeapon(weaponId: string): WeaponState {
  const def = WEAPONS[weaponId];
  return { def, ammo: def.mag, reserve: def.mag * 3, lastShot: -999, heat: 0, reloading: 0 };
}

/**
 * Current cone of fire in radians. The cone opens with sustained fire and
 * recovers fully when the player stops shooting — recoil is recoverable.
 */
export function currentSpread(weapon: WeaponState): number {
  const def = weapon.def;
  return def.spreadBase + (def.spreadMax - def.spreadBase) * weapon.heat;
}

/** Horizontal collision against the axis-aligned world boxes. */
function resolveCollisions(
  entity: Entity,
  boxes: Box[],
  radius: number,
  height: number,
): void {
  const feet = entity.y;
  const head = entity.y + height;

  for (const b of boxes) {
    if (b.maxY <= feet + 0.05) continue; // step over low geometry
    if (b.minY >= head) continue; // walk under

    const closestX = clamp(entity.x, b.minX, b.maxX);
    const closestZ = clamp(entity.z, b.minZ, b.maxZ);
    const dx = entity.x - closestX;
    const dz = entity.z - closestZ;
    const distSq = dx * dx + dz * dz;
    if (distSq > radius * radius) continue;

    if (distSq > 1e-6) {
      const d = Math.sqrt(distSq);
      const push = radius - d;
      entity.x += (dx / d) * push;
      entity.z += (dz / d) * push;
    } else {
      // Inside the box: push out along the smallest axis.
      const toMinX = Math.abs(entity.x - b.minX);
      const toMaxX = Math.abs(b.maxX - entity.x);
      const toMinZ = Math.abs(entity.z - b.minZ);
      const toMaxZ = Math.abs(b.maxZ - entity.z);
      const m = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
      if (m === toMinX) entity.x = b.minX - radius;
      else if (m === toMaxX) entity.x = b.maxX + radius;
      else if (m === toMinZ) entity.z = b.minZ - radius;
      else entity.z = b.maxZ + radius;
    }
  }
}

/**
 * Movement is driven by a world-space wish direction so that aiming (yaw) and
 * travel direction stay independent. The player derives the wish direction from
 * its input and camera yaw; bots derive it from their navigation target.
 */
export function moveEntity(
  entity: Entity,
  wishX: number,
  wishZ: number,
  maxSpeed: number,
  boxes: Box[],
  dt: number,
): void {
  const height = entity.crouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
  const wishLen = Math.hypot(wishX, wishZ);
  // Operator effects (adrenaline) scale the top speed, not the input.
  const speedCap = maxSpeed * entity.speedMultiplier;
  let vx = 0;
  let vz = 0;
  if (wishLen > 1e-5) {
    vx = (wishX / wishLen) * speedCap * Math.min(1, wishLen);
    vz = (wishZ / wishLen) * speedCap * Math.min(1, wishLen);
  }

  entity.vx = damp(entity.vx, vx, 42 * 0.06, dt);
  entity.vz = damp(entity.vz, vz, 42 * 0.06, dt);

  entity.vy += GRAVITY * dt;

  entity.x += entity.vx * dt;
  entity.z += entity.vz * dt;
  entity.y += entity.vy * dt;
  if (entity.y <= 0) {
    entity.y = 0;
    entity.vy = 0;
  }

  entity.x = clamp(entity.x, -MAP_HALF + 2, MAP_HALF - 2);
  entity.z = clamp(entity.z, -MAP_HALF + 2, MAP_HALF - 2);

  resolveCollisions(entity, boxes, PLAYER_RADIUS, height);

  entity.speed = Math.hypot(entity.vx, entity.vz);
}

export function applyMovement(entity: Entity, input: MoveInput, boxes: Box[], dt: number): void {
  const height = input.crouch ? CROUCH_HEIGHT : PLAYER_HEIGHT;
  entity.crouching = input.crouch;

  const wantSprint = input.sprint && !input.crouch && input.forward > 0.1 && entity.stamina > 1;
  let maxSpeed = wantSprint ? SPRINT_SPEED : input.crouch ? CROUCH_SPEED : WALK_SPEED;
  if (entity.stamina <= 0) maxSpeed = WALK_SPEED;

  const cos = Math.cos(entity.yaw);
  const sin = Math.sin(entity.yaw);
  // The camera looks along (sin yaw, -cos yaw) and its screen-right is
  // (cos yaw, sin yaw). Movement must use that same basis, or pressing W
  // walks away from where the player is looking.
  const wishX = input.forward * sin + input.strafe * cos;
  const wishZ = -input.forward * cos + input.strafe * sin;

  moveEntity(entity, wishX, wishZ, maxSpeed, boxes, dt);

  if (wantSprint) entity.stamina = Math.max(0, entity.stamina - 22 * dt);
  else entity.stamina = Math.min(100, entity.stamina + (input.forward === 0 && input.strafe === 0 ? 28 : 16) * dt);

  if (input.jump && entity.y <= 0.01 && entity.stamina > 12) {
    entity.vy = JUMP_VELOCITY;
    entity.stamina -= 12;
  }
}

export function canSee(
  from: Entity,
  to: Entity,
  boxes: Box[],
): boolean {
  return hasLineOfSight(
    from.x,
    from.y + 1.5,
    from.z,
    to.x,
    to.y + 1.2,
    to.z,
    boxes,
  );
}

export function eyeY(entity: Entity): number {
  return entity.y + (entity.crouching ? 1.0 : EYE_HEIGHT);
}

/**
 * Hitscan resolution against world geometry and entity hitboxes.
 * Head is a small sphere; the body is a wider capsule approximation.
 */
export interface HitResult {
  hit: boolean;
  distance: number;
  pointX: number;
  pointY: number;
  pointZ: number;
  headshot: boolean;
  target: Entity | null;
  material: string | null;
  /** Set when the shot was stopped by a deployable barrier. */
  barrierId?: number;
}

export function raycastEntities(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  entities: Entity[],
  ignoreId: number,
): HitResult {
  const result: HitResult = {
    hit: false,
    distance: maxDist,
    pointX: ox + dx * maxDist,
    pointY: oy + dy * maxDist,
    pointZ: oz + dz * maxDist,
    headshot: false,
    target: null,
    material: null,
  };

  for (const e of entities) {
    if (!e.alive || e.id === ignoreId) continue;
    // Head sphere.
    const headHit = raySphere(ox, oy, oz, dx, dy, dz, e.x, e.y + 1.58, e.z, 0.16);
    // Body cylinder (capsule-ish: two spheres + cylinder by sampling).
    const torsoHit = raySphere(ox, oy, oz, dx, dy, dz, e.x, e.y + 1.05, e.z, 0.42);
    const legHit = raySphere(ox, oy, oz, dx, dy, dz, e.x, e.y + 0.55, e.z, 0.38);

    const candidates: { t: number; head: boolean }[] = [];
    if (headHit !== null) candidates.push({ t: headHit, head: true });
    if (torsoHit !== null) candidates.push({ t: torsoHit, head: false });
    if (legHit !== null) candidates.push({ t: legHit, head: false });

    for (const c of candidates) {
      if (c.t < result.distance) {
        result.hit = true;
        result.distance = c.t;
        result.headshot = c.head;
        result.target = e;
        result.pointX = ox + dx * c.t;
        result.pointY = oy + dy * c.t;
        result.pointZ = oz + dz * c.t;
      }
    }
  }
  return result;
}

function raySphere(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  r: number,
): number | null {
  const mx = ox - cx;
  const my = oy - cy;
  const mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - r * r;
  const disc = b * b - c;
  if (disc < 0) return null;
  const sq = Math.sqrt(disc);
  let t = -b - sq;
  if (t < 0) t = -b + sq;
  if (t < 0) return null;
  return t;
}

/**
 * Resolve a shot: world geometry occludes, then the nearest entity hit.
 */
export function resolveShot(
  shooter: Entity,
  dirX: number,
  dirY: number,
  dirZ: number,
  entities: Entity[],
  boxes: Box[],
  maxDist: number,
): HitResult {
  const world = raycastWorld(
    shooter.x,
    eyeY(shooter),
    shooter.z,
    dirX,
    dirY,
    dirZ,
    maxDist,
    boxes,
  );
  const ents = raycastEntities(
    shooter.x,
    eyeY(shooter),
    shooter.z,
    dirX,
    dirY,
    dirZ,
    world ? world.distance : maxDist,
    entities,
    shooter.id,
  );

  if (world && (!ents.hit || world.distance <= ents.distance)) {
    return {
      hit: false,
      distance: world.distance,
      pointX: shooter.x + dirX * world.distance,
      pointY: eyeY(shooter) + dirY * world.distance,
      pointZ: shooter.z + dirZ * world.distance,
      headshot: false,
      target: null,
      material: world.material,
    };
  }
  return ents;
}

export function randomSpawn(rng: RNG, greybox: Greybox): { x: number; z: number } {
  const region = rng.pick(greybox.regions);
  const angle = rng.range(0, Math.PI * 2);
  const r = Math.sqrt(rng.float()) * region.radius * 0.9;
  return {
    x: clamp(region.cx + Math.cos(angle) * r, -MAP_HALF + 15, MAP_HALF - 15),
    z: clamp(region.cz + Math.sin(angle) * r, -MAP_HALF + 15, MAP_HALF - 15),
  };
}

export function distanceToEntity(a: Entity, b: Entity): number {
  return dist3D(a.x, a.y, a.z, b.x, b.y, b.z);
}

export function flatDistance(a: Entity, b: Entity): number {
  return dist2D(a.x, a.z, b.x, b.z);
}
