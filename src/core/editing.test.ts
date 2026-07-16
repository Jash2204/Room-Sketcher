import { beforeEach, describe, expect, it } from 'vitest';
import { snapValue, snapAngleRad, edgeSnap } from './snapping';
import { alignItems, distributeItems, alignToNearestWall } from './align';
import { roomStats } from './stats';
import { billOfMaterials, bomToCsv } from './bom';
import { expandSelection, instantiatePreset, resolveRestingY } from './scene';
import { makeItem, makePreset, makeProject, resetTestIds, testId } from './fixtures';
import { makeRectRoom } from './walls';
import type { FurniturePreset } from '@shared/types';

beforeEach(resetTestIds);

describe('snapping', () => {
  it('snaps values to a grid and angles to a step', () => {
    expect(snapValue(1.07, 0.1)).toBeCloseTo(1.1, 12);
    expect(snapValue(1.07, 0)).toBe(1.07);
    expect(snapAngleRad(0.8, 15)).toBeCloseTo((45 * Math.PI) / 180, 12);
  });

  it('edge-snaps to another item and to walls within threshold', () => {
    const room = makeRectRoom(6, 6, 2.8);
    const anchor = makeItem({ position: { x: 0, y: 0.5, z: 0 } }); // edges at ±0.5
    const moving = makeItem({ position: { x: 1.58, y: 0.5, z: 2 } }); // left edge 1.08 vs anchor right 0.5? no; centre 1.58
    // moving left edge = 1.08; nearest candidate within 0.12: none (0.5 is 0.58 away). Use a closer case:
    const closer = makeItem({ position: { x: 1.08, y: 0.5, z: 2 } }); // left edge 0.58, anchor right edge 0.5 → dx -0.08
    const snap = edgeSnap(closer, [anchor, closer], room);
    expect(snap.dx).toBeCloseTo(-0.08, 10);
    const nearWall = makeItem({ position: { x: 2.45, y: 0.5, z: 0 } }); // right edge 2.95, wall at 3
    const wallSnap = edgeSnap(nearWall, [nearWall], room);
    expect(wallSnap.dx).toBeCloseTo(0.05, 10);
    expect(edgeSnap(moving, [anchor, moving], room).dx).toBe(0);
  });
});

describe('align & distribute', () => {
  it('aligns footprint edges and centres', () => {
    const a = makeItem({ position: { x: 0, y: 0.5, z: 0 } });
    const b = makeItem({ dims: { w: 2, d: 1, h: 1 }, position: { x: 3, y: 0.5, z: 1 } });
    const updates = alignItems([a, b], 'x', 'min');
    const min = Math.min(0 - 0.5, 3 - 1);
    for (const u of updates) {
      const item = u.id === a.instanceId ? a : b;
      const half = item.dims.w / 2;
      expect(u.after.position.x - half).toBeCloseTo(min, 10);
    }
    const centred = alignItems([a, b], 'z', 'center');
    expect(centred[0]!.after.position.z).toBeCloseTo(0.5, 10);
    expect(centred[1]!.after.position.z).toBeCloseTo(0.5, 10);
  });

  it('distributes centres evenly and needs at least 3 items', () => {
    const a = makeItem({ position: { x: 0, y: 0.5, z: 0 } });
    const b = makeItem({ position: { x: 1, y: 0.5, z: 0 } });
    const c = makeItem({ position: { x: 5, y: 0.5, z: 0 } });
    expect(distributeItems([a, b], 'x')).toEqual([]);
    const updates = distributeItems([c, a, b], 'x');
    const xs = updates.map((u) => u.after.position.x).sort((p, q) => p - q);
    expect(xs).toEqual([0, 2.5, 5]);
  });

  it('pushes items flush to their nearest wall', () => {
    const room = makeRectRoom(6, 6, 2.8);
    const item = makeItem({ position: { x: 2.2, y: 0.5, z: 0.3 } });
    const [update] = alignToNearestWall([item], room);
    expect(update!.after.position.x).toBeCloseTo(2.5, 10); // right edge at 3
    expect(update!.after.position.z).toBeCloseTo(0.3, 10);
  });
});

const statPresets = new Map<string, FurniturePreset>([
  ['floor-box', makePreset({ id: 'floor-box', canSupport: true })],
  ['tv-wall', makePreset({ id: 'tv-wall', mount: 'wall' })],
]);
const resolveStat = (id: string) => statPresets.get(id);

describe('room stats', () => {
  it('counts floor items only — stacked and wall items take no floor space', () => {
    const room = makeRectRoom(5, 4, 2.8);
    const table = makeItem({ presetId: 'floor-box', dims: { w: 2, d: 1, h: 0.75 } });
    const boxOnTable = makeItem({
      presetId: 'floor-box',
      dims: { w: 1, d: 1, h: 0.3 },
      supportId: table.instanceId,
    });
    const tv = makeItem({
      presetId: 'tv-wall',
      dims: { w: 1.2, d: 0.05, h: 0.7 },
      mountWallId: 'wall-n',
    });
    const stats = roomStats(room, [table, boxOnTable, tv], resolveStat);
    expect(stats.floorArea).toBe(20);
    expect(stats.occupiedArea).toBeCloseTo(2, 12);
    expect(stats.freePercent).toBeCloseTo(90, 10);
    expect(stats.itemCount).toBe(3);
  });
});

describe('bill of materials', () => {
  it('aggregates identical items and separates resized ones', () => {
    const chairPreset = makePreset({ id: 'chair', name: 'Dining Chair' });
    const resolve = (id: string) => (id === 'chair' ? chairPreset : undefined);
    const chairs = [1, 2, 3].map(() =>
      makeItem({ presetId: 'chair', dims: { w: 0.45, d: 0.45, h: 0.9 } }),
    );
    const bigChair = makeItem({ presetId: 'chair', dims: { w: 0.6, d: 0.45, h: 0.9 } });
    const rows = billOfMaterials([...chairs, bigChair], resolve);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.dims.w === 0.45)!.count).toBe(3);
  });

  it('escapes CSV correctly', () => {
    const resolve = () => undefined;
    const tricky = makeItem({ name: 'Shelf, "custom"' });
    const csv = bomToCsv(billOfMaterials([tricky], resolve), 'cm');
    expect(csv).toContain('"Shelf, ""custom"""');
    expect(csv.split('\r\n')).toHaveLength(2);
    expect(csv).toContain('100.0 cm');
  });
});

describe('scene helpers', () => {
  it('instantiatePreset rests floor items on the floor and wall items at mount height', () => {
    const sofa = instantiatePreset(
      makePreset({ defaultDims: { w: 2.2, d: 0.9, h: 0.85 } }),
      { x: 1, z: 0 },
      testId,
    );
    expect(sofa.position.y).toBeCloseTo(0.425, 12);
    expect(sofa.snapToFloor).toBe(true);
    const tv = instantiatePreset(
      makePreset({ mount: 'wall', defaultDims: { w: 1.2, d: 0.05, h: 0.7 } }),
      { x: 0, z: 0 },
      testId,
    );
    expect(tv.snapToFloor).toBe(false);
    expect(tv.mountHeight).toBe(1.0);
  });

  it('expandSelection pulls in group members and stacked dependants transitively', () => {
    const a = makeItem({ groupId: 'g1' });
    const b = makeItem({ groupId: 'g1' });
    const onB = makeItem({ supportId: b.instanceId });
    const onOnB = makeItem({ supportId: onB.instanceId });
    const unrelated = makeItem();
    const project = makeProject([a, b, onB, onOnB, unrelated]);
    const ids = expandSelection(project, [a.instanceId]).sort();
    expect(ids).toEqual([a.instanceId, b.instanceId, onB.instanceId, onOnB.instanceId].sort());
  });

  it('resolveRestingY follows the support chain', () => {
    const desk = makeItem({
      dims: { w: 1.4, d: 0.7, h: 0.75 },
      position: { x: 0, y: 0.375, z: 0 },
    });
    const lamp = makeItem({
      dims: { w: 0.3, d: 0.3, h: 0.5 },
      position: { x: 0, y: 0, z: 0 },
      supportId: desk.instanceId,
    });
    const project = makeProject([desk, lamp]);
    expect(resolveRestingY(project, lamp)).toBeCloseTo(1.0, 12);
  });
});
