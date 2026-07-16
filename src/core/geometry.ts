/**
 * Oriented / axis-aligned bounding-box math for placed items.
 * Local box axes: x = width, y = height, z = depth, centred on the origin.
 */
import type { Dims, PlacedItem, Vec3 } from '@shared/types';
import { mat3Column, rotationMatrixYXZ, type Mat3 } from './math';

export interface AABB {
  min: Vec3;
  max: Vec3;
}

export interface OBB {
  center: Vec3;
  /** World-space directions of the local x/y/z axes (unit vectors). */
  axes: [Vec3, Vec3, Vec3];
  /** Half extents along the local axes: (w/2, h/2, d/2). */
  halfExtents: [number, number, number];
}

/** 2D oriented rectangle on the floor plane (yaw-only footprint). */
export interface Rect2D {
  cx: number;
  cz: number;
  halfW: number;
  halfD: number;
  /** Yaw radians. */
  angle: number;
}

export function obbOf(dims: Dims, rotationEuler: Vec3, position: Vec3): OBB {
  const m: Mat3 = rotationMatrixYXZ(rotationEuler);
  return {
    center: { ...position },
    axes: [mat3Column(m, 0), mat3Column(m, 1), mat3Column(m, 2)],
    halfExtents: [dims.w / 2, dims.h / 2, dims.d / 2],
  };
}

export function itemOBB(item: PlacedItem): OBB {
  return obbOf(item.dims, item.rotationEuler, item.position);
}

/** World-space AABB of an oriented box: E_i = Σ_j |R_ij| · e_j. */
export function worldAABB(dims: Dims, rotationEuler: Vec3, position: Vec3): AABB {
  const m = rotationMatrixYXZ(rotationEuler);
  const e = [dims.w / 2, dims.h / 2, dims.d / 2];
  const ext = [0, 1, 2].map(
    (r) =>
      Math.abs(m[r * 3]!) * e[0]! +
      Math.abs(m[r * 3 + 1]!) * e[1]! +
      Math.abs(m[r * 3 + 2]!) * e[2]!,
  );
  return {
    min: { x: position.x - ext[0]!, y: position.y - ext[1]!, z: position.z - ext[2]! },
    max: { x: position.x + ext[0]!, y: position.y + ext[1]!, z: position.z + ext[2]! },
  };
}

export function itemAABB(item: PlacedItem): AABB {
  return worldAABB(item.dims, item.rotationEuler, item.position);
}

export function aabbIntersects(a: AABB, b: AABB, eps = 1e-9): boolean {
  return (
    a.min.x < b.max.x - eps &&
    a.max.x > b.min.x + eps &&
    a.min.y < b.max.y - eps &&
    a.max.y > b.min.y + eps &&
    a.min.z < b.max.z - eps &&
    a.max.z > b.min.z + eps
  );
}

function dotV(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

/** Radius of an OBB projected onto a (not necessarily unit) axis. */
function projectedRadius(obb: OBB, axis: Vec3): number {
  return (
    Math.abs(dotV(obb.axes[0], axis)) * obb.halfExtents[0] +
    Math.abs(dotV(obb.axes[1], axis)) * obb.halfExtents[1] +
    Math.abs(dotV(obb.axes[2], axis)) * obb.halfExtents[2]
  );
}

/**
 * OBB–OBB intersection via the separating axis theorem (15 candidate axes).
 * `eps` shrinks boxes slightly so exactly-touching faces don't count as overlap.
 */
export function obbIntersects(a: OBB, b: OBB, eps = 1e-6): boolean {
  const t: Vec3 = {
    x: b.center.x - a.center.x,
    y: b.center.y - a.center.y,
    z: b.center.z - a.center.z,
  };
  const axes: Vec3[] = [...a.axes, ...b.axes];
  for (const aa of a.axes) {
    for (const bb of b.axes) {
      const c = cross(aa, bb);
      // Skip near-parallel axis pairs (degenerate cross product).
      if (Math.abs(c.x) > 1e-9 || Math.abs(c.y) > 1e-9 || Math.abs(c.z) > 1e-9) axes.push(c);
    }
  }
  for (const axis of axes) {
    const dist = Math.abs(dotV(t, axis));
    const ra = projectedRadius(a, axis);
    const rb = projectedRadius(b, axis);
    const axisLen = Math.hypot(axis.x, axis.y, axis.z);
    if (dist >= ra + rb - eps * axisLen) return false;
  }
  return true;
}

/** Yaw-only floor footprint of an item (pitch/roll footprints use the AABB instead). */
export function itemFootprint(item: PlacedItem): Rect2D {
  const { x: pitch, z: roll } = item.rotationEuler;
  if (Math.abs(pitch) > 1e-6 || Math.abs(roll) > 1e-6) {
    const box = itemAABB(item);
    return {
      cx: item.position.x,
      cz: item.position.z,
      halfW: (box.max.x - box.min.x) / 2,
      halfD: (box.max.z - box.min.z) / 2,
      angle: 0,
    };
  }
  return {
    cx: item.position.x,
    cz: item.position.z,
    halfW: item.dims.w / 2,
    halfD: item.dims.d / 2,
    angle: item.rotationEuler.y,
  };
}

export function rectCorners(r: Rect2D): { x: number; z: number }[] {
  const c = Math.cos(r.angle);
  const s = Math.sin(r.angle);
  const pts = [
    [r.halfW, r.halfD],
    [r.halfW, -r.halfD],
    [-r.halfW, -r.halfD],
    [-r.halfW, r.halfD],
  ];
  // Yaw rotates x toward -z in a right-handed Y-up frame: x' = x·cos + z·sin, z' = -x·sin + z·cos
  return pts.map(([lx, lz]) => ({ x: r.cx + lx! * c + lz! * s, z: r.cz - lx! * s + lz! * c }));
}

/** 2D SAT for oriented rectangles on the floor plane. */
export function rectIntersects(a: Rect2D, b: Rect2D, eps = 1e-6): boolean {
  const cornersA = rectCorners(a);
  const cornersB = rectCorners(b);
  const axesOf = (r: Rect2D) => [
    { x: Math.cos(r.angle), z: -Math.sin(r.angle) },
    { x: Math.sin(r.angle), z: Math.cos(r.angle) },
  ];
  for (const axis of [...axesOf(a), ...axesOf(b)]) {
    let minA = Infinity,
      maxA = -Infinity,
      minB = Infinity,
      maxB = -Infinity;
    for (const p of cornersA) {
      const v = p.x * axis.x + p.z * axis.z;
      minA = Math.min(minA, v);
      maxA = Math.max(maxA, v);
    }
    for (const p of cornersB) {
      const v = p.x * axis.x + p.z * axis.z;
      minB = Math.min(minB, v);
      maxB = Math.max(maxB, v);
    }
    if (maxA <= minB + eps || maxB <= minA + eps) return false;
  }
  return true;
}

/** Does rect `inner` lie fully inside the axis-aligned room rectangle? */
export function rectInsideRoom(
  inner: Rect2D,
  roomWidth: number,
  roomDepth: number,
  eps = 1e-6,
): boolean {
  const hw = roomWidth / 2;
  const hd = roomDepth / 2;
  return rectCorners(inner).every(
    (p) => p.x >= -hw - eps && p.x <= hw + eps && p.z >= -hd - eps && p.z <= hd + eps,
  );
}
