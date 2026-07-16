/**
 * Surface stacking: items resting on the top surface of `canSupport` items.
 * Cycle-proof by construction — a support candidate is never the moving item
 * or one of its dependants.
 */
import type { FurniturePreset, PlacedItem, Vec2 } from '@shared/types';
import { itemFootprint, rectCorners } from './geometry';
import { topSurfaceY } from './placement';

export type PresetResolver = (presetId: string) => FurniturePreset | undefined;

/** All items transitively resting on `id`. */
export function dependantsOf(id: string, items: readonly PlacedItem[]): PlacedItem[] {
  const result: PlacedItem[] = [];
  const queue = [id];
  const seen = new Set<string>([id]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const item of items) {
      if (item.supportId === current && !seen.has(item.instanceId)) {
        seen.add(item.instanceId);
        result.push(item);
        queue.push(item.instanceId);
      }
    }
  }
  return result;
}

export function wouldCreateCycle(
  childId: string,
  supportId: string,
  items: readonly PlacedItem[],
): boolean {
  if (childId === supportId) return true;
  return dependantsOf(childId, items).some((d) => d.instanceId === supportId);
}

function footprintContains(item: PlacedItem, p: Vec2): boolean {
  const fp = itemFootprint(item);
  const corners = rectCorners(fp);
  // Point-in-convex-quad via sign of cross products.
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const a = corners[i]!;
    const b = corners[(i + 1) % 4]!;
    const cross = (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
    if (Math.abs(cross) < 1e-12) continue;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * The best support under floor-plane point `p` for `movingId`: the highest
 * `canSupport` item whose footprint contains the point, excluding the moving
 * item and anything stacked on it (cycle prevention at the source).
 */
export function findSupportAt(
  p: Vec2,
  movingId: string | null,
  items: readonly PlacedItem[],
  resolvePreset: PresetResolver,
): PlacedItem | undefined {
  const excluded = new Set<string>();
  if (movingId) {
    excluded.add(movingId);
    for (const d of dependantsOf(movingId, items)) excluded.add(d.instanceId);
  }
  let best: PlacedItem | undefined;
  let bestTop = -Infinity;
  for (const item of items) {
    if (excluded.has(item.instanceId)) continue;
    const preset = resolvePreset(item.presetId);
    if (!preset?.canSupport) continue;
    if (!footprintContains(item, p)) continue;
    const top = topSurfaceY(item);
    if (top > bestTop) {
      bestTop = top;
      best = item;
    }
  }
  return best;
}
