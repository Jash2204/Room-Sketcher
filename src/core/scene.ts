/**
 * Pure scene operations: each builds a Command (capturing inverses from the
 * current state) that the caller executes through a CommandHistory.
 */
import type {
  Dims,
  FurniturePreset,
  PlacedItem,
  Project,
  RoomConfig,
  RoomCut,
  Vec2,
  Vec3,
} from '@shared/types';
import { SCHEMA_VERSION } from '@shared/schemas';
import type { Command, ItemPatch } from './commands';
import { captureBefore } from './commands';
import { restingY, topSurfaceY } from './placement';
import { makeRectRoom, nearestWall, snapToWallPlacement } from './walls';
import { buildCustomRoom, buildRoomConfig } from './roomPlan';
import { validateRoomPolygon } from './wallEdit';
import { carryOpenings } from './openings';
import { clampDims, clampRoomDimension } from './validation';

export type IdGenerator = () => string;

export const defaultIdGenerator: IdGenerator = () => crypto.randomUUID();

export function createRoom(
  name: string,
  spec?: Partial<Pick<RoomConfig, 'width' | 'depth' | 'height' | 'units'>>,
  origin: Vec2 = { x: 0, z: 0 },
  genId: IdGenerator = defaultIdGenerator,
): RoomConfig {
  const base = makeRectRoom(
    spec?.width ?? 5,
    spec?.depth ?? 4,
    spec?.height ?? 2.8,
    spec?.units ?? 'm',
  );
  return { ...base, id: genId(), name, origin };
}

export function createProject(
  name: string,
  room?: Partial<Pick<RoomConfig, 'width' | 'depth' | 'height' | 'units'>>,
  now = new Date().toISOString(),
  genId: IdGenerator = defaultIdGenerator,
): Project {
  const first = createRoom('Room 1', room, { x: 0, z: 0 }, genId);
  return {
    id: genId(),
    name,
    rooms: [first],
    activeRoomId: first.id,
    items: [],
    createdAt: now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
}

/** The room that furniture/wall edits target. */
export function activeRoom(project: Project): RoomConfig {
  return project.rooms.find((r) => r.id === project.activeRoomId) ?? project.rooms[0]!;
}

/** Items belonging to a given room (their positions are that room's local frame). */
export function roomItems(project: Project, roomId: string): PlacedItem[] {
  return project.items.filter((i) => (i.roomId ?? project.rooms[0]?.id) === roomId);
}

/** Bounding box of all rooms in world space (for camera bounds / new-room placement). */
export function projectBounds(project: Project): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const r of project.rooms) {
    minX = Math.min(minX, r.origin.x - r.width / 2);
    maxX = Math.max(maxX, r.origin.x + r.width / 2);
    minZ = Math.min(minZ, r.origin.z - r.depth / 2);
    maxZ = Math.max(maxZ, r.origin.z + r.depth / 2);
  }
  if (!Number.isFinite(minX)) return { minX: -2.5, maxX: 2.5, minZ: -2, maxZ: 2 };
  return { minX, maxX, minZ, maxZ };
}

/** Instantiate a preset as a PlacedItem at a floor position (centre-XZ). */
export function instantiatePreset(
  preset: FurniturePreset,
  at: { x: number; z: number },
  genId: IdGenerator = defaultIdGenerator,
): PlacedItem {
  const dims: Dims = { ...preset.defaultDims };
  const rotationEuler: Vec3 = { x: 0, y: 0, z: 0 };
  const item: PlacedItem = {
    instanceId: genId(),
    presetId: preset.id,
    position: { x: at.x, y: restingY(dims, rotationEuler, 0), z: at.z },
    rotationEuler,
    dims,
    snapToFloor: preset.mount !== 'wall',
  };
  if (preset.mount === 'wall') {
    item.snapToFloor = false;
    item.mountHeight = 1.0;
  }
  return item;
}

export function makeAddCommand(label: string, items: PlacedItem[]): Command {
  return { label, ops: [{ kind: 'add', items: items.map((i) => ({ ...i })) }] };
}

/**
 * Remove items. Dependants (items resting on a removed support) that are not
 * themselves removed get their supportId cleared and drop to the floor —
 * expressed inside the SAME command so undo restores everything at once.
 */
export function makeRemoveCommand(label: string, project: Project, ids: string[]): Command | null {
  const idSet = new Set(ids);
  const removed = project.items.filter((i) => idSet.has(i.instanceId));
  if (removed.length === 0) return null;
  const patches: ItemPatch[] = [];
  for (const item of project.items) {
    if (idSet.has(item.instanceId)) continue;
    if (item.supportId && idSet.has(item.supportId)) {
      const after: Partial<PlacedItem> = {
        supportId: undefined,
        position: { ...item.position, y: restingY(item.dims, item.rotationEuler, 0) },
      };
      patches.push({ id: item.instanceId, before: captureBefore(item, after), after });
    }
  }
  const ops: Command['ops'] = [];
  if (patches.length > 0) ops.push({ kind: 'update', patches });
  ops.push({ kind: 'remove', items: removed.map((i) => ({ ...i })) });
  return { label, ops };
}

/**
 * Duplicate items with fresh ids, offset on the floor plane. Support links
 * inside the duplicated set are remapped; links to outside items are kept.
 */
export function makeDuplicateCommand(
  label: string,
  project: Project,
  ids: string[],
  offset = { x: 0.4, z: 0.4 },
  genId: IdGenerator = defaultIdGenerator,
): { command: Command; newIds: string[] } | null {
  const idSet = new Set(ids);
  const source = project.items.filter((i) => idSet.has(i.instanceId));
  if (source.length === 0) return null;
  const idMap = new Map<string, string>();
  for (const s of source) idMap.set(s.instanceId, genId());
  const groupMap = new Map<string, string>();
  const clones: PlacedItem[] = source.map((s) => {
    const clone: PlacedItem = {
      ...s,
      instanceId: idMap.get(s.instanceId)!,
      position: { x: s.position.x + offset.x, y: s.position.y, z: s.position.z + offset.z },
      rotationEuler: { ...s.rotationEuler },
      dims: { ...s.dims },
    };
    if (s.supportId && idMap.has(s.supportId)) clone.supportId = idMap.get(s.supportId)!;
    if (s.groupId) {
      if (!groupMap.has(s.groupId)) groupMap.set(s.groupId, genId());
      clone.groupId = groupMap.get(s.groupId)!;
    }
    return clone;
  });
  return { command: makeAddCommand(label, clones), newIds: clones.map((c) => c.instanceId) };
}

/**
 * Room resize / reshape: rebuilds walls and floor polygon (stable ids where
 * possible), re-flushes wall-mounted items to their wall, and keeps every
 * remaining item inside history as one command.
 */
export function makeRoomCommand(
  label: string,
  project: Project,
  next: { width?: number; depth?: number; height?: number; cuts?: RoomCut[] },
): Command {
  const room = activeRoom(project);
  const width = clampRoomDimension(next.width ?? room.width, room.width);
  const depth = clampRoomDimension(next.depth ?? room.depth, room.depth);
  const height = clampRoomDimension(next.height ?? room.height, room.height);
  const cuts = next.cuts ?? room.cuts ?? [];
  const rebuilt = buildRoomConfig(width, depth, height, room.units, cuts, roomAppearance(room));
  const after = withIdentity(room, { ...rebuilt, walls: carryOpenings(room.walls, rebuilt.walls) });
  return roomOpWithReflush(label, project, room, after, true);
}

export function makeReshapeCommand(
  label: string,
  project: Project,
  polygon: Vec2[],
): Command | null {
  const room = activeRoom(project);
  const validated = validateRoomPolygon(polygon);
  if (!validated) return null;
  const rebuilt = buildCustomRoom(validated, room.height, room.units, roomAppearance(room));
  const after = withIdentity(room, { ...rebuilt, walls: carryOpenings(room.walls, rebuilt.walls) });
  return roomOpWithReflush(label, project, room, after, false);
}

function roomAppearance(room: RoomConfig): Pick<RoomConfig, 'floorColor' | 'wallColor'> {
  return {
    ...(room.floorColor !== undefined ? { floorColor: room.floorColor } : {}),
    ...(room.wallColor !== undefined ? { wallColor: room.wallColor } : {}),
  };
}

/** Re-stamp a rebuilt room's config with the source room's identity. */
function withIdentity(room: RoomConfig, rebuilt: RoomConfig): RoomConfig {
  return { ...rebuilt, id: room.id, name: room.name, origin: room.origin };
}

/**
 * Emit a room op for `before → after` and re-flush that room's wall-mounted
 * items to a wall (by id when preserved, else nearest). One command.
 */
function roomOpWithReflush(
  label: string,
  project: Project,
  before: RoomConfig,
  after: RoomConfig,
  matchById: boolean,
): Command {
  const ops: Command['ops'] = [{ kind: 'room', roomId: before.id, before, after }];
  const patches: ItemPatch[] = [];
  for (const item of roomItems(project, before.id)) {
    if (!item.mountWallId) continue;
    const byId = matchById ? after.walls.find((w) => w.id === item.mountWallId) : undefined;
    const wall = byId ?? nearestWall(after.walls, { x: item.position.x, z: item.position.z });
    if (!wall) continue;
    const placement = snapToWallPlacement(item.dims, item.mountHeight ?? 0, wall, {
      x: item.position.x,
      z: item.position.z,
    });
    const patch: Partial<PlacedItem> = {
      mountWallId: wall.id,
      position: placement.position,
      rotationEuler: { x: 0, y: placement.yaw, z: 0 },
    };
    patches.push({ id: item.instanceId, before: captureBefore(item, patch), after: patch });
  }
  if (patches.length > 0) ops.push({ kind: 'update', patches });
  return { label, ops };
}

/**
 * Room lifecycle: add a new room to the project (placed to the right of the
 * existing rooms in world space) and make it active.
 */
export function makeAddRoomCommand(
  label: string,
  project: Project,
  spec?: Partial<Pick<RoomConfig, 'width' | 'depth' | 'height' | 'units'>>,
  genId: IdGenerator = defaultIdGenerator,
): { command: Command; roomId: string } {
  const bounds = projectBounds(project);
  const width = spec?.width ?? 5;
  const origin: Vec2 = { x: bounds.maxX + 1 + width / 2, z: 0 };
  const units = spec?.units ?? activeRoom(project).units;
  const room = createRoom(`Room ${project.rooms.length + 1}`, { ...spec, units }, origin, genId);
  return {
    command: {
      label,
      ops: [{ kind: 'add-room', room, activeBefore: project.activeRoomId, activeAfter: room.id }],
    },
    roomId: room.id,
  };
}

/** Duplicate a room (its config + its furniture), placed alongside, made active. */
export function makeDuplicateRoomCommand(
  label: string,
  project: Project,
  roomId: string,
  genId: IdGenerator = defaultIdGenerator,
): { command: Command; roomId: string } | null {
  const source = project.rooms.find((r) => r.id === roomId);
  if (!source) return null;
  const bounds = projectBounds(project);
  const newId = genId();
  const clone: RoomConfig = {
    ...structuredClone(source),
    id: newId,
    name: `${source.name} copy`,
    origin: { x: bounds.maxX + 1 + source.width / 2, z: 0 },
  };
  const items = roomItems(project, roomId).map((i) => ({
    ...structuredClone(i),
    instanceId: genId(),
    roomId: newId,
  }));
  return {
    command: {
      label,
      ops: [
        { kind: 'add-room', room: clone, activeBefore: project.activeRoomId, activeAfter: newId },
        ...(items.length > 0 ? [{ kind: 'add' as const, items }] : []),
      ],
    },
    roomId: newId,
  };
}

/** Remove a room and all its furniture. Refuses to remove the last room. */
export function makeRemoveRoomCommand(
  label: string,
  project: Project,
  roomId: string,
): Command | null {
  if (project.rooms.length <= 1) return null;
  const room = project.rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const nextActive = (project.rooms.find((r) => r.id !== roomId) ?? project.rooms[0]!).id;
  const items = roomItems(project, roomId);
  const ops: Command['ops'] = [];
  if (items.length > 0) ops.push({ kind: 'remove', items: items.map((i) => ({ ...i })) });
  ops.push({
    kind: 'remove-room',
    room,
    activeBefore: project.activeRoomId,
    activeAfter: nextActive,
  });
  return { label, ops };
}

/** Rename a room (a room op on its config). */
export function makeRenameRoomCommand(
  label: string,
  project: Project,
  roomId: string,
  name: string,
): Command | null {
  const room = project.rooms.find((r) => r.id === roomId);
  if (!room || !name.trim() || name === room.name) return null;
  return {
    label,
    ops: [{ kind: 'room', roomId, before: room, after: { ...room, name: name.trim() } }],
  };
}

export function makeGroupCommand(
  label: string,
  project: Project,
  ids: string[],
  genId: IdGenerator = defaultIdGenerator,
): Command | null {
  const groupId = genId();
  const patches: ItemPatch[] = [];
  for (const id of ids) {
    const item = project.items.find((i) => i.instanceId === id);
    if (!item) continue;
    const after: Partial<PlacedItem> = { groupId };
    patches.push({ id, before: captureBefore(item, after), after });
  }
  if (patches.length < 2) return null;
  return { label, ops: [{ kind: 'update', patches }] };
}

export function makeUngroupCommand(label: string, project: Project, ids: string[]): Command | null {
  const patches: ItemPatch[] = [];
  for (const id of ids) {
    const item = project.items.find((i) => i.instanceId === id);
    if (!item || !item.groupId) continue;
    const after: Partial<PlacedItem> = { groupId: undefined };
    patches.push({ id, before: captureBefore(item, after), after });
  }
  if (patches.length === 0) return null;
  return { label, ops: [{ kind: 'update', patches }] };
}

export function makeLockCommand(
  label: string,
  project: Project,
  ids: string[],
  locked: boolean,
): Command | null {
  const patches: ItemPatch[] = [];
  for (const id of ids) {
    const item = project.items.find((i) => i.instanceId === id);
    if (!item || (item.locked ?? false) === locked) continue;
    const after: Partial<PlacedItem> = { locked };
    patches.push({ id, before: captureBefore(item, after), after });
  }
  if (patches.length === 0) return null;
  return { label, ops: [{ kind: 'update', patches }] };
}

/** Expand a selection to whole groups and stacked dependants (they move together). */
export function expandSelection(project: Project, ids: string[]): string[] {
  const result = new Set(ids);
  let changed = true;
  while (changed) {
    changed = false;
    const groups = new Set<string>();
    for (const id of result) {
      const item = project.items.find((i) => i.instanceId === id);
      if (item?.groupId) groups.add(item.groupId);
    }
    for (const item of project.items) {
      if (result.has(item.instanceId)) continue;
      const inGroup = item.groupId !== undefined && groups.has(item.groupId);
      const onSelected = item.supportId !== undefined && result.has(item.supportId);
      if (inGroup || onSelected) {
        result.add(item.instanceId);
        changed = true;
      }
    }
  }
  return [...result];
}

/** Recompute an item's Y from its stacking/floor context (after move/resize/rotate). */
export function resolveRestingY(project: Project, item: PlacedItem): number {
  if (!item.snapToFloor && !item.supportId) return item.position.y;
  let supportTop = 0;
  if (item.supportId) {
    const support = project.items.find((i) => i.instanceId === item.supportId);
    if (support) supportTop = topSurfaceY(support);
  }
  return restingY(item.dims, item.rotationEuler, supportTop);
}

/** Apply preset min/max clamping to dims (UI dimension edits go through this). */
export function clampItemDims(dims: Dims, preset?: FurniturePreset): Dims {
  return clampDims(dims, preset);
}
