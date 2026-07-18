/**
 * Placement math: rotated snap-to-floor / snap-to-support, keep-in-room.
 */
import type { Dims, PlacedItem, RoomConfig, Vec3 } from '@shared/types';
import { itemAABB, itemFootprint, rectCorners, worldAABB } from './geometry';
import { polygonContainsQuad } from './roomPlan';

/**
 * Centre-Y so the item's world-space AABB bottom rests on `supportTopY`.
 * Correct for any yaw/pitch/roll (prototype defect #3).
 */
export function restingY(dims: Dims, rotationEuler: Vec3, supportTopY = 0): number {
  const box = worldAABB(dims, rotationEuler, { x: 0, y: 0, z: 0 });
  return supportTopY - box.min.y;
}

/** Top surface height of an item in world space. */
export function topSurfaceY(item: PlacedItem): number {
  return itemAABB(item).max.y;
}

/**
 * Clamp a position so the item's yaw footprint stays inside the room.
 * Rectangles clamp per axis; polygon rooms clamp to the bounding rectangle
 * first, then — if the footprint still pokes into a cut-out — fall back to
 * `fallback` (typically the last valid position; callers treat "no change"
 * as blocked). If the item is larger than the room it is centred.
 */
export function clampToRoom(
  item: PlacedItem,
  room: RoomConfig,
  position?: Vec3,
  fallback?: Vec3,
): Vec3 {
  const pos = position ?? item.position;
  if (room.floorPlan) {
    const boxClamped = clampToBounds(item, room, pos);
    const probe = { ...item, position: boxClamped };
    const corners = rectCorners(itemFootprint(probe));
    if (polygonContainsQuad(room.floorPlan, corners, 1e-4)) return boxClamped;
    return fallback ? { ...fallback } : { ...pos };
  }
  return clampToBounds(item, room, pos);
}

function clampToBounds(item: PlacedItem, room: RoomConfig, pos: Vec3): Vec3 {
  const fp = itemFootprint({ ...item, position: { ...pos } });
  const corners = rectCorners(fp);
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const c of corners) {
    minX = Math.min(minX, c.x);
    maxX = Math.max(maxX, c.x);
    minZ = Math.min(minZ, c.z);
    maxZ = Math.max(maxZ, c.z);
  }
  const hw = room.width / 2;
  const hd = room.depth / 2;
  let dx = 0;
  let dz = 0;
  if (maxX - minX > room.width) dx = -(minX + maxX) / 2 + 0;
  else if (minX < -hw) dx = -hw - minX;
  else if (maxX > hw) dx = hw - maxX;
  if (maxZ - minZ > room.depth) dz = -(minZ + maxZ) / 2 + 0;
  else if (minZ < -hd) dz = -hd - minZ;
  else if (maxZ > hd) dz = hd - maxZ;
  return { x: pos.x + dx, y: pos.y, z: pos.z + dz };
}
