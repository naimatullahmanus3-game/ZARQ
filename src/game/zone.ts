import { MAP_HALF, RNG, clamp } from "./core";

export interface ZoneStep {
  wait: number;
  shrink: number;
  damage: number;
}

export const ZONE_STEPS: ZoneStep[] = [
  { wait: 65, shrink: 170, damage: 0.4 },
  { wait: 60, shrink: 145, damage: 0.6 },
  { wait: 55, shrink: 125, damage: 0.8 },
  { wait: 50, shrink: 110, damage: 1.2 },
  { wait: 45, shrink: 95, damage: 1.8 },
  { wait: 40, shrink: 80, damage: 2.5 },
  { wait: 35, shrink: 70, damage: 3.5 },
  { wait: 30, shrink: 55, damage: 6.0 },
];

/** Total zone timeline in seconds (waits + shrinks). */
export const ZONE_TOTAL = ZONE_STEPS.reduce((sum, s) => sum + s.wait + s.shrink, 0);

/** Target zone radius per step, as a fraction of the map radius. */
const TARGET_SCALE = [0.72, 0.58, 0.47, 0.38, 0.3, 0.24, 0.16, 0.06];

export interface ZoneVertex {
  x: number;
  z: number;
}

export type ZonePhase = "waiting" | "shrinking" | "final";

/**
 * Convex-polygon zone (design doc 02-core-loop.md). Irregular edges create
 * rotational decisions; a circle only ever says "go to the middle".
 */
export class Zone {
  readonly vertices: ZoneVertex[] = [];
  private from: ZoneVertex[] = [];
  private to: ZoneVertex[] = [];
  step = 0;
  phase: ZonePhase = "waiting";
  phaseTime = 0;
  damage = 0;
  private rng: RNG;

  constructor(seed: number, vertexCount = 11) {
    this.rng = new RNG(seed ^ 0x2545f491);
    for (let i = 0; i < vertexCount; i++) {
      const a = (i / vertexCount) * Math.PI * 2;
      const r = MAP_HALF * 0.97 * this.rng.range(0.9, 1.04);
      this.vertices.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
    }
    this.from = this.vertices.map((v) => ({ ...v }));
    this.to = this.vertices.map((v) => ({ ...v }));
  }

  update(dt: number): void {
    if (this.step >= ZONE_STEPS.length) {
      this.phase = "final";
      this.damage = ZONE_STEPS[ZONE_STEPS.length - 1].damage;
      return;
    }

    const step = ZONE_STEPS[this.step];
    this.phaseTime += dt;
    this.damage = step.damage;

    if (this.phase === "waiting") {
      if (this.phaseTime >= step.wait) {
        this.phase = "shrinking";
        this.phaseTime = 0;
        this.prepareNextShape(step);
      }
      return;
    }

    if (this.phaseTime >= step.shrink) {
      this.vertices.forEach((v, i) => {
        v.x = this.to[i].x;
        v.z = this.to[i].z;
      });
      this.from = this.vertices.map((v) => ({ ...v }));
      this.to = this.vertices.map((v) => ({ ...v }));
      this.phase = "waiting";
      this.phaseTime = 0;
      this.step += 1;
    }
  }

  /**
   * Each step shrinks toward an absolute target radius (a fraction of the map
   * radius) rather than a proportional cut, so the pacing matches the phase
   * table in the design doc: 72% -> 58% -> 47% -> 38% -> 30% -> 24% -> 19% -> 15%.
   */
  private prepareNextShape(step: ZoneStep): void {
    const targetRadius = TARGET_SCALE[this.step] * MAP_HALF;
    const cx = this.vertices.reduce((s, v) => s + v.x, 0) / this.vertices.length;
    const cz = this.vertices.reduce((s, v) => s + v.z, 0) / this.vertices.length;
    const avgR =
      this.vertices.reduce((s, v) => s + Math.hypot(v.x - cx, v.z - cz), 0) /
      this.vertices.length ||
      1;

    const driftX = this.rng.range(-1, 1) * MAP_HALF * 0.08;
    const driftZ = this.rng.range(-1, 1) * MAP_HALF * 0.08;
    const newCx = cx + driftX;
    const newCz = cz + driftZ;

    this.from = this.vertices.map((v) => ({ ...v }));
    this.to = this.vertices.map((v) => {
      const dx = v.x - cx;
      const dz = v.z - cz;
      const r = Math.hypot(dx, dz);
      const jitter = this.rng.range(0.92, 1.08);
      const scale = (targetRadius * jitter) / (r || 1);
      return { x: newCx + dx * scale, z: newCz + dz * scale };
    });
    void step;
  }

  polygon(): ZoneVertex[] {
    if (this.phase !== "shrinking") return this.vertices.map((v) => ({ ...v }));
    const step = ZONE_STEPS[this.step];
    const t = Math.min(1, Math.max(0, 1 - this.phaseTime / step.shrink));
    return this.vertices.map((_, i) => ({
      x: this.from[i].x + (this.to[i].x - this.from[i].x) * t,
      z: this.from[i].z + (this.to[i].z - this.from[i].z) * t,
    }));
  }

  contains(x: number, z: number): boolean {
    const poly = this.polygon();
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x;
      const zi = poly[i].z;
      const xj = poly[j].x;
      const zj = poly[j].z;
      const intersects = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  distanceOutside(x: number, z: number): number {
    const poly = this.polygon();
    let best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j].x;
      const az = poly[j].z;
      const bx = poly[i].x;
      const bz = poly[i].z;
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lenSq)) : 0;
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
    return best;
  }

  centroid(): { x: number; z: number } {
    const poly = this.polygon();
    const cx = poly.reduce((s, v) => s + v.x, 0) / poly.length;
    const cz = poly.reduce((s, v) => s + v.z, 0) / poly.length;
    return { x: cx, z: cz };
  }

  /** Approximate zone radius as a fraction of the map radius (1 = full map). */
  get scaleFraction(): number {
    const c = this.centroid();
    let max = 0;
    for (const v of this.polygon()) {
      max = Math.max(max, Math.hypot(v.x - c.x, v.z - c.z));
    }
    return clamp(max / MAP_HALF, 0, 1);
  }

  get secondsRemaining(): number {
    const step = ZONE_STEPS[this.step];
    if (!step) return 0;
    const total = this.phase === "waiting" ? step.wait : step.shrink;
    return Math.max(0, total - this.phaseTime);
  }

  get isFinal(): boolean {
    return this.step >= ZONE_STEPS.length;
  }
}
