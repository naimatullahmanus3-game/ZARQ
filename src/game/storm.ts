import { MAP_HALF, RNG } from "./core";
import { STORM_CONFIG } from "./balance";

/**
 * Storm cells (design doc 05-world.md): the world is a participant, not a
 * backdrop. A cell is a moving area of denial that damages anything inside
 * it and pushes players out of the position they wanted.
 *
 * The schedule is published in advance (like the weather forecast), so a
 * storm is a planning input rather than a random slap.
 */
export interface StormCell {
  id: number;
  x: number;
  z: number;
  radius: number;
  damage: number;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
}

export interface StormScheduleEntry {
  at: number;
  x: number;
  z: number;
}

export class Storm {
  cells: StormCell[] = [];
  /** Full published schedule, generated from the seed at match start. */
  readonly schedule: StormScheduleEntry[] = [];
  private rng: RNG;
  private nextId = 1;

  constructor(seed: number, matchSeconds: number) {
    this.rng = new RNG(seed ^ 0x1b873593);
    let at = STORM_CONFIG.firstStrikeAt;
    while (at < matchSeconds) {
      const angle = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(0.15, 0.75) * MAP_HALF;
      this.schedule.push({
        at,
        x: Math.cos(angle) * r,
        z: Math.sin(angle) * r,
      });
      at += STORM_CONFIG.interval;
    }
  }

  update(dt: number, elapsed: number): void {
    for (const cell of this.cells) {
      cell.age += dt;
      cell.radius = Math.min(
        STORM_CONFIG.radius,
        cell.radius + STORM_CONFIG.radiusGrowth * dt,
      );
      cell.x += cell.driftX * dt;
      cell.z += cell.driftZ * dt;
      // Damage ramps over the cell's life: a storm you can outlast.
      cell.damage =
        STORM_CONFIG.damagePerSecond * (1 + (cell.age / Math.max(1, cell.life)) * STORM_CONFIG.damageRamp);
    }
    this.cells = this.cells.filter((c) => c.age < c.life);
    void elapsed;
  }

  /** Spawn any cell whose published time has arrived. */
  spawnDue(elapsed: number): void {
    // Each scheduled strike spawns exactly once — a cell that has already
    // expired must not come back.
    while (this.nextScheduleIndex < this.schedule.length) {
      const entry = this.schedule[this.nextScheduleIndex];
      if (entry.at > elapsed) break;
      this.nextScheduleIndex += 1;
      this.cells.push({
        id: this.nextId++,
        x: entry.x,
        z: entry.z,
        radius: 6,
        damage: STORM_CONFIG.damagePerSecond,
        age: 0,
        life: STORM_CONFIG.lifetime,
        driftX: this.rng.range(-1, 1) * STORM_CONFIG.driftSpeed,
        driftZ: this.rng.range(-1, 1) * STORM_CONFIG.driftSpeed,
      });
      this.onCellSpawned?.(entry);
    }
  }

  /** Called when a scheduled cell actually appears in the world. */
  onCellSpawned: ((entry: StormScheduleEntry) => void) | null = null;

  private nextScheduleIndex = 0;

  /** Damage per second at a position, 0 if outside every cell. */
  damageAt(x: number, z: number): number {
    let total = 0;
    for (const cell of this.cells) {
      if (Math.hypot(x - cell.x, z - cell.z) <= cell.radius) total += cell.damage;
    }
    return total;
  }

  /** Distance to the nearest cell edge (negative means inside). */
  clearance(x: number, z: number): number {
    let best = Infinity;
    for (const cell of this.cells) {
      best = Math.min(best, Math.hypot(x - cell.x, z - cell.z) - cell.radius);
    }
    return best;
  }

  /** Seconds until the next published strike. */
  secondsUntilNext(elapsed: number): number {
    for (const entry of this.schedule) {
      if (entry.at > elapsed) return entry.at - elapsed;
    }
    return -1;
  }

  /** The cell a viewer should be warned about: the nearest one. */
  nearestCell(x: number, z: number): StormCell | null {
    let best: StormCell | null = null;
    let bestD = Infinity;
    for (const cell of this.cells) {
      const d = Math.hypot(x - cell.x, z - cell.z);
      if (d < bestD) {
        bestD = d;
        best = cell;
      }
    }
    return best;
  }
}
