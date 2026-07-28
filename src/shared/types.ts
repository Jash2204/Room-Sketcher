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

export type Category =
  | 'seating'
  | 'bedroom'
  | 'dining'
  | 'living'
  | 'storage'
  | 'office'
  | 'kitchen'
  | 'bathroom'
  | 'outdoor'
  | 'decor';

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
  /** Per-item colour override (hex); falls back to the preset colour. */
  color?: string;
  /** Which room this item belongs to; its position is that room's local frame. */
  roomId?: string;
}

export type OpeningKind = 'door' | 'window';

/**
 * A door or window cut into a wall segment. Positioned along the wall by the
 * distance of its centre from the wall's `from` endpoint.
 */
export interface Opening {
  id: string;
  kind: OpeningKind;
  /** Metres along the wall (from `from`) to the opening's centre. */
  offset: number;
  /** Width of the opening along the wall, metres. */
  width: number;
  /** Height of the opening, metres. */
  height: number;
  /** Sill height above the floor, metres (0 for doors). */
  sill: number;
}

export interface WallSegment {
  id: string;
  from: Vec2;
  to: Vec2;
  height: number;
  thickness?: number;
  /** Unit normal pointing into the room (set for polygon-derived walls). */
  inward?: Vec2;
  /** Doors and windows cut into this wall. */
  openings?: Opening[];
}

/** Which corner of the bounding rectangle a cut-out is anchored to. */
export type RoomCorner = 'nw' | 'ne' | 'sw' | 'se';

/**
 * Rectangular cut-out anchored to a corner of the room's bounding rectangle
 * ("subtract the closet"). Several cuts may share a corner — overlapping cuts
 * union into staircase shapes.
 */
export interface RoomCut {
  id: string;
  corner: RoomCorner;
  /** Metres along X. */
  width: number;
  /** Metres along Z. */
  depth: number;
}

export interface RoomConfig {
  /** Stable id (crypto.randomUUID()). */
  id: string;
  /** User-facing room name ("Bedroom", "Kitchen"…). */
  name: string;
  /**
   * World offset of this room's local frame, metres. A room's walls/floorPlan
   * are stored centred on its own origin; world position = origin + local.
   * The active room is rendered at the world origin (offset subtracted).
   */
  origin: Vec2;
  /** Bounding-rectangle dimensions, metres. */
  width: number;
  depth: number;
  height: number;
  /** One segment per floor-plan edge; four for plain rectangles. */
  walls: WallSegment[];
  /**
   * Corner cut-outs (editable source of truth for non-rectangular rooms).
   * Absent/empty = plain rectangle.
   */
  cuts?: RoomCut[];
  /**
   * Floor polygon in room space (metres, origin = centre of the bounding
   * rectangle), counter-clockwise seen from above. Derived from width/depth
   * and cuts; absent for plain rectangles.
   */
  floorPlan?: Vec2[];
  /** Display unit only — storage is always metres. */
  units: DisplayUnit;
  floorColor?: string;
  wallColor?: string;
}

export interface Project {
  id: string;
  name: string;
  /** One or more rooms laid out in a shared world (see RoomConfig.origin). */
  rooms: RoomConfig[];
  /** Which room furniture/wall edits target. */
  activeRoomId: string;
  /** All furniture across all rooms; each item's `roomId` says which room it's in
   * and its position is that room's LOCAL frame. */
  items: PlacedItem[];
  /** ISO-8601 */
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

/** A user-defined preset is a normal FurniturePreset persisted per user. */
export type CustomPreset = FurniturePreset & { custom: true };
