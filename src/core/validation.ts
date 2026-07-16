/**
 * Input sanitisation and clamping. UI-facing setters must run through these so
 * no user input can ever NaN the scene.
 */
import type { Dims, FurniturePreset } from '@shared/types';
import { LIMITS } from '@shared/schemas';

/** Replace NaN/±Infinity with a fallback. */
export function sanitizeNumber(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Clamp dims to the preset's min/max (falling back to global sanity limits). */
export function clampDims(dims: Dims, preset?: Pick<FurniturePreset, 'minDims' | 'maxDims'>): Dims {
  const lo = preset?.minDims;
  const hi = preset?.maxDims;
  const one = (v: number, axis: keyof Dims, fallback: number) =>
    clamp(sanitizeNumber(v, fallback), lo?.[axis] ?? LIMITS.minDim, hi?.[axis] ?? LIMITS.maxDim);
  return {
    w: one(dims.w, 'w', LIMITS.minDim),
    d: one(dims.d, 'd', LIMITS.minDim),
    h: one(dims.h, 'h', LIMITS.minDim),
  };
}

export function clampRoomDimension(v: number, fallback: number): number {
  return clamp(sanitizeNumber(v, fallback), LIMITS.minRoom, LIMITS.maxRoom);
}

export function clampPosition(v: number, fallback = 0): number {
  return clamp(sanitizeNumber(v, fallback), -LIMITS.maxPosition, LIMITS.maxPosition);
}
