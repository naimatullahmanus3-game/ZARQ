import type { Box, CoverPoint, Material } from "./types";
import { MAP_HALF, RNG } from "./core";

export interface GreyboxRegion {
  id: "containers" | "blocks" | "ridge";
  label: string;
  cx: number;
  cz: number;
  radius: number;
  tint: number;
}

export interface Greybox {
  boxes: Box[];
  covers: CoverPoint[];
  regions: GreyboxRegion[];
  obstacles: { x: number; z: number; size: number }[];
}

const REGION_DEFS: Omit<GreyboxRegion, "tint">[] = [
  { id: "containers", label: "Containers", cx: -95, cz: 40, radius: 105 },
  { id: "blocks", label: "Blocks", cx: 85, cz: -30, radius: 110 },
  { id: "ridge", label: "Ridge", cx: 10, cz: -140, radius: 120 },
];

function box(
  x: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  y = 0,
  material: Material = "concrete",
): Box {
  return {
    minX: x - sx / 2,
    maxX: x + sx / 2,
    minY: y,
    maxY: y + sy,
    minZ: z - sz / 2,
    maxZ: z + sz / 2,
    material,
  };
}

/**
 * Hand-built 500m greybox with three combat profiles:
 * containers = medium range broken sightlines, blocks = close range verticality,
 * ridge = long range high ground.
 */
export function buildGreybox(seed: number): Greybox {
  const rng = new RNG(seed);
  const boxes: Box[] = [];
  const covers: CoverPoint[] = [];
  const obstacles: { x: number; z: number; size: number }[] = [];

  // Perimeter walls (soft bound, not kill-zone).
  const t = 3;
  boxes.push(box(0, -MAP_HALF, MAP_HALF * 2, 8, t, 0, "concrete"));
  boxes.push(box(0, MAP_HALF, MAP_HALF * 2, 8, t, 0, "concrete"));
  boxes.push(box(-MAP_HALF, 0, t, 8, MAP_HALF * 2, 0, "concrete"));
  boxes.push(box(MAP_HALF, 0, t, 8, MAP_HALF * 2, 0, "concrete"));

  // --- Containers region: long rows of hard cover with broken sightlines.
  for (let row = 0; row < 5; row++) {
    const z = -20 + row * 26 + rng.range(-4, 4);
    const x = -130 + rng.range(-20, 20);
    const count = rng.int(3, 5);
    for (let i = 0; i < count; i++) {
      const cx = x + i * 8.5 + rng.range(-1.5, 1.5);
      const cz = z + rng.range(-2.5, 2.5);
      const sx = rng.range(4.5, 7);
      const sz = rng.range(2.4, 3.2);
      const sy = rng.range(2.6, 3.4);
      boxes.push(box(cx, cz, sx, sy, sz, 0, "metal"));
      obstacles.push({ x: cx, z: cz, size: Math.max(sx, sz) });
      covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
    }
  }
  // Gantry crane legs for high cover.
  for (let i = 0; i < 4; i++) {
    const cx = -110 + i * 24;
    boxes.push(box(cx, 95, 1.4, 14, 1.4, 0, "metal"));
    covers.push({ x: cx, z: 95, nx: 0, nz: 1 });
  }
  boxes.push(box(-86, 95, 74, 1.2, 3, 13.5, "metal"));

  // --- Blocks region: mid-rise interiors and alleys.
  for (let b = 0; b < 9; b++) {
    const cx = 30 + (b % 3) * 34 + rng.range(-6, 6);
    const cz = -80 + Math.floor(b / 3) * 40 + rng.range(-6, 6);
    const sx = rng.range(12, 18);
    const sz = rng.range(12, 18);
    const floors = rng.int(2, 4);
    const fh = 3.4;
    // Ground floor walls with a doorway gap.
    const gap = rng.range(-sx / 4, sx / 4);
    const half = (sx - 3) / 2;
    boxes.push(box(cx - half - 1.5, cz, 3, fh, sz, 0, "concrete"));
    boxes.push(box(cx + half + 1.5, cz, 3, fh, sz, 0, "concrete"));
    boxes.push(box(cx + gap, cz, 3, fh, sz, 0, "concrete"));
    boxes.push(box(cx, cz - sz / 2 - 1.5, sx + 6, fh, 3, 0, "concrete"));
    boxes.push(box(cx, cz + sz / 2 + 1.5, sx + 6, fh, 3, 0, "concrete"));
    // Upper floors as solid slabs with a stair block.
    for (let f = 1; f < floors; f++) {
      boxes.push(box(cx, cz, sx + 6, 0.6, sz + 6, f * fh, "concrete"));
    }
    boxes.push(box(cx + sx / 2 + 2, cz + sz / 2, 3, fh, 3, 0, "concrete"));
    boxes.push(box(cx + sx / 2 + 2.6, cz + sz / 2, 2.4, 0.4, 2.4, fh, "concrete"));
    obstacles.push({ x: cx, z: cz, size: Math.max(sx, sz) });
    covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
  }

  // --- Ridge region: high ground with sparse cover.
  for (let i = 0; i < 26; i++) {
    const cx = rng.range(-110, 130);
    const cz = rng.range(-220, -60);
    const s = rng.range(4, 13);
    const h = rng.range(3, 11);
    boxes.push(box(cx, cz, s, h, s, 0, "terrain"));
    obstacles.push({ x: cx, z: cz, size: s });
    covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
  }
  // Bunkers: hard cover with a single entrance.
  for (const [bx, bz] of [[-30, -175], [55, -190]] as const) {
    boxes.push(box(bx, bz, 16, 4.2, 16, 0, "concrete"));
    boxes.push(box(bx, bz, 9, 4.2, 9, 4.2, "concrete"));
    obstacles.push({ x: bx, z: bz, size: 16 });
    covers.push({ x: bx, z: bz, nx: 0, nz: 1 });
  }

  // Scattered soft cover across the whole map.
  for (let i = 0; i < 40; i++) {
    const cx = rng.range(-MAP_HALF + 20, MAP_HALF - 20);
    const cz = rng.range(-MAP_HALF + 20, MAP_HALF - 20);
    const s = rng.range(1.6, 4.5);
    boxes.push(box(cx, cz, s, rng.range(1, 2.2), s, 0, rng.chance(0.4) ? "foliage" : "wood"));
    obstacles.push({ x: cx, z: cz, size: s });
  }

  return {
    boxes,
    covers,
    regions: REGION_DEFS.map((r) => ({ ...r, tint: rng.int(0, 3) })),
    obstacles,
  };
}

/** Axis-aligned box overlap test used for bullet and line-of-sight checks. */
export function segmentHitsBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  b: Box,
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  const slab = (origin: number, dir: number, lo: number, hi: number): boolean => {
    if (Math.abs(dir) < 1e-8) return origin >= lo && origin <= hi;
    const inv = 1 / dir;
    let t1 = (lo - origin) * inv;
    let t2 = (hi - origin) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    return tmax >= tmin;
  };

  if (!slab(ox, dx, b.minX, b.maxX)) return null;
  if (!slab(oy, dy, b.minY, b.maxY)) return null;
  if (!slab(oz, dz, b.minZ, b.maxZ)) return null;
  return tmin;
}

/** Nearest world geometry hit along a ray, or null if the ray is unobstructed. */
export function raycastWorld(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  boxes: Box[],
): { distance: number; material: Material } | null {
  let best: { distance: number; material: Material } | null = null;
  for (const b of boxes) {
    const hit = segmentHitsBox(ox, oy, oz, dx, dy, dz, maxDist, b);
    if (hit !== null && (best === null || hit < best.distance)) {
      best = { distance: hit, material: b.material };
    }
  }
  return best;
}

export function hasLineOfSight(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  boxes: Box[],
): boolean {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-6) return true;
  const hit = raycastWorld(ax, ay, az, dx / len, dy / len, dz / len, len, boxes);
  return hit === null;
}
