/**
 * Wall segments. Rectangular rooms derive four segments with STABLE ids so
 * `mountWallId` survives a room resize. The data model always has four walls
 * (prototype defect #11) — visibility is the renderer's concern.
 */
import type { Dims, RoomConfig, Vec2, Vec3, WallSegment } from '@shared/types';

export const DEFAULT_WALL_THICKNESS = 0.1;

export function wallsForRect(width: number, depth: number, height: number): WallSegment[] {
  const hw = width / 2;
  const hd = depth / 2;
  return [
    {
      id: 'wall-n',
      from: { x: -hw, z: -hd },
      to: { x: hw, z: -hd },
      height,
      thickness: DEFAULT_WALL_THICKNESS,
    },
    {
      id: 'wall-e',
      from: { x: hw, z: -hd },
      to: { x: hw, z: hd },
      height,
      thickness: DEFAULT_WALL_THICKNESS,
    },
    {
      id: 'wall-s',
      from: { x: hw, z: hd },
      to: { x: -hw, z: hd },
      height,
      thickness: DEFAULT_WALL_THICKNESS,
    },
    {
      id: 'wall-w',
      from: { x: -hw, z: hd },
      to: { x: -hw, z: -hd },
      height,
      thickness: DEFAULT_WALL_THICKNESS,
    },
  ];
}

/**
 * Placeholder identity for freshly-built room geometry. Callers that preserve
 * a room's identity (resize/reshape) override id/name/origin via a spread.
 */
export const ROOM_IDENTITY_DEFAULT = { id: '', name: 'Room', origin: { x: 0, z: 0 } } as const;

export function makeRectRoom(
  width: number,
  depth: number,
  height: number,
  units: RoomConfig['units'] = 'm',
): RoomConfig {
  return {
    ...ROOM_IDENTITY_DEFAULT,
    origin: { x: 0, z: 0 },
    width,
    depth,
    height,
    walls: wallsForRect(width, depth, height),
    units,
  };
}

export function wallLength(wall: WallSegment): number {
  return Math.hypot(wall.to.x - wall.from.x, wall.to.z - wall.from.z);
}

/**
 * Unit normal of the wall pointing toward the room interior. Polygon-derived
 * walls carry an explicit `inward` (winding-based); for legacy rectangle
 * walls the interior is assumed to contain the origin.
 */
export function inwardNormal(wall: WallSegment): Vec2 {
  if (wall.inward) return wall.inward;
  const dx = wall.to.x - wall.from.x;
  const dz = wall.to.z - wall.from.z;
  const len = Math.hypot(dx, dz) || 1;
  // Perpendicular candidates: (-dz, dx) and (dz, -dx).
  let nx = -dz / len;
  let nz = dx / len;
  const mid = { x: (wall.from.x + wall.to.x) / 2, z: (wall.from.z + wall.to.z) / 2 };
  // Flip if pointing away from the origin (room centre).
  if (nx * -mid.x + nz * -mid.z < 0) {
    nx = -nx;
    nz = -nz;
  }
  return { x: nx, z: nz };
}

export function closestPointOnWall(wall: WallSegment, p: Vec2): { point: Vec2; t: number } {
  const ax = wall.from.x;
  const az = wall.from.z;
  const dx = wall.to.x - ax;
  const dz = wall.to.z - az;
  const lenSq = dx * dx + dz * dz || 1;
  let t = ((p.x - ax) * dx + (p.z - az) * dz) / lenSq;
  t = Math.min(1, Math.max(0, t));
  return { point: { x: ax + t * dx, z: az + t * dz }, t };
}

export function distanceToWall(wall: WallSegment, p: Vec2): number {
  const { point } = closestPointOnWall(wall, p);
  return Math.hypot(p.x - point.x, p.z - point.z);
}

export function nearestWall(walls: WallSegment[], p: Vec2): WallSegment | undefined {
  let best: WallSegment | undefined;
  let bestDist = Infinity;
  for (const w of walls) {
    const d = distanceToWall(w, p);
    if (d < bestDist) {
      bestDist = d;
      best = w;
    }
  }
  return best;
}

/** Collapse negative zero to +0 so serialise → reload stays byte-identical. */
function nz(v: number): number {
  return v === 0 ? 0 : v;
}

/** Yaw so the item's front (local +Z) faces along the wall's inward normal. */
export function wallYaw(wall: WallSegment): number {
  const n = inwardNormal(wall);
  return nz(Math.atan2(n.x, n.z));
}

export interface WallPlacement {
  position: Vec3;
  yaw: number;
}

/**
 * Flush placement of a wall-mounted item near `pointer` on `wall`:
 * slides along the segment (clamped so the item stays within the wall's run),
 * back flush to the wall line, bottom at `mountHeight` above the floor.
 */
export function snapToWallPlacement(
  dims: Dims,
  mountHeight: number,
  wall: WallSegment,
  pointer: Vec2,
): WallPlacement {
  const len = wallLength(wall);
  const halfSpan = Math.min(dims.w / 2, len / 2);
  const { t } = closestPointOnWall(wall, pointer);
  const tMin = halfSpan / len;
  const tMax = 1 - halfSpan / len;
  const tc = len > dims.w ? Math.min(tMax, Math.max(tMin, t)) : 0.5;
  const px = wall.from.x + tc * (wall.to.x - wall.from.x);
  const pz = wall.from.z + tc * (wall.to.z - wall.from.z);
  const n = inwardNormal(wall);
  return {
    position: {
      x: nz(px + n.x * (dims.d / 2)),
      y: nz(mountHeight + dims.h / 2),
      z: nz(pz + n.z * (dims.d / 2)),
    },
    yaw: wallYaw(wall),
  };
}
