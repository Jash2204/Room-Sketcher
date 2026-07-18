/**
 * Canonical data model shared between client, core engine, and (later) server.
 *
 * Conventions — these are contractual, see /src/core/README.md:
 * - Y-up, right-handed. Origin = centre of the room floor. X = width, Z = depth, Y = height.
 * - All lengths stored in METRES. Display-unit conversion happens only at the UI boundary.
 * - Rotation stored as Euler RADIANS, applied in intrinsic 'YXZ' order:
 *   yaw = rotationEuler.y, pitch = rotationEuler.x, roll = rotationEuler.z.
 * - `PlacedItem.position` is the centre of the item's local bounding box.
 * - `dims` (W/D/H metres) are the canonical size; render scale is always derived from dims.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface Dims {
  w: number;
  d: number;
  h: number;
}

export type Category = 'seating' | 'bedroom' | 'dining' | 'living' | 'storage' | 'office' | 'decor';

export type MountType = 'floor' | 'wall' | 'freestanding';

export type DisplayUnit = 'm' | 'cm' | 'mm' | 'ft-in';

/** Required clear space around an item, metres. Zones extend from the item's footprint. */
export interface Clearances {
  front?: number;
  back?: number;
  sides?: number;
}

export interface FurniturePreset {
  /** Stable slug, e.g. "sofa-3seat". */
  id: string;
  name: string;
  category: Category;
  mount: MountType;
  defaultDims: Dims;
  minDims?: Dims;
  maxDims?: Dims;
  clearances?: Clearances;
  /** Citation for the clearance figures — do not invent numbers. */
  clearanceSource?: string;
  /** Other items may rest on this item's top surface. */
  canSupport?: boolean;
  /** Participates in collision detection (default true; rugs set false). */
  collides?: boolean;
  /** Asset key for a GLTF model; fallback is the parametric box proxy. */
  modelRef?: string;
  thumbnail?: string;
  /** Fallback material colour for the box proxy. */
  color?: string;
  tags?: string[];
}

export interface PlacedItem {
  /** crypto.randomUUID() */
  instanceId: string;
  presetId: string;
  /** Metres, room space; centre of the item's local bounding box. */
  position: Vec3;
  /** Radians, intrinsic 'YXZ' (yaw = y, pitch = x, roll = z). */
  rotationEuler: Vec3;
  /** Canonical size in metres. Mesh scale is derived from this, never the reverse. */
  dims: Dims;
  snapToFloor: boolean;
  /** instanceId of the item this rests on (surface stacking). */
  supportId?: string;
  /** Wall segment a wall-mounted item is attached to. */
  mountWallId?: string;
  /** Metres above the floor for the bottom of a wall-mounted item. */
  mountHeight?: number;
  locked?: boolean;
  /** Items sharing a groupId are selected and transformed together. */
  groupId?: string;
  /** User override display name. */
  name?: string;
}

export interface WallSegment {
  id: string;
  from: Vec2;
  to: Vec2;
  height: number;
  thickness?: number;
  /** Seam for doors/windows (later milestone). */
  openings?: unknown[];
}

export interface RoomConfig {
  /** Rectangular convenience dimensions, metres. */
  width: number;
  depth: number;
  height: number;
  /** Derived from the rectangle for now; authoritative for L-shapes later. */
  walls: WallSegment[];
  /** Display unit only — storage is always metres. */
  units: DisplayUnit;
  floorColor?: string;
  wallColor?: string;
}

export interface Project {
  id: string;
  name: string;
  room: RoomConfig;
  items: PlacedItem[];
  /** ISO-8601 */
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

/** A user-defined preset is a normal FurniturePreset persisted per user. */
export type CustomPreset = FurniturePreset & { custom: true };
