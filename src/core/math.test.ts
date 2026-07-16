import { describe, expect, it } from 'vitest';
import {
  degToRad,
  radToDeg,
  normalizeDeg,
  rotationMatrixYXZ,
  mat3ApplyToVec3,
  vecApproxEq,
} from './math';

describe('degree/radian round trips', () => {
  it('is lossless within float tolerance for representative angles', () => {
    for (const deg of [0, 1, -1, 15, 45, 90, -90, 179.999, 180, -179.5, 359, 0.001]) {
      expect(radToDeg(degToRad(deg))).toBeCloseTo(deg, 10);
    }
  });

  it('normalizes degrees into (-180, 180]', () => {
    expect(normalizeDeg(190)).toBe(-170);
    expect(normalizeDeg(-190)).toBe(170);
    expect(normalizeDeg(360)).toBe(0);
    expect(normalizeDeg(180)).toBe(180);
    expect(normalizeDeg(-180)).toBe(180);
    expect(normalizeDeg(540)).toBe(180);
  });
});

describe('rotationMatrixYXZ (canonical YXZ convention)', () => {
  const apply = (
    euler: { x: number; y: number; z: number },
    v: { x: number; y: number; z: number },
  ) => mat3ApplyToVec3(rotationMatrixYXZ(euler), v);

  it('identity for zero rotation', () => {
    expect(
      vecApproxEq(apply({ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 3 }), { x: 1, y: 2, z: 3 }),
    ).toBe(true);
  });

  it('yaw +90° maps +X → −Z and +Z → +X', () => {
    const e = { x: 0, y: Math.PI / 2, z: 0 };
    expect(vecApproxEq(apply(e, { x: 1, y: 0, z: 0 }), { x: 0, y: 0, z: -1 })).toBe(true);
    expect(vecApproxEq(apply(e, { x: 0, y: 0, z: 1 }), { x: 1, y: 0, z: 0 })).toBe(true);
  });

  it('pitch +90° maps +Z → −Y and +Y → +Z', () => {
    const e = { x: Math.PI / 2, y: 0, z: 0 };
    expect(vecApproxEq(apply(e, { x: 0, y: 0, z: 1 }), { x: 0, y: -1, z: 0 })).toBe(true);
    expect(vecApproxEq(apply(e, { x: 0, y: 1, z: 0 }), { x: 0, y: 0, z: 1 })).toBe(true);
  });

  it('roll +90° maps +X → +Y', () => {
    const e = { x: 0, y: 0, z: Math.PI / 2 };
    expect(vecApproxEq(apply(e, { x: 1, y: 0, z: 0 }), { x: 0, y: 1, z: 0 })).toBe(true);
  });

  it('applies intrinsic order yaw → pitch (R = Ry·Rx·Rz)', () => {
    // yaw 90 then pitch 90: local +Z ends up at world −Y (pitch acts first on the vector).
    const e = { x: Math.PI / 2, y: Math.PI / 2, z: 0 };
    expect(vecApproxEq(apply(e, { x: 0, y: 0, z: 1 }), { x: 0, y: -1, z: 0 })).toBe(true);
    // and local +Y: pitch sends +Y→+Z, then yaw sends +Z→+X.
    expect(vecApproxEq(apply(e, { x: 0, y: 1, z: 0 }), { x: 1, y: 0, z: 0 })).toBe(true);
  });

  it('preserves vector length (pure rotation)', () => {
    const e = { x: 0.3, y: 1.1, z: -0.7 };
    const v = apply(e, { x: 1, y: 2, z: 3 });
    expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(Math.hypot(1, 2, 3), 12);
  });
});
