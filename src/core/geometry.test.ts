import { describe, expect, it } from 'vitest';
import {
  worldAABB,
  obbOf,
  obbIntersects,
  rectIntersects,
  rectInsideRoom,
  itemFootprint,
} from './geometry';
import { makeItem } from './fixtures';

const deg = (d: number) => (d * Math.PI) / 180;

describe('worldAABB under rotation', () => {
  it('matches dims exactly when unrotated', () => {
    const box = worldAABB({ w: 2, d: 1, h: 0.5 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0.25, z: -1 });
    expect(box.min).toEqual({ x: 0, y: 0, z: -1.5 });
    expect(box.max).toEqual({ x: 2, y: 0.5, z: -0.5 });
  });

  it('yaw 90° swaps width and depth extents', () => {
    const box = worldAABB({ w: 2, d: 1, h: 0.5 }, { x: 0, y: deg(90), z: 0 }, { x: 0, y: 0, z: 0 });
    expect(box.max.x).toBeCloseTo(0.5, 10);
    expect(box.max.z).toBeCloseTo(1, 10);
    expect(box.max.y).toBeCloseTo(0.25, 10);
  });

  it('yaw 45° grows the footprint diagonally without touching height', () => {
    const box = worldAABB({ w: 2, d: 1, h: 0.5 }, { x: 0, y: deg(45), z: 0 }, { x: 0, y: 0, z: 0 });
    const expected = (Math.SQRT2 / 2) * (1 + 0.5); // |cos45|·w/2 + |sin45|·d/2
    expect(box.max.x).toBeCloseTo(expected, 10);
    expect(box.max.z).toBeCloseTo(expected, 10);
    expect(box.max.y).toBeCloseTo(0.25, 10);
  });

  it('roll 90° puts the width extent into Y', () => {
    const box = worldAABB({ w: 2, d: 1, h: 0.5 }, { x: 0, y: 0, z: deg(90) }, { x: 0, y: 0, z: 0 });
    expect(box.max.y).toBeCloseTo(1, 10);
    expect(box.max.x).toBeCloseTo(0.25, 10);
  });
});

describe('OBB SAT intersection', () => {
  it('detects overlap and separation for axis-aligned boxes', () => {
    const a = obbOf({ w: 1, d: 1, h: 1 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0.5, z: 0 });
    const b = obbOf({ w: 1, d: 1, h: 1 }, { x: 0, y: 0, z: 0 }, { x: 0.9, y: 0.5, z: 0 });
    const c = obbOf({ w: 1, d: 1, h: 1 }, { x: 0, y: 0, z: 0 }, { x: 2.1, y: 0.5, z: 0 });
    expect(obbIntersects(a, b)).toBe(true);
    expect(obbIntersects(a, c)).toBe(false);
  });

  it('exactly touching faces do not count as overlap', () => {
    const a = obbOf({ w: 1, d: 1, h: 1 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0.5, z: 0 });
    const b = obbOf({ w: 1, d: 1, h: 1 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0.5, z: 0 });
    expect(obbIntersects(a, b)).toBe(false);
  });

  it('rotated boxes: diagonal corner clips where AABBs would over-report', () => {
    // Two 1×1 boxes at distance 1.2 on x: AABB of a 45°-rotated box reaches √2/2 ≈ 0.707
    // so AABBs overlap, but the actual rotated box corner only reaches the other box at < ~1.207.
    const a = obbOf({ w: 1, d: 1, h: 1 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0.5, z: 0 });
    const rotated = obbOf(
      { w: 1, d: 1, h: 1 },
      { x: 0, y: deg(45), z: 0 },
      { x: 1.2, y: 0.5, z: 0 },
    );
    expect(obbIntersects(a, rotated)).toBe(true);
    const rotatedFar = obbOf(
      { w: 1, d: 1, h: 1 },
      { x: 0, y: deg(45), z: 0 },
      { x: 1.21, y: 0.5, z: 0 },
    );
    expect(obbIntersects(a, rotatedFar)).toBe(false);
  });

  it('boxes stacked at different heights do not collide', () => {
    const low = obbOf({ w: 1, d: 1, h: 0.5 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 0.25, z: 0 });
    const high = obbOf({ w: 1, d: 1, h: 0.5 }, { x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
    expect(obbIntersects(low, high)).toBe(false);
  });
});

describe('floor-plane rectangles', () => {
  it('rectIntersects respects yaw', () => {
    const a = { cx: 0, cz: 0, halfW: 0.5, halfD: 0.5, angle: 0 };
    const b45 = { cx: 1.2, cz: 0, halfW: 0.5, halfD: 0.5, angle: deg(45) };
    expect(rectIntersects(a, b45)).toBe(true);
    expect(rectIntersects(a, { ...b45, cx: 1.3 })).toBe(false);
  });

  it('rectInsideRoom detects a rotated corner poking out', () => {
    // 2×2 room; 1×1 rect at the wall: fits axis-aligned, pokes out at 45°.
    const atWall = { cx: 0.5, cz: 0, halfW: 0.5, halfD: 0.5, angle: 0 };
    expect(rectInsideRoom(atWall, 2, 2)).toBe(true);
    expect(rectInsideRoom({ ...atWall, angle: deg(45) }, 2, 2)).toBe(false);
  });

  it('itemFootprint falls back to the AABB for pitched/rolled items', () => {
    const rolled = makeItem({
      dims: { w: 2, d: 1, h: 0.5 },
      rotationEuler: { x: 0, y: 0, z: deg(90) },
    });
    const fp = itemFootprint(rolled);
    expect(fp.angle).toBe(0);
    expect(fp.halfW).toBeCloseTo(0.25, 10); // height became the x extent
    expect(fp.halfD).toBeCloseTo(0.5, 10);
  });
});
