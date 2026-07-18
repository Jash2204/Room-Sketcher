import { beforeEach, describe, expect, it } from 'vitest';
import { collidingItems, outsideRoom, validatePlacement } from './collision';
import { clampDims, sanitizeNumber } from './validation';
import { makeItem, makePreset, resetTestIds } from './fixtures';
import { makeRectRoom } from './walls';

beforeEach(resetTestIds);

describe('collision detection', () => {
  it('reports overlapping items and ignores separated ones', () => {
    const a = makeItem();
    const near = makeItem({ position: { x: 0.9, y: 0.5, z: 0 } });
    const far = makeItem({ position: { x: 3, y: 0.5, z: 0 } });
    const hits = collidingItems(a, [a, near, far]);
    expect(hits.map((h) => h.instanceId)).toEqual([near.instanceId]);
  });

  it('stacked items never collide with their support or dependants', () => {
    const desk = makeItem({
      dims: { w: 1.4, d: 0.7, h: 0.75 },
      position: { x: 0, y: 0.375, z: 0 },
    });
    const lamp = makeItem({
      dims: { w: 0.3, d: 0.3, h: 0.5 },
      position: { x: 0, y: 1.0, z: 0 },
      supportId: desk.instanceId,
    });
    expect(collidingItems(lamp, [desk, lamp])).toEqual([]);
    expect(collidingItems(desk, [desk, lamp])).toEqual([]);
  });

  it('presets with collides:false (rugs) never collide in either direction', () => {
    const rugPreset = makePreset({ id: 'rug', collides: false, canSupport: true });
    const sofaPreset = makePreset({ id: 'sofa' });
    const resolve = (id: string) =>
      id === 'rug' ? rugPreset : id === 'sofa' ? sofaPreset : undefined;
    const rug = makeItem({
      presetId: 'rug',
      dims: { w: 2, d: 1.4, h: 0.02 },
      position: { x: 0, y: 0.01, z: 0 },
    });
    const sofa = makeItem({
      presetId: 'sofa',
      dims: { w: 2.2, d: 0.9, h: 0.85 },
      position: { x: 0, y: 0.425, z: 0.5 },
    });
    // Overlapping boxes — but the rug opts out of collision.
    expect(collidingItems(sofa, [rug, sofa], undefined, resolve)).toEqual([]);
    expect(collidingItems(rug, [rug, sofa], undefined, resolve)).toEqual([]);
    // Without a resolver the raw geometry still reports the overlap.
    expect(collidingItems(sofa, [rug, sofa]).length).toBe(1);
  });

  it('items at different heights do not collide (3D, not footprint)', () => {
    const sideboard = makeItem({
      dims: { w: 1.8, d: 0.4, h: 0.5 },
      position: { x: 0, y: 0.25, z: 0 },
    });
    const wallTv = makeItem({
      dims: { w: 1.2, d: 0.05, h: 0.7 },
      position: { x: 0, y: 1.4, z: 0 },
      snapToFloor: false,
    });
    expect(collidingItems(wallTv, [sideboard, wallTv])).toEqual([]);
  });
});

describe('room bounds', () => {
  const room = makeRectRoom(4, 4, 2.8);

  it('detects a footprint poking out, including via yaw', () => {
    expect(outsideRoom(makeItem({ position: { x: 1.4, y: 0.5, z: 0 } }), room)).toBe(false);
    expect(outsideRoom(makeItem({ position: { x: 1.6, y: 0.5, z: 0 } }), room)).toBe(true);
    const rotated = makeItem({
      dims: { w: 2, d: 0.5, h: 1 },
      position: { x: 1.2, y: 0.5, z: 0 },
      rotationEuler: { x: 0, y: Math.PI / 4, z: 0 },
    });
    expect(outsideRoom(rotated, room)).toBe(true);
  });

  it('validatePlacement combines both checks', () => {
    const item = makeItem({ position: { x: 1.9, y: 0.5, z: 0 } });
    const result = validatePlacement(item, [item], room, {
      checkCollisions: true,
      checkRoom: true,
    });
    expect(result.valid).toBe(false);
    expect(result.outsideRoom).toBe(true);
    const off = validatePlacement(item, [item], room, { checkCollisions: false, checkRoom: false });
    expect(off.valid).toBe(true);
  });
});

describe('validation clamps (nothing can NaN the scene)', () => {
  it('sanitizes NaN and infinities', () => {
    expect(sanitizeNumber(NaN, 1)).toBe(1);
    expect(sanitizeNumber(Infinity, 2)).toBe(2);
    expect(sanitizeNumber(-Infinity, 3)).toBe(3);
    expect(sanitizeNumber(0.5, 9)).toBe(0.5);
  });

  it('clamps dims to preset min/max', () => {
    const preset = makePreset({
      minDims: { w: 0.5, d: 0.5, h: 0.5 },
      maxDims: { w: 3, d: 3, h: 3 },
    });
    expect(clampDims({ w: 0.1, d: 5, h: NaN }, preset)).toEqual({ w: 0.5, d: 3, h: 0.5 });
  });

  it('applies global sanity bounds without a preset', () => {
    expect(clampDims({ w: 0, d: 1000, h: 1 })).toEqual({ w: 0.01, d: 50, h: 1 });
  });
});
