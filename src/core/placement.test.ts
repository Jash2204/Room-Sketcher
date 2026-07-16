import { describe, expect, it } from 'vitest';
import { restingY, topSurfaceY, clampToRoom } from './placement';
import { makeItem } from './fixtures';
import { makeRectRoom } from './walls';

const deg = (d: number) => (d * Math.PI) / 180;

describe('restingY (snap-to-floor under rotation — prototype defect #3)', () => {
  it('equals h/2 when unrotated', () => {
    expect(restingY({ w: 1, d: 1, h: 0.8 }, { x: 0, y: 0, z: 0 })).toBeCloseTo(0.4, 12);
  });

  it('is unchanged by pure yaw', () => {
    expect(restingY({ w: 2, d: 1, h: 0.8 }, { x: 0, y: deg(37), z: 0 })).toBeCloseTo(0.4, 12);
  });

  it('rolls onto its side: resting height becomes w/2', () => {
    expect(restingY({ w: 1, d: 2, h: 0.5 }, { x: 0, y: 0, z: deg(90) })).toBeCloseTo(0.5, 10);
  });

  it('45° roll rests on the rotated corner', () => {
    const expected = ((0.5 + 0.25) * Math.SQRT2) / 2; // (w/2 + h/2)·cos45
    expect(restingY({ w: 1, d: 1, h: 0.5 }, { x: 0, y: 0, z: deg(45) })).toBeCloseTo(expected, 10);
  });

  it('stacks on a support top surface', () => {
    expect(restingY({ w: 0.4, d: 0.4, h: 0.5 }, { x: 0, y: 0, z: 0 }, 0.75)).toBeCloseTo(1.0, 12);
  });
});

describe('topSurfaceY', () => {
  it('reports the world AABB top', () => {
    const desk = makeItem({
      dims: { w: 1.4, d: 0.7, h: 0.75 },
      position: { x: 0, y: 0.375, z: 0 },
    });
    expect(topSurfaceY(desk)).toBeCloseTo(0.75, 12);
  });
});

describe('clampToRoom', () => {
  const room = makeRectRoom(4, 4, 2.8);

  it('leaves items inside the room untouched', () => {
    const item = makeItem({ position: { x: 1, y: 0.5, z: -1 } });
    expect(clampToRoom(item, room)).toEqual({ x: 1, y: 0.5, z: -1 });
  });

  it('pushes an overflowing item back inside', () => {
    const item = makeItem({ position: { x: 1.9, y: 0.5, z: 0 } }); // 1-wide box, wall at 2
    const clamped = clampToRoom(item, room);
    expect(clamped.x).toBeCloseTo(1.5, 10);
  });

  it('accounts for yaw when clamping', () => {
    const item = makeItem({
      dims: { w: 2, d: 0.5, h: 1 },
      position: { x: 1.5, y: 0.5, z: 0 },
      rotationEuler: { x: 0, y: deg(45), z: 0 },
    });
    const clamped = clampToRoom(item, room);
    const reach = (Math.SQRT2 / 2) * (1 + 0.25);
    expect(clamped.x + reach).toBeLessThanOrEqual(2 + 1e-9);
  });

  it('centres an item wider than the room', () => {
    const item = makeItem({ dims: { w: 6, d: 1, h: 1 }, position: { x: 2, y: 0.5, z: 0 } });
    expect(clampToRoom(item, room).x).toBeCloseTo(0, 10);
  });
});
