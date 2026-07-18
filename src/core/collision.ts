/**
 * Collision / overlap detection. 3D OBB SAT so stacked or wall-mounted items
 * at different heights don't falsely collide. Toggleable at the UI level —
 * and presets can opt out entirely (`collides: false`) for legitimately
 * overlappable items like rugs.
 */
import type { PlacedItem, RoomConfig } from '@shared/types';
import { itemFootprint, itemOBB, obbIntersects, rectCorners, rectInsideRoom } from './geometry';
import { polygonContainsQuad } from './roomPlan';
import type { PresetResolver } from './stacking';

function participates(item: PlacedItem, resolvePreset?: PresetResolver): boolean {
  if (!resolvePreset) return true;
  return resolvePreset(item.presetId)?.collides !== false;
}

/** Items that physically intersect `item` (ignoring itself, its stack, and listed ids). */
export function collidingItems(
  item: PlacedItem,
  others: readonly PlacedItem[],
  ignoreIds: ReadonlySet<string> = new Set(),
  resolvePreset?: PresetResolver,
): PlacedItem[] {
  if (!participates(item, resolvePreset)) return [];
  const box = itemOBB(item);
  const result: PlacedItem[] = [];
  for (const other of others) {
    if (other.instanceId === item.instanceId) continue;
    if (ignoreIds.has(other.instanceId)) continue;
    // An item never "collides" with its own support or its dependants.
    if (other.instanceId === item.supportId || other.supportId === item.instanceId) continue;
    if (!participates(other, resolvePreset)) continue;
    if (obbIntersects(box, itemOBB(other))) result.push(other);
  }
  return result;
}

/** True when the item's footprint pokes outside the room (polygon-aware). */
export function outsideRoom(item: PlacedItem, room: RoomConfig): boolean {
  const footprint = itemFootprint(item);
  if (room.floorPlan) {
    return !polygonContainsQuad(room.floorPlan, rectCorners(footprint), 1e-4);
  }
  return !rectInsideRoom(footprint, room.width, room.depth, 1e-4);
}

export interface PlacementValidity {
  valid: boolean;
  collisions: string[];
  outsideRoom: boolean;
}

export function validatePlacement(
  item: PlacedItem,
  others: readonly PlacedItem[],
  room: RoomConfig,
  opts: { checkCollisions: boolean; checkRoom: boolean },
  resolvePreset?: PresetResolver,
): PlacementValidity {
  const collisions = opts.checkCollisions
    ? collidingItems(item, others, undefined, resolvePreset).map((i) => i.instanceId)
    : [];
  const outside = opts.checkRoom ? outsideRoom(item, room) : false;
  return { valid: collisions.length === 0 && !outside, collisions, outsideRoom: outside };
}
