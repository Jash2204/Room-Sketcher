/**
 * Pure vector / rotation math. No three.js — this module is the authority on
 * the rotation convention; the renderer must agree with it.
 *
 * ROTATION CONVENTION (contractual):
 * Intrinsic Euler, order yaw (Y) → pitch (X) → roll (Z) — i.e. three.js Euler
 * order 'YXZ'. Stored in radians. rotationEuler.y = yaw, .x = pitch, .z = roll.
 * The combined local→world rotation matrix is R = Ry(yaw) · Rx(pitch) · Rz(roll).
 */
import type { Vec3 } from '@shared/types';

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function degToRad(deg: number): number {
  return deg * DEG2RAD;
}

export function radToDeg(rad: number): number {
  return rad * RAD2DEG;
}

/** Normalize an angle in degrees to (-180, 180]. */
export function normalizeDeg(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function add(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale(a: Vec3, s: number): Vec3 {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function length(a: Vec3): number {
  return Math.hypot(a.x, a.y, a.z);
}

export function approxEq(a: number, b: number, eps = 1e-9): boolean {
  return Math.abs(a - b) <= eps;
}

export function vecApproxEq(a: Vec3, b: Vec3, eps = 1e-9): boolean {
  return approxEq(a.x, b.x, eps) && approxEq(a.y, b.y, eps) && approxEq(a.z, b.z, eps);
}

/** 3×3 matrix, row-major: m[row * 3 + col]. Maps local → world. */
export type Mat3 = readonly number[];

export const MAT3_IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function mat3Multiply(a: Mat3, b: Mat3): Mat3 {
  const out = new Array<number>(9);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      out[r * 3 + c] =
        a[r * 3 + 0]! * b[0 * 3 + c]! +
        a[r * 3 + 1]! * b[1 * 3 + c]! +
        a[r * 3 + 2]! * b[2 * 3 + c]!;
    }
  }
  return out;
}

export function mat3ApplyToVec3(m: Mat3, v: Vec3): Vec3 {
  return {
    x: m[0]! * v.x + m[1]! * v.y + m[2]! * v.z,
    y: m[3]! * v.x + m[4]! * v.y + m[5]! * v.z,
    z: m[6]! * v.x + m[7]! * v.y + m[8]! * v.z,
  };
}

function rotY(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, 0, s, 0, 1, 0, -s, 0, c];
}

function rotX(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, c, -s, 0, s, c];
}

function rotZ(a: number): Mat3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, -s, 0, s, c, 0, 0, 0, 1];
}

/**
 * Rotation matrix for the canonical intrinsic YXZ euler:
 * R = Ry(yaw) · Rx(pitch) · Rz(roll), with euler = {x: pitch, y: yaw, z: roll}.
 */
export function rotationMatrixYXZ(euler: Vec3): Mat3 {
  return mat3Multiply(mat3Multiply(rotY(euler.y), rotX(euler.x)), rotZ(euler.z));
}

/** Column i of the matrix = world direction of local axis i. */
export function mat3Column(m: Mat3, i: 0 | 1 | 2): Vec3 {
  return { x: m[i]!, y: m[3 + i]!, z: m[6 + i]! };
}
