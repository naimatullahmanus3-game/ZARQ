import { applyDamage } from "../src/game/combat";
import { WEAPONS } from "../src/game/content";
import { createEntity } from "../src/game/entity";
import type { WeaponDef } from "../src/game/types";

/**
 * Time-to-kill harness (design doc 03-combat.md "TTK targets").
 *
 * Two measurements:
 *  - `base`: every shot lands, so the number is a pure function of the weapon
 *    table. Useful for spotting balance outliers.
 *  - `effective`: shots land at a realistic hit rate for the range band, which
 *    is what a player actually experiences. This is the number the design
 *    targets in the doc are written against.
 *
 * Hit rates by band (mid-range rifle fights average ~35% of shots on target):
 *   close 0.55 · mid 0.35 · long 0.22
 */
export function measureBaseTTK(def: WeaponDef, targetArmour: number): number {
  const defender = createEntity(2, "bot", "D", 0, 0);
  defender.health.armour = targetArmour;

  const shotsPerSecond = def.rpm / 60;
  let elapsed = 0;
  const dt = 1 / 480;
  let nextShot = 0;
  let guard = 0;

  while (defender.alive && guard < 2_000_000) {
    guard += 1;
    elapsed += dt;
    if (elapsed < nextShot) continue;
    nextShot += 1 / shotsPerSecond;
    // A shotgun fires all pellets at once.
    for (let p = 0; p < def.pellets; p++) {
      const outcome = applyDamage(defender, def.bodyDamage, false, def.armourDamage);
      if (outcome.killed) break;
    }
    if (!defender.alive) break;
  }
  return elapsed;
}

export function measureEffectiveTTK(def: WeaponDef, targetArmour: number, hitRate: number): number {
  return measureBaseTTK(def, targetArmour) / hitRate;
}

const BANDS = {
  close: { hit: 0.55, range: "0-20m" },
  mid: { hit: 0.35, range: "20-60m" },
  long: { hit: 0.22, range: "60m+" },
} as const;

export function report(): string {
  const rows: string[] = [];
  for (const def of Object.values(WEAPONS)) {
    const base = measureBaseTTK(def, 100);
    rows.push(
      `${def.id.padEnd(12)} rpm ${String(def.rpm).padStart(4)} pellets ${def.pellets}  ` +
        `base(armoured) ${base.toFixed(2)}s  ` +
        `effective close ${measureEffectiveTTK(def, 100, BANDS.close.hit).toFixed(2)}s  ` +
        `mid ${measureEffectiveTTK(def, 100, BANDS.mid.hit).toFixed(2)}s  ` +
        `long ${measureEffectiveTTK(def, 100, BANDS.long.hit).toFixed(2)}s`,
    );
  }
  return rows.join("\n");
}

if (process.argv[1]?.endsWith("ttk.ts")) {
  console.log("band hit rates: close 0.55, mid 0.35, long 0.22\n");
  console.log(report());
}
