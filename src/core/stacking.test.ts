import { beforeEach, describe, expect, it } from 'vitest';
import { dependantsOf, findSupportAt, wouldCreateCycle } from './stacking';
import { makeItem, makePreset, resetTestIds } from './fixtures';
import type { FurniturePreset } from '@shared/types';

beforeEach(resetTestIds);

const presets = new Map<string, FurniturePreset>([
  ['desk', makePreset({ id: 'desk', canSupport: true, defaultDims: { w: 1.4, d: 0.7, h: 0.75 } })],
  ['shelf', makePreset({ id: 'shelf', canSupport: true })],
  ['lamp', makePreset({ id: 'lamp' })],
]);
const resolve = (id: string) => presets.get(id);

describe('findSupportAt', () => {
  const desk = makeItem({
    presetId: 'desk',
    dims: { w: 1.4, d: 0.7, h: 0.75 },
    position: { x: 0, y: 0.375, z: 0 },
  });
  const lamp = makeItem({
    presetId: 'lamp',
    dims: { w: 0.3, d: 0.3, h: 0.5 },
    position: { x: 3, y: 0.25, z: 3 },
  });

  it('finds a canSupport item under the point', () => {
    expect(
      findSupportAt({ x: 0.2, z: 0.1 }, lamp.instanceId, [desk, lamp], resolve)?.instanceId,
    ).toBe(desk.instanceId);
  });

  it('returns nothing off the footprint or over non-support items', () => {
    expect(findSupportAt({ x: 2, z: 2 }, null, [desk, lamp], resolve)).toBeUndefined();
    expect(findSupportAt({ x: 3, z: 3 }, null, [desk, lamp], resolve)).toBeUndefined();
  });

  it('respects yaw when testing the footprint', () => {
    const rotated = makeItem({
      presetId: 'desk',
      dims: { w: 2, d: 0.5, h: 0.75 },
      position: { x: 0, y: 0.375, z: 0 },
      rotationEuler: { x: 0, y: Math.PI / 2, z: 0 },
    });
    // After 90° yaw the long side lies along z.
    expect(findSupportAt({ x: 0, z: 0.9 }, null, [rotated], resolve)?.instanceId).toBe(
      rotated.instanceId,
    );
    expect(findSupportAt({ x: 0.9, z: 0 }, null, [rotated], resolve)).toBeUndefined();
  });

  it('picks the highest support when several overlap', () => {
    const low = makeItem({
      presetId: 'desk',
      dims: { w: 2, d: 2, h: 0.4 },
      position: { x: 0, y: 0.2, z: 0 },
    });
    const high = makeItem({
      presetId: 'shelf',
      dims: { w: 1, d: 1, h: 1.2 },
      position: { x: 0, y: 0.6, z: 0 },
    });
    expect(findSupportAt({ x: 0.1, z: 0 }, null, [low, high], resolve)?.instanceId).toBe(
      high.instanceId,
    );
  });

  it('never offers the moving item or its dependants (cycles impossible)', () => {
    const shelf = makeItem({
      presetId: 'shelf',
      dims: { w: 1, d: 1, h: 0.5 },
      position: { x: 0, y: 0.25, z: 0 },
    });
    const boxOnShelf = makeItem({
      presetId: 'desk',
      dims: { w: 0.5, d: 0.5, h: 0.3 },
      position: { x: 0, y: 0.65, z: 0 },
      supportId: shelf.instanceId,
    });
    const items = [shelf, boxOnShelf];
    expect(findSupportAt({ x: 0, z: 0 }, shelf.instanceId, items, resolve)).toBeUndefined();
  });
});

describe('cycle prevention', () => {
  it('detects direct and transitive cycles', () => {
    const a = makeItem({ presetId: 'shelf' });
    const b = makeItem({ presetId: 'shelf', supportId: a.instanceId });
    const c = makeItem({ presetId: 'shelf', supportId: b.instanceId });
    const items = [a, b, c];
    expect(wouldCreateCycle(a.instanceId, a.instanceId, items)).toBe(true);
    expect(wouldCreateCycle(a.instanceId, b.instanceId, items)).toBe(true);
    expect(wouldCreateCycle(a.instanceId, c.instanceId, items)).toBe(true);
    expect(wouldCreateCycle(c.instanceId, a.instanceId, items)).toBe(false);
  });

  it('lists transitive dependants', () => {
    const a = makeItem();
    const b = makeItem({ supportId: a.instanceId });
    const c = makeItem({ supportId: b.instanceId });
    const ids = dependantsOf(a.instanceId, [a, b, c]).map((i) => i.instanceId);
    expect(ids).toEqual([b.instanceId, c.instanceId]);
  });
});
