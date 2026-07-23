/**
 * Wall editing on a rectilinear floor polygon. Walls are the polygon's edges
 * (axis-aligned); a "wall" is identified by its index in the vertex loop.
 *
 * The only edit that keeps a closed rectilinear loop valid without cascading
 * is MOVING A WALL PERPENDICULAR to itself: it touches exactly the two shared
 * endpoints' perpendicular coordinate, so the neighbouring (perpendicular)
 * walls simply grow or shrink. A wall's *length* is therefore a derived
 * consequence of where its perpendicular neighbours sit — to make a room
 * wider you move the east or west wall outward.
 *
 * Adding walls = inserting a rectangular jog (alcove out / recess in) into a
 * wall (+4 walls); removing = collapsing that jog back to a straight wall.
 * Every operation returns a fresh polygon or null when it would break the
 * polygon (self-intersection, min edge/area), so an invalid edit is simply
 * rejected — the scene can never become degenerate.
 */
import type { Vec2 } from '@shared/types';
import { mergeCollinear, normalizeCcw, polygonArea } from './roomPlan';

export const MIN_EDGE = 0.15; // metres — shortest allowed wall
export const MIN_AREA = 0.5; // m² — smallest allowed room
const EPS = 1e-7;

export type WallOrientation = 'h' | 'v';

export interface WallInfo {
  index: number;
  orientation: WallOrientation;
  /** Length in metres. */
  length: number;
  /** Perpendicular coordinate: z for horizontal walls, x for vertical walls. */
  position: number;
  from: Vec2;
  to: Vec2;
  mid: Vec2;
}

export function edgeOrientation(a: Vec2, b: Vec2): WallOrientation | 'd' {
  const dh = Math.abs(a.z - b.z);
  const dv = Math.abs(a.x - b.x);
  if (dh < EPS && dv > EPS) return 'h';
  if (dv < EPS && dh > EPS) return 'v';
  return 'd';
}

export function wallCount(poly: readonly Vec2[]): number {
  return poly.length;
}

export function wallInfo(poly: readonly Vec2[], index: number): WallInfo | null {
  const n = poly.length;
  if (index < 0 || index >= n) return null;
  const from = poly[index]!;
  const to = poly[(index + 1) % n]!;
  const orientation = edgeOrientation(from, to);
  if (orientation === 'd') return null;
  return {
    index,
    orientation,
    length: Math.hypot(to.x - from.x, to.z - from.z),
    position: orientation === 'h' ? from.z : from.x,
    from: { ...from },
    to: { ...to },
    mid: { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 },
  };
}

export function allWalls(poly: readonly Vec2[]): WallInfo[] {
  const out: WallInfo[] = [];
  for (let i = 0; i < poly.length; i++) {
    const info = wallInfo(poly, i);
    if (info) out.push(info);
  }
  return out;
}

/** Proper (interior) intersection of two segments — shared endpoints excluded. */
function properIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const denom = (b.x - a.x) * (d.z - c.z) - (b.z - a.z) * (d.x - c.x);
  if (Math.abs(denom) < EPS) {
    // Parallel — check collinear overlap (rectilinear walls sharing a line).
    const cross = (c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x);
    if (Math.abs(cross) > EPS) return false;
    const along = (p: Vec2) => (b.x - a.x) * (p.x - a.x) + (b.z - a.z) * (p.z - a.z);
    const len2 = (b.x - a.x) ** 2 + (b.z - a.z) ** 2 || 1;
    const tc = along(c) / len2;
    const td = along(d) / len2;
    const lo = Math.min(tc, td);
    const hi = Math.max(tc, td);
    return hi > EPS && lo < 1 - EPS; // overlapping interior
  }
  const t = ((c.x - a.x) * (d.z - c.z) - (c.z - a.z) * (d.x - c.x)) / denom;
  const u = ((c.x - a.x) * (b.z - a.z) - (c.z - a.z) * (b.x - a.x)) / denom;
  return t > EPS && t < 1 - EPS && u > EPS && u < 1 - EPS;
}

/** No non-adjacent edges cross or touch; no pinch points. */
export function isSimplePolygon(poly: readonly Vec2[]): boolean {
  const n = poly.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = poly[i]!;
    const b = poly[(i + 1) % n]!;
    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i || (i + 1) % n === j || (j + 1) % n === i;
      const c = poly[j]!;
      const d = poly[(j + 1) % n]!;
      if (adjacent) {
        if (properIntersect(a, b, c, d)) return false;
        continue;
      }
      if (properIntersect(a, b, c, d)) return false;
      // Non-adjacent edges must not share a vertex (pinch).
      for (const p of [a, b]) {
        for (const q of [c, d]) {
          if (Math.abs(p.x - q.x) < EPS && Math.abs(p.z - q.z) < EPS) return false;
        }
      }
    }
  }
  return true;
}

/** Validate + normalise a candidate polygon; null when it isn't a legal room. */
export function validateRoomPolygon(poly: readonly Vec2[]): Vec2[] | null {
  const merged = mergeCollinear(poly);
  if (merged.length < 4) return null;
  // All edges axis-aligned and long enough.
  for (let i = 0; i < merged.length; i++) {
    const info = wallInfo(merged, i);
    if (!info || info.orientation === undefined) return null;
    if (info.length < MIN_EDGE - EPS) return null;
  }
  if (polygonArea(merged) < MIN_AREA) return null;
  if (!isSimplePolygon(merged)) return null;
  return normalizeCcw(merged);
}

/**
 * Move wall `index` so its perpendicular coordinate becomes `position`
 * (z for a horizontal wall, x for a vertical wall). Returns the new polygon
 * or null if the move is illegal.
 */
export function setWallPosition(
  poly: readonly Vec2[],
  index: number,
  position: number,
): Vec2[] | null {
  const info = wallInfo(poly, index);
  if (!info) return null;
  const n = poly.length;
  const next = poly.map((p) => ({ x: p.x, z: p.z }));
  const a = next[index]!;
  const b = next[(index + 1) % n]!;
  if (info.orientation === 'h') {
    a.z = position;
    b.z = position;
  } else {
    a.x = position;
    b.x = position;
  }
  return validateRoomPolygon(next);
}

/** Nudge wall `index` by `delta` metres along its perpendicular axis. */
export function moveWall(poly: readonly Vec2[], index: number, delta: number): Vec2[] | null {
  const info = wallInfo(poly, index);
  if (!info) return null;
  return setWallPosition(poly, index, info.position + delta);
}

export interface NicheSpec {
  /** Length of the jog along the wall (metres). */
  span?: number;
  /** How far the jog protrudes/recesses (metres). */
  depth?: number;
  /** 'out' bumps outward (alcove); 'in' recesses into the room. */
  direction?: 'in' | 'out';
}

/**
 * Insert a rectangular jog centred on wall `index` (adds four walls). The wall
 * must be long enough to leave a stub of at least MIN_EDGE on each side.
 */
export function addNiche(
  poly: readonly Vec2[],
  index: number,
  spec: NicheSpec = {},
): Vec2[] | null {
  const info = wallInfo(poly, index);
  if (!info) return null;
  const span = spec.span ?? Math.min(info.length / 3, 0.8);
  const depth = spec.depth ?? 0.5;
  const direction = spec.direction ?? 'out';
  if (span < MIN_EDGE || depth < MIN_EDGE) return null;
  if (span > info.length - 2 * MIN_EDGE) return null;

  const a = info.from;
  const b = info.to;
  const len = info.length || 1;
  const u = { x: (b.x - a.x) / len, z: (b.z - a.z) / len }; // along wall
  // Inward normal (interior on the left of a→b for CCW): (-dz, dx).
  const inward = { x: -(b.z - a.z) / len, z: (b.x - a.x) / len };
  const sign = direction === 'in' ? 1 : -1;
  const off = { x: inward.x * depth * sign, z: inward.z * depth * sign };
  const mid = info.mid;
  const p1 = { x: mid.x - u.x * (span / 2), z: mid.z - u.z * (span / 2) };
  const p4 = { x: mid.x + u.x * (span / 2), z: mid.z + u.z * (span / 2) };
  const q1 = { x: p1.x + off.x, z: p1.z + off.z };
  const q2 = { x: p4.x + off.x, z: p4.z + off.z };

  const n = poly.length;
  const next: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    next.push({ x: poly[i]!.x, z: poly[i]!.z });
    if (i === index) next.push(p1, q1, q2, p4);
  }
  return validateRoomPolygon(next);
}

/**
 * If wall `index` is part of a rectangular jog (either its recessed/protruding
 * face or one of its two sides), collapse the jog back to a straight wall.
 * Returns the flattened polygon or null when `index` isn't a removable jog.
 */
export function removeNiche(poly: readonly Vec2[], index: number): Vec2[] | null {
  const n = poly.length;
  if (n < 8) return null; // a jog needs at least rectangle(4) + 4
  // A jog is four consecutive edges: stub-side, face, side, whose outer
  // neighbours (the two base stubs) are collinear. The face is the middle
  // edge parallel to the base. Try every rotation so any of the three jog
  // walls the user clicked resolves to the same feature.
  for (const faceOffset of [0, -1, 1]) {
    const face = (index + faceOffset + n) % n;
    const collapsed = tryCollapseJog(poly, face);
    if (collapsed) return collapsed;
  }
  return null;
}

function tryCollapseJog(poly: readonly Vec2[], face: number): Vec2[] | null {
  const n = poly.length;
  // Vertices around the face edge (face = q1→q2):
  //  A = v[face-2], p1 = v[face-1], q1 = v[face], q2 = v[face+1], p4 = v[face+2], B = v[face+3]
  const A = poly[(face - 2 + n) % n]!;
  const p1 = poly[(face - 1 + n) % n]!;
  const q1 = poly[face]!;
  const q2 = poly[(face + 1) % n]!;
  const p4 = poly[(face + 2) % n]!;
  const B = poly[(face + 3) % n]!;

  const oFace = edgeOrientation(q1, q2);
  const oSideL = edgeOrientation(p1, q1);
  const oSideR = edgeOrientation(q2, p4);
  const oBaseL = edgeOrientation(A, p1);
  const oBaseR = edgeOrientation(p4, B);
  if (oFace === 'd' || oSideL === 'd' || oSideR === 'd') return null;
  // Face parallel to base; sides perpendicular to face.
  if (oSideL !== oSideR || oSideL === oFace) return null;
  if (oBaseL !== oFace || oBaseR !== oFace) return null;
  // Base stubs collinear: same perpendicular coordinate as each other.
  const perp = (o: WallOrientation, p: Vec2) => (o === 'h' ? p.z : p.x);
  if (Math.abs(perp(oFace, A) - perp(oFace, B)) > EPS) return null;
  // Base stubs and face on opposite sides of nothing — just rebuild without jog.
  const removed = new Set([(face - 1 + n) % n, face, (face + 1) % n, (face + 2) % n]);
  const next = poly.filter((_, i) => !removed.has(i)).map((p) => ({ x: p.x, z: p.z }));
  return validateRoomPolygon(next);
}

export function canRemoveNiche(poly: readonly Vec2[], index: number): boolean {
  return removeNiche(poly, index) !== null;
}
