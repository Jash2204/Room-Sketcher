/**
 * Align & distribute for multi-selections. Each helper returns position
 * updates that the caller wraps into ONE undoable command.
 * Alignment references are footprint-AABB edges/centres on the floor plane.
 */
import type { PlacedItem, RoomConfig } from '@shared/types';
import { itemAABB } from './geometry';

export type AlignAxis = 'x' | 'z';
export type AlignMode = 'min' | 'center' | 'max';

export interface PositionUpdate {
  id: string;
  after: { position: { x: number; y: number; z: number } };
}

function edge(item: PlacedItem, axis: AlignAxis, mode: AlignMode): number {
  const box = itemAABB(item);
  const min = axis === 'x' ? box.min.x : box.min.z;
  const max = axis === 'x' ? box.max.x : box.max.z;
  if (mode === 'min') return min;
  if (mode === 'max') return max;
  return (min + max) / 2;
}

export function alignItems(
  items: readonly PlacedItem[],
  axis: AlignAxis,
  mode: AlignMode,
): PositionUpdate[] {
  if (items.length < 2) return [];
  const target =
    mode === 'min'
      ? Math.min(...items.map((i) => edge(i, axis, 'min')))
      : mode === 'max'
        ? Math.max(...items.map((i) => edge(i, axis, 'max')))
        : items.reduce((sum, i) => sum + edge(i, axis, 'center'), 0) / items.length;
  return items.map((item) => {
    const delta = target - edge(item, axis, mode);
    const position = { ...item.position };
    if (axis === 'x') position.x += delta;
    else position.z += delta;
    return { id: item.instanceId, after: { position } };
  });
}

/** Space item centres evenly between the two outermost items along an axis. */
export function distributeItems(items: readonly PlacedItem[], axis: AlignAxis): PositionUpdate[] {
  if (items.length < 3) return [];
  const sorted = [...items].sort((a, b) => edge(a, axis, 'center') - edge(b, axis, 'center'));
  const first = edge(sorted[0]!, axis, 'center');
  const last = edge(sorted[sorted.length - 1]!, axis, 'center');
  const step = (last - first) / (sorted.length - 1);
  return sorted.map((item, index) => {
    const target = first + step * index;
    const delta = target - edge(item, axis, 'center');
    const position = { ...item.position };
    if (axis === 'x') position.x += delta;
    else position.z += delta;
    return { id: item.instanceId, after: { position } };
  });
}

/** Push each item flush against the nearest room wall (rectangular rooms). */
export function alignToNearestWall(
  items: readonly PlacedItem[],
  room: RoomConfig,
): PositionUpdate[] {
  const hw = room.width / 2;
  const hd = room.depth / 2;
  return items.map((item) => {
    const box = itemAABB(item);
    const gaps = [
      { d: box.min.x - -hw, apply: (p: { x: number; z: number }) => (p.x -= box.min.x - -hw) },
      { d: hw - box.max.x, apply: (p: { x: number; z: number }) => (p.x += hw - box.max.x) },
      { d: box.min.z - -hd, apply: (p: { x: number; z: number }) => (p.z -= box.min.z - -hd) },
      { d: hd - box.max.z, apply: (p: { x: number; z: number }) => (p.z += hd - box.max.z) },
    ];
    const nearest = gaps.reduce((a, b) => (Math.abs(b.d) < Math.abs(a.d) ? b : a));
    const position = { ...item.position };
    nearest.apply(position);
    return { id: item.instanceId, after: { position } };
  });
}
