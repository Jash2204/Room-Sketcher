/**
 * Doors and windows are rectangular holes in a wall. Rather than boolean-cut
 * the wall geometry, we decompose the solid part of the wall into axis-aligned
 * PANELS around the openings (left/right of each hole, plus sill and lintel
 * strips). The renderer draws one box per panel and a glass pane / door leaf
 * inside each opening. All of this is pure geometry, unit-tested here.
 *
 * Wall-local coordinates: `x` runs 0…wallLength from the wall's `from`
 * endpoint; `y` runs 0…wallHeight from the floor.
 */
import type { Opening, OpeningKind, WallSegment } from '@shared/types';
import { wallLength } from './walls';

/** A solid piece of wall in wall-local coordinates. */
export interface WallPanel {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Default sizes when adding an opening (metres). */
export const OPENING_DEFAULTS: Record<
  OpeningKind,
  { width: number; height: number; sill: number }
> = {
  door: { width: 0.9, height: 2.03, sill: 0 },
  window: { width: 1.2, height: 1.2, sill: 0.9 },
};

export const MIN_OPENING = 0.2;

export function openingLeft(o: Opening): number {
  return o.offset - o.width / 2;
}
export function openingRight(o: Opening): number {
  return o.offset + o.width / 2;
}
export function openingTop(o: Opening): number {
  return o.sill + o.height;
}

/**
 * Clamp an opening to physically fit the wall: width ≤ length, centre keeps
 * the opening within the run, and sill+height ≤ wall height (doors sit on the
 * floor). Returns a corrected copy.
 */
export function clampOpening(o: Opening, length: number, wallHeight: number): Opening {
  const width = Math.min(Math.max(o.width, MIN_OPENING), length);
  const sill = o.kind === 'door' ? 0 : Math.max(0, Math.min(o.sill, wallHeight - MIN_OPENING));
  const height = Math.min(Math.max(o.height, MIN_OPENING), wallHeight - sill);
  const half = width / 2;
  const offset = Math.min(Math.max(o.offset, half), length - half);
  return { ...o, width, height, sill, offset };
}

/** Do two openings overlap along the wall (with a small mullion gap)? */
export function openingsOverlap(a: Opening, b: Opening, gap = 0.05): boolean {
  return openingLeft(a) < openingRight(b) + gap && openingLeft(b) < openingRight(a) + gap;
}

/**
 * Would `candidate` fit on a wall of `length` alongside `existing` without
 * overlapping any of them? (existing assumed already valid/sorted-agnostic.)
 */
export function canPlaceOpening(
  candidate: Opening,
  existing: readonly Opening[],
  length: number,
  wallHeight: number,
): boolean {
  const c = clampOpening(candidate, length, wallHeight);
  if (openingRight(c) > length + 1e-6 || openingLeft(c) < -1e-6) return false;
  return existing.every((o) => !openingsOverlap(c, o));
}

/**
 * Solid wall panels = the wall rectangle minus the (non-overlapping) openings.
 * Openings are clamped and sorted; overlapping openings are skipped defensively.
 */
export function wallPanels(
  length: number,
  wallHeight: number,
  openings: readonly Opening[] = [],
): WallPanel[] {
  const valid: Opening[] = [];
  for (const raw of [...openings].sort((a, b) => a.offset - b.offset)) {
    const o = clampOpening(raw, length, wallHeight);
    if (valid.some((v) => openingsOverlap(v, o, 0))) continue; // skip overlaps
    valid.push(o);
  }
  const panels: WallPanel[] = [];
  let cursor = 0;
  for (const o of valid) {
    const left = openingLeft(o);
    const right = openingRight(o);
    if (left > cursor + 1e-9) panels.push({ x0: cursor, x1: left, y0: 0, y1: wallHeight });
    if (o.sill > 1e-9) panels.push({ x0: left, x1: right, y0: 0, y1: o.sill });
    const top = openingTop(o);
    if (top < wallHeight - 1e-9) panels.push({ x0: left, x1: right, y0: top, y1: wallHeight });
    cursor = right;
  }
  if (cursor < length - 1e-9) panels.push({ x0: cursor, x1: length, y0: 0, y1: wallHeight });
  return panels;
}

/** Openings that survived clamping/overlap resolution — what the renderer draws holes for. */
export function resolvedOpenings(
  length: number,
  wallHeight: number,
  openings: readonly Opening[] = [],
): Opening[] {
  const valid: Opening[] = [];
  for (const raw of [...openings].sort((a, b) => a.offset - b.offset)) {
    const o = clampOpening(raw, length, wallHeight);
    if (valid.some((v) => openingsOverlap(v, o, 0))) continue;
    valid.push(o);
  }
  return valid;
}

/**
 * Carry openings from an old set of walls to a new set after a reshape, by
 * matching each new wall to the nearest old wall of the same orientation and
 * copying its openings (scaling the offset to the new length and re-clamping).
 * Openings that no longer fit are dropped. Keeps doors/windows alive through
 * wall moves without needing stable wall ids.
 */
export function carryOpenings(
  oldWalls: readonly WallSegment[],
  newWalls: WallSegment[],
): WallSegment[] {
  const sources = oldWalls.filter((w) => (w.openings?.length ?? 0) > 0);
  if (sources.length === 0) return newWalls;
  return newWalls.map((wall) => {
    const mid = { x: (wall.from.x + wall.to.x) / 2, z: (wall.from.z + wall.to.z) / 2 };
    let best: WallSegment | undefined;
    let bestDist = Infinity;
    for (const src of sources) {
      const sMid = { x: (src.from.x + src.to.x) / 2, z: (src.from.z + src.to.z) / 2 };
      const d = Math.hypot(mid.x - sMid.x, mid.z - sMid.z);
      if (d < bestDist) {
        bestDist = d;
        best = src;
      }
    }
    if (!best || bestDist > 0.75) return wall;
    const oldLen = wallLength(best);
    const newLen = wallLength(wall);
    const scale = oldLen > 1e-6 ? newLen / oldLen : 1;
    const carried: Opening[] = [];
    for (const o of best.openings ?? []) {
      const moved = clampOpening({ ...o, offset: o.offset * scale }, newLen, wall.height);
      if (!carried.some((c) => openingsOverlap(c, moved))) carried.push(moved);
    }
    return carried.length > 0 ? { ...wall, openings: carried } : wall;
  });
}
