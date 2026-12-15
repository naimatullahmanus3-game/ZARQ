import type { Box, CoverPoint, Material } from "./types";
import { MAP_HALF, RNG } from "./core";

export interface GreyboxRegion {
  id: "containers" | "blocks" | "ridge" | "spine" | "yard" | "underpass";
  label: string;
  cx: number;
  cz: number;
  radius: number;
  tint: number;
}

export type MapVariant = "quartermaster" | "kestrel";

export interface Greybox {
  variant: MapVariant;
  boxes: Box[];
  covers: CoverPoint[];
  regions: GreyboxRegion[];
  obstacles: { x: number; z: number; size: number }[];
}

const REGION_DEFS: Omit<GreyboxRegion, "tint">[] = [
  { id: "containers", label: "Containers", cx: -300, cz: 130, radius: 340 },
  { id: "blocks", label: "Blocks", cx: 280, cz: -100, radius: 350 },
  { id: "ridge", label: "Ridge", cx: 30, cz: -450, radius: 380 },
];

const KESTREL_REGION_DEFS: Omit<GreyboxRegion, "tint">[] = [
  { id: "spine", label: "Spine", cx: -120, cz: -330, radius: 360 },
  { id: "yard", label: "Yard", cx: 340, cz: 250, radius: 330 },
  { id: "underpass", label: "Underpass", cx: -420, cz: 330, radius: 320 },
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
 * Hand-built 1.6km greybox with three combat profiles:
 * containers = medium range broken sightlines, blocks = close range verticality,
 * ridge = long range high ground.
 */
export function buildGreybox(seed: number, variant: MapVariant = "quartermaster"): Greybox {
  if (variant === "kestrel") return buildKestrel(seed);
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
  for (let row = 0; row < 9; row++) {
    const z = -60 + row * 84 + rng.range(-12, 12);
    const x = -430 + rng.range(-60, 60);
    const count = rng.int(4, 7);
    for (let i = 0; i < count; i++) {
      const cx = x + i * 27 + rng.range(-5, 5);
      const cz = z + rng.range(-8, 8);
      const sx = rng.range(14, 22);
      const sz = rng.range(8, 11);
      const sy = rng.range(8, 11);
      boxes.push(box(cx, cz, sx, sy, sz, 0, "metal"));
      obstacles.push({ x: cx, z: cz, size: Math.max(sx, sz) });
      covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
    }
  }
  // Gantry crane legs for high cover.
  for (let i = 0; i < 5; i++) {
    const cx = -350 + i * 78;
    boxes.push(box(cx, 300, 4, 42, 4, 0, "metal"));
    covers.push({ x: cx, z: 300, nx: 0, nz: 1 });
  }
  boxes.push(box(-270, 300, 240, 3.5, 9, 40, "metal"));

  // --- Blocks region: mid-rise interiors and alleys.
  for (let b = 0; b < 16; b++) {
    const cx = 90 + (b % 4) * 110 + rng.range(-18, 18);
    const cz = -260 + Math.floor(b / 4) * 130 + rng.range(-18, 18);
    const sx = rng.range(38, 56);
    const sz = rng.range(38, 56);
    const floors = rng.int(2, 4);
    const fh = 11;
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
    boxes.push(box(cx + sx / 2 + 8, cz + sz / 2, 10, fh, 10, 0, "concrete"));
    boxes.push(box(cx + sx / 2 + 11, cz + sz / 2, 8, 1.4, 8, fh, "concrete"));
    obstacles.push({ x: cx, z: cz, size: Math.max(sx, sz) });
    covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
  }

  // --- Ridge region: high ground with sparse cover.
  for (let i = 0; i < 70; i++) {
    const cx = rng.range(-360, 420);
    const cz = rng.range(-700, -190);
    const s = rng.range(12, 40);
    const h = rng.range(8, 30);
    boxes.push(box(cx, cz, s, h, s, 0, "terrain"));
    obstacles.push({ x: cx, z: cz, size: s });
    covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
  }
  // Bunkers: hard cover with a single entrance.
  for (const [bx, bz] of [[-100, -560], [180, -610]] as const) {
    boxes.push(box(bx, bz, 52, 13, 52, 0, "concrete"));
    boxes.push(box(bx, bz, 28, 13, 28, 13, "concrete"));
    obstacles.push({ x: bx, z: bz, size: 16 });
    covers.push({ x: bx, z: bz, nx: 0, nz: 1 });
  }

  // Scattered soft cover across the whole map.
  for (let i = 0; i < 130; i++) {
    const cx = rng.range(-MAP_HALF + 20, MAP_HALF - 20);
    const cz = rng.range(-MAP_HALF + 20, MAP_HALF - 20);
    const s = rng.range(5, 14);
    boxes.push(box(cx, cz, s, rng.range(3, 7), s, 0, rng.chance(0.4) ? "foliage" : "wood"));
    obstacles.push({ x: cx, z: cz, size: s });
  }

  return {
    variant,
    boxes,
    covers,
    regions: REGION_DEFS.map((r) => ({ ...r, tint: rng.int(0, 3) })),
    obstacles,
  };
}

/**
 * "Kestrel" — the second combat profile (design doc 05-world.md). A dense
 * mid-rise city block rather than an industrial map:
 *
 * - spine    = narrow street canyons between tall blocks, vertical fights
 * - yard     = container stacks and hard cover, mid-range broken sightlines
 * - underpass= highway interchange, sparse cover and long open sightlines
 *
 * Denser than Quartermaster by design, so the spawn spread and the early
 * looting window have to keep the opening minute civilised.
 */
function buildKestrel(seed: number): Greybox {
  const rng = new RNG(seed ^ 0x7f4a7c15);
  const boxes: Box[] = [];
  const covers: CoverPoint[] = [];
  const obstacles: { x: number; z: number; size: number }[] = [];

  const t = 3;
  boxes.push(box(0, -MAP_HALF, MAP_HALF * 2, 8, t, 0, "concrete"));
  boxes.push(box(0, MAP_HALF, MAP_HALF * 2, 8, t, 0, "concrete"));
  boxes.push(box(-MAP_HALF, 0, t, 8, MAP_HALF * 2, 0, "concrete"));
  boxes.push(box(MAP_HALF, 0, t, 8, MAP_HALF * 2, 0, "concrete"));

  // --- Spine: a main street flanked by tall blocks, with alleys between.
  const streetZ = -330;
  for (let b = 0; b < 18; b++) {
    const side = b % 2 === 0 ? 1 : -1;
    const cx = -520 + Math.floor(b / 2) * 130 + rng.range(-20, 20);
    const cz = streetZ + side * rng.range(48, 78);
    const sx = rng.range(46, 70);
    const sz = rng.range(46, 70);
    const floors = rng.int(3, 6);
    const fh = 10.5;
    // Ground floor: three walls with a gap, so every block has a way in.
    const gap = rng.range(-sx / 4, sx / 4);
    const half = (sx - 3) / 2;
    boxes.push(box(cx - half - 1.5, cz, 3, fh, sz, 0, "concrete"));
    boxes.push(box(cx + half + 1.5, cz, 3, fh, sz, 0, "concrete"));
    boxes.push(box(cx + gap, cz, 3, fh, sz, 0, "concrete"));
    boxes.push(box(cx, cz - sz / 2 - 1.5, sx + 6, fh, 3, 0, "concrete"));
    boxes.push(box(cx, cz + sz / 2 + 1.5, sx + 6, fh, 3, 0, "concrete"));
    // Upper floors: solid slabs with a stair core.
    for (let f = 1; f < floors; f++) {
      boxes.push(box(cx, cz, sx + 4, 0.6, sz + 4, f * fh, "concrete"));
    }
    boxes.push(box(cx + sx / 2 + 7, cz + sz / 2, 9, fh, 9, 0, "concrete"));
    boxes.push(box(cx + sx / 2 + 9, cz + sz / 2, 7, 1.4, 7, fh, "concrete"));
    obstacles.push({ x: cx, z: cz, size: Math.max(sx, sz) });
    covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
  }
  // Street furniture and parked containers for mid-range cover.
  for (let i = 0; i < 26; i++) {
    const cx = rng.range(-560, 320);
    const cz = streetZ + rng.range(-26, 26);
    boxes.push(box(cx, cz, rng.range(10, 18), rng.range(4, 7), rng.range(6, 9), 0, "metal"));
    obstacles.push({ x: cx, z: cz, size: 9 });
  }

  // --- Yard: container stacks and warehouse sheds.
  for (let row = 0; row < 8; row++) {
    const z = 60 + row * 78 + rng.range(-10, 10);
    const x = 300 + rng.range(-50, 50);
    const count = rng.int(4, 6);
    for (let i = 0; i < count; i++) {
      const cx = x + i * 26 + rng.range(-4, 4);
      const cz = z + rng.range(-7, 7);
      const sx = rng.range(13, 21);
      const sz = rng.range(8, 11);
      const sy = rng.range(8, 11);
      boxes.push(box(cx, cz, sx, sy, sz, 0, "metal"));
      obstacles.push({ x: cx, z: cz, size: Math.max(sx, sz) });
      covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
    }
  }
  for (let i = 0; i < 5; i++) {
    const cx = rng.range(180, 520);
    const cz = rng.range(40, 520);
    const sx = rng.range(50, 80);
    const sz = rng.range(40, 60);
    boxes.push(box(cx, cz, sx, 12, sz, 0, "metal"));
    boxes.push(box(cx, cz, sx + 6, 0.6, sz + 6, 12, "metal"));
    obstacles.push({ x: cx, z: cz, size: Math.max(sx, sz) });
    covers.push({ x: cx, z: cz, nx: 0, nz: 1 });
  }

  // --- Underpass: highway ramps and pillars, sparse cover, long sightlines.
  for (let i = 0; i < 4; i++) {
    const cz = 180 + i * 120 + rng.range(-30, 30);
    const cx = -420 + rng.range(-90, 90);
    const len = rng.range(300, 520);
    const angle = rng.range(-0.6, 0.6);
    // Ramp: a line of pillars carrying a raised deck.
    for (let p = 0; p < 7; p++) {
      const t2 = p / 6;
      const px = cx + (t2 - 0.5) * len * Math.cos(angle);
      const pz = cz + (t2 - 0.5) * len * Math.sin(angle);
      boxes.push(box(px, pz, 7, 9, 7, 0, "concrete"));
      obstacles.push({ x: px, z: pz, size: 6 });
    }
    boxes.push(box(cx, cz, len, 1.4, 26, 9, "concrete"));
    boxes.push(box(cx, cz, len, 1.4, 9, 18, "concrete"));
  }
  for (let i = 0; i < 40; i++) {
    const cx = rng.range(-740, -80);
    const cz = rng.range(40, 700);
    const s = rng.range(4, 12);
    boxes.push(box(cx, cz, s, rng.range(3, 6), s, 0, rng.chance(0.5) ? "foliage" : "wood"));
    obstacles.push({ x: cx, z: cz, size: s });
  }

  return {
    variant: "kestrel",
    boxes,
    covers,
    regions: KESTREL_REGION_DEFS.map((r) => ({ ...r, tint: rng.int(0, 3) })),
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
): { distance: number; material: Material; barrierId?: number } | null {
  let best: { distance: number; material: Material; barrierId?: number } | null = null;
  for (const b of boxes) {
    const hit = segmentHitsBox(ox, oy, oz, dx, dy, dz, maxDist, b);
    if (hit !== null && (best === null || hit < best.distance)) {
      best = { distance: hit, material: b.material, barrierId: b.barrierId };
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
