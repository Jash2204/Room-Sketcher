/**
 * Live room statistics. Occupied area counts only items standing on the floor
 * (stacked and wall-mounted items don't consume floor space). Footprint area
 * of a yaw-rotated box is exactly w·d; pitched/rolled items are approximated
 * the same way (documented approximation).
 */
import type { PlacedItem, RoomConfig } from '@shared/types';
import { polygonArea } from './roomPlan';
import type { PresetResolver } from './stacking';

export interface RoomStats {
  /** m² */
  floorArea: number;
  /** m² of floor covered by furniture footprints (overlaps not double-counted per stack). */
  occupiedArea: number;
  /** 0–100 */
  freePercent: number;
  itemCount: number;
}

export function roomStats(
  room: RoomConfig,
  items: readonly PlacedItem[],
  resolvePreset: PresetResolver,
): RoomStats {
  const floorArea = room.floorPlan ? polygonArea(room.floorPlan) : room.width * room.depth;
  let occupied = 0;
  for (const item of items) {
    if (item.supportId) continue;
    const preset = resolvePreset(item.presetId);
    if (preset?.mount === 'wall' || item.mountWallId) continue;
    occupied += item.dims.w * item.dims.d;
  }
  const clamped = Math.min(occupied, floorArea);
  return {
    floorArea,
    occupiedArea: occupied,
    freePercent: floorArea > 0 ? Math.max(0, (1 - clamped / floorArea) * 100) : 0,
    itemCount: items.length,
  };
}
