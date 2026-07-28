/**
 * Non-rectangular floor plans: a room is its bounding rectangle minus
 * rectangular CORNER CUT-OUTS ("subtract the closet"). Overlapping cuts on
 * one corner union into staircase shapes, so plans like
 *
 *     ┌────cut────┬─────────┐        ┌───────┬─────────────┐
 *     ├───┘       │         │        │ notch │             │
 *     │           │  room   │        ├───────┘    room     │
 *     └───────────┴─────────┘        └─────────────────────┘
 *
 * are all expressible. The polygon is produced by a rectilinear grid trace:
 * coordinate-compress all cut boundaries, mark interior cells, walk the
 * boundary. Coordinates are room space (origin = centre of the bounding
 * rectangle, north = −z), counter-clockwise seen from above (+y).
 */
import type { RoomConfig, RoomCut, Vec2, WallSegment } from '@shared/types';
import { DEFAULT_WALL_THICKNESS, ROOM_IDENTITY_DEFAULT, wallsForRect } from './walls';

const EPS = 1e-9;

/** Clamp cut sizes so a cut can never consume the whole room. */
export function sanitizeCuts(width: number, depth: number, cuts: readonly RoomCut[]): RoomCut[] {
  return cuts
    .map((cut) => ({
      ...cut,
      width: Math.min(Math.max(cut.width, 0.1), width - 0.5),
      depth: Math.min(Math.max(cut.depth, 0.1), depth - 0.5),
    }))
    .filter((cut) => cut.width > 0 && cut.depth > 0);
}

/** Cut rectangle in room space: [x0, x1] × [z0, z1]. */
function cutRect(width: number, depth: number, cut: RoomCut): [number, number, number, number] {
  const hw = width / 2;
  const hd = depth / 2;
  const west = cut.corner === 'nw' || cut.corner === 'sw';
  const north = cut.corner === 'nw' || cut.corner === 'ne';
  const x0 = west ? -hw : hw - cut.width;
  const x1 = west ? -hw + cut.width : hw;
  const z0 = north ? -hd : hd - cut.depth;
  const z1 = north ? -hd + cut.depth : hd;
  return [x0, x1, z0, z1];
}

/**
 * Trace the floor polygon of (bounding rect − union of cuts).
 * Returns a CCW-from-above polygon with collinear points merged, or null for
 * a plain rectangle (no effective cuts).
 */
export function polygonFromCuts(
  width: number,
  depth: number,
  cuts: readonly RoomCut[],
): Vec2[] | null {
  const clean = sanitizeCuts(width, depth, cuts);
  if (clean.length === 0) return null;
  const hw = width / 2;
  const hd = depth / 2;
  const rects = clean.map((c) => cutRect(width, depth, c));

  const xs = [...new Set([-hw, hw, ...rects.flatMap((r) => [r[0], r[1]])])].sort((a, b) => a - b);
  const zs = [...new Set([-hd, hd, ...rects.flatMap((r) => [r[2], r[3]])])].sort((a, b) => a - b);

  const inside = (ix: number, iz: number): boolean => {
    if (ix < 0 || iz < 0 || ix >= xs.length - 1 || iz >= zs.length - 1) return false;
    const cx = (xs[ix]! + xs[ix + 1]!) / 2;
    const cz = (zs[iz]! + zs[iz + 1]!) / 2;
    for (const [x0, x1, z0, z1] of rects) {
      if (cx > x0 + EPS && cx < x1 - EPS && cz > z0 + EPS && cz < z1 - EPS) return false;
    }
    return true;
  };

  // Directed boundary edges with the interior on the LEFT (⇒ CCW from above
  // in our x-right / z-down-on-plan frame the loop comes out consistently;
  // orientation is normalised by signed area below).
  const key = (x: number, z: number) => `${x.toFixed(6)}|${z.toFixed(6)}`;
  const edges = new Map<string, { from: Vec2; to: Vec2 }>();
  for (let ix = 0; ix < xs.length - 1; ix++) {
    for (let iz = 0; iz < zs.length - 1; iz++) {
      if (!inside(ix, iz)) continue;
      const x0 = xs[ix]!;
      const x1 = xs[ix + 1]!;
      const z0 = zs[iz]!;
      const z1 = zs[iz + 1]!;
      if (!inside(ix, iz - 1))
        edges.set(key(x0, z0), { from: { x: x0, z: z0 }, to: { x: x1, z: z0 } });
      if (!inside(ix, iz + 1))
        edges.set(key(x1, z1), { from: { x: x1, z: z1 }, to: { x: x0, z: z1 } });
      if (!inside(ix - 1, iz))
        edges.set(key(x0, z1), { from: { x: x0, z: z1 }, to: { x: x0, z: z0 } });
      if (!inside(ix + 1, iz))
        edges.set(key(x1, z0), { from: { x: x1, z: z0 }, to: { x: x1, z: z1 } });
    }
  }
  if (edges.size === 0) return null;

  // Chain edges into a loop starting from the lexicographically smallest vertex.
  const startKey = [...edges.keys()].sort()[0]!;
  const loop: Vec2[] = [];
  let currentKey = startKey;
  for (let guard = 0; guard <= edges.size; guard++) {
    const edge = edges.get(currentKey);
    if (!edge) break;
    loop.push(edge.from);
    currentKey = key(edge.to.x, edge.to.z);
    if (currentKey === startKey) break;
  }
  if (loop.length < 4) return null;

  // Merge collinear runs.
  const merged: Vec2[] = [];
  for (let i = 0; i < loop.length; i++) {
    const prev = loop[(i - 1 + loop.length) % loop.length]!;
    const curr = loop[i]!;
    const next = loop[(i + 1) % loop.length]!;
    const d1x = Math.sign(curr.x - prev.x);
    const d1z = Math.sign(curr.z - prev.z);
    const d2x = Math.sign(next.x - curr.x);
    const d2z = Math.sign(next.z - curr.z);
    if (d1x === d2x && d1z === d2z) continue;
    merged.push({ x: curr.x, z: curr.z });
  }
  if (merged.length === 4) {
    // Degenerate: cuts had no effect — treat as plain rectangle.
    return null;
  }
  return normalizeCcw(merged);
}

/** Signed area on the floor plane; positive = CCW seen from above (+y). */
export function polygonSignedArea(poly: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % poly.length]!;
    // Shoelace in the (x, z) plane; CCW from above means CW in x/z screen coords.
    sum += a.x * b.z - b.x * a.z;
  }
  return sum / 2;
}

export function polygonArea(poly: readonly Vec2[]): number {
  return Math.abs(polygonSignedArea(poly));
}

export interface BBox2 {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
}

export function polygonBBox(poly: readonly Vec2[]): BBox2 {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  return { minX, maxX, minZ, maxZ, width: maxX - minX, depth: maxZ - minZ };
}

/** Axis-aligned rectangle polygon centred on the origin, CCW. */
export function rectanglePolygon(width: number, depth: number): Vec2[] {
  const hw = width / 2;
  const hd = depth / 2;
  return normalizeCcw([
    { x: -hw, z: -hd },
    { x: hw, z: -hd },
    { x: hw, z: hd },
    { x: -hw, z: hd },
  ]);
}

/**
 * Remove duplicate consecutive vertices and collinear middles — a straight
 * run of edges collapses to a single edge. Keeps the polygon minimal so wall
 * counts reflect distinct walls.
 */
export function mergeCollinear(poly: readonly Vec2[], eps = 1e-7): Vec2[] {
  const dedup: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    if (Math.abs(p.x - q.x) < eps && Math.abs(p.z - q.z) < eps) continue;
    dedup.push({ x: p.x, z: p.z });
  }
  const n = dedup.length;
  if (n < 3) return dedup;
  const out: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const prev = dedup[(i - 1 + n) % n]!;
    const cur = dedup[i]!;
    const next = dedup[(i + 1) % n]!;
    const cross = (cur.x - prev.x) * (next.z - prev.z) - (cur.z - prev.z) * (next.x - prev.x);
    if (Math.abs(cross) < eps) continue; // collinear: drop cur
    out.push({ x: cur.x, z: cur.z });
  }
  return out;
}

/**
 * Normalise winding so that walking the polygon keeps the interior on the
 * LEFT when viewed from above (+y looking down): that is signed area > 0 in
 * our shoelace convention. wallsForPolygon relies on this for inward normals.
 */
export function normalizeCcw(poly: Vec2[]): Vec2[] {
  return polygonSignedArea(poly) > 0 ? poly : [...poly].reverse();
}

/** Ray-cast point-in-polygon (boundary counts as inside within eps). */
export function pointInPolygon(poly: readonly Vec2[], p: Vec2, eps = 1e-9): boolean {
  let insideFlag = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    // On-segment check.
    const cross = (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
    if (
      Math.abs(cross) < eps &&
      p.x >= Math.min(a.x, b.x) - eps &&
      p.x <= Math.max(a.x, b.x) + eps &&
      p.z >= Math.min(a.z, b.z) - eps &&
      p.z <= Math.max(a.z, b.z) + eps
    ) {
      return true;
    }
    if (a.z > p.z !== b.z > p.z) {
      const xInt = a.x + ((p.z - a.z) / (b.z - a.z)) * (b.x - a.x);
      if (p.x < xInt) insideFlag = !insideFlag;
    }
  }
  return insideFlag;
}

function segmentsCross(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean {
  const d = (a2.x - a1.x) * (b2.z - b1.z) - (a2.z - a1.z) * (b2.x - b1.x);
  if (Math.abs(d) < EPS) return false;
  const t = ((b1.x - a1.x) * (b2.z - b1.z) - (b1.z - a1.z) * (b2.x - b1.x)) / d;
  const u = ((b1.x - a1.x) * (a2.z - a1.z) - (b1.z - a1.z) * (a2.x - a1.x)) / d;
  return t > EPS && t < 1 - EPS && u > EPS && u < 1 - EPS;
}

/**
 * Does a convex quad (footprint corners) lie fully inside the polygon?
 * For concave rooms, corner containment alone is not enough — a notch can
 * poke into the middle of the footprint — so polygon edges must not cross
 * the quad either.
 */
export function polygonContainsQuad(
  poly: readonly Vec2[],
  corners: readonly { x: number; z: number }[],
  eps = 1e-6,
): boolean {
  for (const c of corners) {
    if (!pointInPolygon(poly, c, eps)) return false;
  }
  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i]!;
    const p2 = poly[(i + 1) % poly.length]!;
    for (let j = 0; j < corners.length; j++) {
      const q1 = corners[j]!;
      const q2 = corners[(j + 1) % corners.length]!;
      if (segmentsCross(p1, p2, q1, q2)) return false;
    }
  }
  return true;
}

/**
 * Build a full RoomConfig from bounding dimensions + cuts. Plain rectangles
 * (no effective cuts) keep the legacy four walls with stable n/e/s/w ids so
 * old projects and wall-mounted items are unaffected.
 */
export function buildRoomConfig(
  width: number,
  depth: number,
  height: number,
  units: RoomConfig['units'],
  cuts: readonly RoomCut[] = [],
  appearance: Pick<RoomConfig, 'floorColor' | 'wallColor'> = {},
): RoomConfig {
  const clean = sanitizeCuts(width, depth, cuts);
  const polygon = polygonFromCuts(width, depth, clean);
  const base: RoomConfig = {
    ...ROOM_IDENTITY_DEFAULT,
    origin: { x: 0, z: 0 },
    width,
    depth,
    height,
    walls: polygon ? wallsForPolygon(polygon, height) : wallsForRect(width, depth, height),
    units,
    ...appearance,
  };
  if (polygon) {
    base.cuts = clean;
    base.floorPlan = polygon;
  }
  return base;
}

/**
 * Build a RoomConfig from an authoritative user-edited polygon (wall editor).
 * `cuts` is cleared — the polygon is now the source of truth — and width/depth
 * follow the polygon's bounding box. A polygon that reduces to a plain
 * rectangle drops back to the legacy rectangle (four n/e/s/w walls, no
 * floorPlan) so simple rooms stay simple.
 */
export function buildCustomRoom(
  polygon: readonly Vec2[],
  height: number,
  units: RoomConfig['units'],
  appearance: Pick<RoomConfig, 'floorColor' | 'wallColor'> = {},
): RoomConfig {
  const merged = normalizeCcw(mergeCollinear(polygon));
  const bbox = polygonBBox(merged);
  const isRect =
    merged.length === 4 && Math.abs(polygonArea(merged) - bbox.width * bbox.depth) < 1e-6;
  const base: RoomConfig = {
    ...ROOM_IDENTITY_DEFAULT,
    origin: { x: 0, z: 0 },
    width: bbox.width,
    depth: bbox.depth,
    height,
    walls: isRect ? wallsForRect(bbox.width, bbox.depth, height) : wallsForPolygon(merged, height),
    units,
    ...appearance,
  };
  if (!isRect) base.floorPlan = merged;
  return base;
}

/** The room's editable floor polygon: authored plan, or its rectangle. */
export function roomPolygon(room: RoomConfig): Vec2[] {
  if (room.floorPlan) return room.floorPlan.map((p) => ({ x: p.x, z: p.z }));
  return rectanglePolygon(room.width, room.depth);
}

/**
 * Walls from a floor polygon: one segment per edge, inward normal from the
 * winding (interior on the left of travel ⇒ inward = left-hand normal).
 * Ids are positional (`wall-p0` …) and stay stable while the vertex count
 * is unchanged.
 */
export function wallsForPolygon(poly: readonly Vec2[], height: number): WallSegment[] {
  return poly.map((from, i) => {
    const to = poly[(i + 1) % poly.length]!;
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    // With positive signed area (see normalizeCcw), the interior lies on the
    // (−dz, dx) side of each edge — verified: north wall west→east ⇒ (0, 1).
    // `|| 0` collapses -0 so serialise → reload stays byte-identical.
    const inward = { x: -dz / len || 0, z: dx / len || 0 };
    return {
      id: `wall-p${i}`,
      from: { ...from },
      to: { ...to },
      height,
      thickness: DEFAULT_WALL_THICKNESS,
      inward,
    };
  });
}
