/**
 * Grid, angle, and edge snapping. All pure; thresholds in metres/degrees.
 */
import type { PlacedItem, RoomConfig } from '@shared/types';
import { itemAABB } from './geometry';
import { DEG2RAD, RAD2DEG } from './math';

export function snapValue(v: number, step: number): number {
  if (step <= 0) return v;
  return Math.round(v / step) * step;
}

export function snapAngleRad(rad: number, stepDeg: number): number {
  if (stepDeg <= 0) return rad;
  return Math.round((rad * RAD2DEG) / stepDeg) * stepDeg * DEG2RAD;
}

export interface EdgeSnapResult {
  dx: number;
  dz: number;
  /** World coordinates of matched guide lines, for overlay rendering. */
  guidesX: number[];
  guidesZ: number[];
}

/**
 * Edge/centre alignment against other items and the room walls: finds the
 * smallest translation ≤ `threshold` per axis that lines an edge or centre of
 * the moving item up with a candidate edge/centre.
 */
export function edgeSnap(
  item: PlacedItem,
  others: readonly PlacedItem[],
  room: RoomConfig,
  threshold = 0.12,
): EdgeSnapResult {
  const box = itemAABB(item);
  const edgesX = [box.min.x, (box.min.x + box.max.x) / 2, box.max.x];
  const edgesZ = [box.min.z, (box.min.z + box.max.z) / 2, box.max.z];
  // Wall endpoints as snap candidates — covers rectangles AND polygon rooms
  // (notch edges become snap lines too).
  const candX: number[] = [0];
  const candZ: number[] = [0];
  for (const wall of room.walls) {
    candX.push(wall.from.x, wall.to.x);
    candZ.push(wall.from.z, wall.to.z);
  }
  for (const other of others) {
    if (other.instanceId === item.instanceId) continue;
    const ob = itemAABB(other);
    candX.push(ob.min.x, (ob.min.x + ob.max.x) / 2, ob.max.x);
    candZ.push(ob.min.z, (ob.min.z + ob.max.z) / 2, ob.max.z);
  }
  const best = (edges: number[], cands: number[]) => {
    let delta = 0;
    let bestAbs = threshold;
    let guide: number | null = null;
    for (const e of edges) {
      for (const c of cands) {
        const d = c - e;
        if (Math.abs(d) < bestAbs) {
          bestAbs = Math.abs(d);
          delta = d;
          guide = c;
        }
      }
    }
    return { delta, guide };
  };
  const rx = best(edgesX, candX);
  const rz = best(edgesZ, candZ);
  return {
    dx: rx.delta,
    dz: rz.delta,
    guidesX: rx.guide !== null ? [rx.guide] : [],
    guidesZ: rz.guide !== null ? [rz.guide] : [],
  };
}
