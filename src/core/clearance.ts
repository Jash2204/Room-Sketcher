/**
 * Clearance-zone validation. Presets declare required clear space (metres)
 * in front / behind / beside an item; zones are computed as yaw-oriented
 * rectangles on the floor plane and checked against other items' footprints
 * and the room boundary. Violations are warnings, never hard blocks.
 *
 * Zone orientation: the item's FRONT is its local +Z face.
 * Pitch/roll are ignored for zones (documented approximation).
 */
import type { PlacedItem, RoomConfig } from '@shared/types';
import type { PresetResolver } from './stacking';
import {
  rectIntersects,
  rectInsideRoom,
  rectCorners,
  itemFootprint,
  type Rect2D,
} from './geometry';
import { polygonContainsQuad } from './roomPlan';

export type ZoneKind = 'front' | 'back' | 'left' | 'right';

export interface ClearanceZone {
  itemId: string;
  kind: ZoneKind;
  rect: Rect2D;
}

export interface ClearanceViolation {
  zone: ClearanceZone;
  /** instanceId of the blocking item, or 'wall' when the zone leaves the room. */
  against: string;
}

/** Rotate a local (x,z) offset by yaw and translate to the item position. */
function localToWorld(item: PlacedItem, lx: number, lz: number): { x: number; z: number } {
  const c = Math.cos(item.rotationEuler.y);
  const s = Math.sin(item.rotationEuler.y);
  return { x: item.position.x + lx * c + lz * s, z: item.position.z - lx * s + lz * c };
}

export function clearanceZonesFor(
  item: PlacedItem,
  resolvePreset: PresetResolver,
): ClearanceZone[] {
  const preset = resolvePreset(item.presetId);
  const cl = preset?.clearances;
  if (!cl) return [];
  const halfW = item.dims.w / 2;
  const halfD = item.dims.d / 2;
  const yaw = item.rotationEuler.y;
  const zones: ClearanceZone[] = [];
  const push = (kind: ZoneKind, lx: number, lz: number, hw: number, hd: number) => {
    const c = localToWorld(item, lx, lz);
    zones.push({
      itemId: item.instanceId,
      kind,
      rect: { cx: c.x, cz: c.z, halfW: hw, halfD: hd, angle: yaw },
    });
  };
  if (cl.front && cl.front > 0) push('front', 0, halfD + cl.front / 2, halfW, cl.front / 2);
  if (cl.back && cl.back > 0) push('back', 0, -(halfD + cl.back / 2), halfW, cl.back / 2);
  if (cl.sides && cl.sides > 0) {
    push('left', -(halfW + cl.sides / 2), 0, cl.sides / 2, halfD);
    push('right', halfW + cl.sides / 2, 0, cl.sides / 2, halfD);
  }
  return zones;
}

/**
 * Violations for every item with clearances. A zone is violated when another
 * item's footprint overlaps it, or when it extends beyond the room walls.
 * Items stacked on the zone's owner are exempt (a lamp on the desk does not
 * block access to the desk).
 */
export function clearanceViolations(
  items: readonly PlacedItem[],
  room: RoomConfig,
  resolvePreset: PresetResolver,
): ClearanceViolation[] {
  const violations: ClearanceViolation[] = [];
  for (const item of items) {
    for (const zone of clearanceZonesFor(item, resolvePreset)) {
      const zoneInside = room.floorPlan
        ? polygonContainsQuad(room.floorPlan, rectCorners(zone.rect), 1e-3)
        : rectInsideRoom(zone.rect, room.width, room.depth, 1e-3);
      if (!zoneInside) {
        violations.push({ zone, against: 'wall' });
      }
      for (const other of items) {
        if (other.instanceId === item.instanceId) continue;
        if (other.supportId === item.instanceId) continue;
        const resolved = resolvePreset(other.presetId);
        if (resolved?.mount === 'wall' || other.mountWallId) continue; // wall items don't block walkways
        if (rectIntersects(zone.rect, itemFootprint(other))) {
          violations.push({ zone, against: other.instanceId });
        }
      }
    }
  }
  return violations;
}
