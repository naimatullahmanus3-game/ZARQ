import { RNG } from "./core";
import { WEAPONS } from "./content";
import type { Entity, ItemDef, LootItem, Rarity } from "./types";
import { lootTable } from "./content";

export const ARMOUR_ABSORB = 0.55;
export const PLATE_AMOUNT = 50;

export interface DamageResult {
  applied: boolean;
  toHealth: number;
  toArmour: number;
  killed: boolean;
  headshot: boolean;
}

export function applyDamage(
  target: Entity,
  amount: number,
  headshot: boolean,
  armourDamage: number,
  /** Match time in seconds, so replays stay deterministic. */
  now = 0,
): DamageResult {
  if (!target.alive) {
    return { applied: false, toHealth: 0, toArmour: 0, killed: false, headshot };
  }

  let hpDamage = amount;
  let armourHit = 0;

  if (target.health.armour > 0) {
    armourHit = armourDamage;
    const absorbed = Math.min(target.health.armour, armourHit);
    target.health.armour -= absorbed;
    // Armour soaks a share of the damage; the rest lands on health.
    hpDamage = amount * (1 - ARMOUR_ABSORB);
  }

  target.health.hp -= hpDamage;
  target.health.lastDamageAt = now;
  if (target.health.bleed > 0) target.health.bleed = Math.max(0, target.health.bleed - hpDamage * 0.5);

  const killed = target.health.hp <= 0;
  if (killed) {
    target.alive = false;
    target.health.hp = 0;
  }
  return { applied: true, toHealth: hpDamage, toArmour: armourHit, killed, headshot };
}

export function effectiveDamage(def: { bodyDamage: number; headMultiplier: number }, headshot: boolean): number {
  return def.bodyDamage * (headshot ? def.headMultiplier : 1);
}

export interface LootSpawnContext {
  rng: RNG;
  obstacles: { x: number; z: number; size: number }[];
  count: number;
}

export function spawnLoot({ rng, obstacles, count }: LootSpawnContext): LootItem[] {
  const table = lootTable();
  const items: LootItem[] = [];
  let uid = 1;
  let guard = 0;

  while (items.length < count && guard < count * 40) {
    guard += 1;
    const x = rng.range(-740, 740);
    const z = rng.range(-740, 740);
    // Reject spawn points inside geometry.
    let blocked = false;
    for (const o of obstacles) {
      if (Math.hypot(x - o.x, z - o.z) < o.size * 0.75 + 1.5) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;

    const pick = rng.weighted(table.map((entry) => ({ weight: entry.weight, value: entry.item })));
    items.push({
      uid: uid++,
      item: pick,
      x,
      y: 0.6,
      z,
      taken: false,
    });
  }
  return items;
}

export function createWeaponState(weaponId: string, ammo?: number): {
  def: (typeof WEAPONS)[string];
  ammo: number;
  reserve: number;
  lastShot: number;
  heat: number;
} {
  const def = WEAPONS[weaponId];
  return {
    def,
    ammo: ammo ?? def.mag,
    reserve: def.mag * 3,
    lastShot: -9999,
    heat: 0,
  };
}

export const RARITY_ORDER: Rarity[] = ["common", "rare", "military", "tech", "prototype"];

export function itemScore(item: ItemDef): number {
  return RARITY_ORDER.indexOf(item.rarity);
}
