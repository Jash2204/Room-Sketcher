/**
 * Collision / overlap detection. 3D OBB SAT so stacked or wall-mounted items
 * at different heights don't falsely collide. Toggleable at the UI level —
 * some overlaps (a rug under a table) are legitimate.
 */
import type { PlacedItem, RoomConfig } from '@shared/types';
import { itemFootprint, itemOBB, obbIntersects, rectInsideRoom } from './geometry';

/** Items that physically intersect `item` (ignoring itself, its stack, and listed ids). */
export function collidingItems(
  item: PlacedItem,
  others: readonly PlacedItem[],
  ignoreIds: ReadonlySet<string> = new Set(),
): PlacedItem[] {
  const box = itemOBB(item);
  const result: PlacedItem[] = [];
  for (const other of others) {
    if (other.instanceId === item.instanceId) continue;
    if (ignoreIds.has(other.instanceId)) continue;
    // An item never "collides" with its own support or its dependants.
    if (other.instanceId === item.supportId || other.supportId === item.instanceId) continue;
    if (obbIntersects(box, itemOBB(other))) result.push(other);
  }
  return result;
}

/** True when the item's footprint pokes outside the rectangular room. */
export function outsideRoom(item: PlacedItem, room: RoomConfig): boolean {
  return !rectInsideRoom(itemFootprint(item), room.width, room.depth, 1e-4);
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
): PlacementValidity {
  const collisions = opts.checkCollisions
    ? collidingItems(item, others).map((i) => i.instanceId)
    : [];
  const outside = opts.checkRoom ? outsideRoom(item, room) : false;
  return { valid: collisions.length === 0 && !outside, collisions, outsideRoom: outside };
}
