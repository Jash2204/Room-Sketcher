/**
 * Runtime validation (zod v4) for everything that crosses a persistence or
 * network boundary. These schemas are the authority on what a valid Project is;
 * the interfaces in types.ts mirror them.
 */
import { z } from 'zod';
import type { Project } from './types';

export const SCHEMA_VERSION = 3;

/** Hard sanity bounds (metres). Storage is always metres. */
export const LIMITS = {
  minDim: 0.01, // rugs and mirrors are legitimately ~1–3 cm thick

  maxDim: 50,
  minRoom: 1,
  maxRoom: 100,
  maxPosition: 500,
} as const;

const finite = z.number().refine((v) => Number.isFinite(v), 'must be a finite number');

export const vec3Schema = z.object({ x: finite, y: finite, z: finite });
export const vec2Schema = z.object({ x: finite, z: finite });

export const dimsSchema = z.object({
  w: z.number().min(LIMITS.minDim).max(LIMITS.maxDim),
  d: z.number().min(LIMITS.minDim).max(LIMITS.maxDim),
  h: z.number().min(LIMITS.minDim).max(LIMITS.maxDim),
});

export const categorySchema = z.enum([
  'seating',
  'bedroom',
  'dining',
  'living',
  'storage',
  'office',
  'kitchen',
  'bathroom',
  'outdoor',
  'decor',
]);

export const mountTypeSchema = z.enum(['floor', 'wall', 'freestanding']);
export const displayUnitSchema = z.enum(['m', 'cm', 'mm', 'ft-in']);

export const clearancesSchema = z.object({
  front: z.number().min(0).max(5).optional(),
  back: z.number().min(0).max(5).optional(),
  sides: z.number().min(0).max(5).optional(),
});

export const furniturePresetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: categorySchema,
  mount: mountTypeSchema,
  defaultDims: dimsSchema,
  minDims: dimsSchema.optional(),
  maxDims: dimsSchema.optional(),
  clearances: clearancesSchema.optional(),
  clearanceSource: z.string().optional(),
  canSupport: z.boolean().optional(),
  collides: z.boolean().optional(),
  modelRef: z.string().optional(),
  thumbnail: z.string().optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  tags: z.array(z.string()).optional(),
});

export const customPresetSchema = furniturePresetSchema.extend({ custom: z.literal(true) });

export const placedItemSchema = z.object({
  instanceId: z.uuid(),
  presetId: z.string().min(1),
  position: z.object({
    x: z.number().min(-LIMITS.maxPosition).max(LIMITS.maxPosition),
    y: z.number().min(-LIMITS.maxPosition).max(LIMITS.maxPosition),
    z: z.number().min(-LIMITS.maxPosition).max(LIMITS.maxPosition),
  }),
  rotationEuler: vec3Schema,
  dims: dimsSchema,
  snapToFloor: z.boolean(),
  supportId: z.uuid().optional(),
  mountWallId: z.string().optional(),
  mountHeight: z.number().min(0).max(LIMITS.maxRoom).optional(),
  locked: z.boolean().optional(),
  groupId: z.string().optional(),
  name: z.string().max(200).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  roomId: z.string().optional(),
});

export const openingSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['door', 'window']),
  offset: z.number().min(0).max(LIMITS.maxRoom),
  width: z.number().min(0.2).max(LIMITS.maxRoom),
  height: z.number().min(0.2).max(LIMITS.maxRoom),
  sill: z.number().min(0).max(LIMITS.maxRoom),
});

export const wallSegmentSchema = z.object({
  id: z.string().min(1),
  from: vec2Schema,
  to: vec2Schema,
  height: z.number().min(LIMITS.minRoom).max(LIMITS.maxRoom),
  thickness: z.number().min(0).max(2).optional(),
  inward: vec2Schema.optional(),
  openings: z.array(openingSchema).optional(),
});

export const roomCornerSchema = z.enum(['nw', 'ne', 'sw', 'se']);

export const roomCutSchema = z.object({
  id: z.string().min(1),
  corner: roomCornerSchema,
  width: z.number().min(0.1).max(LIMITS.maxRoom),
  depth: z.number().min(0.1).max(LIMITS.maxRoom),
});

export const roomConfigSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  origin: vec2Schema,
  width: z.number().min(LIMITS.minRoom).max(LIMITS.maxRoom),
  depth: z.number().min(LIMITS.minRoom).max(LIMITS.maxRoom),
  height: z.number().min(LIMITS.minRoom).max(LIMITS.maxRoom),
  walls: z.array(wallSegmentSchema),
  cuts: z.array(roomCutSchema).max(8).optional(),
  floorPlan: z.array(vec2Schema).min(4).optional(),
  units: displayUnitSchema,
  floorColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  wallColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
});

export const projectSchema: z.ZodType<Project> = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(200),
  rooms: z.array(roomConfigSchema).min(1),
  activeRoomId: z.string().min(1),
  items: z.array(placedItemSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  schemaVersion: z.number().int().min(0),
});
