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

export function createProject(
  name: string,
  room?: Partial<Pick<RoomConfig, 'width' | 'depth' | 'height' | 'units'>>,
  now = new Date().toISOString(),
  genId: IdGenerator = defaultIdGenerator,
): Project {
  return {
    id: genId(),
    name,
    room: makeRectRoom(room?.width ?? 5, room?.depth ?? 4, room?.height ?? 2.8, room?.units ?? 'm'),
    items: [],
    createdAt: now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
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
  const width = clampRoomDimension(next.width ?? project.room.width, project.room.width);
  const depth = clampRoomDimension(next.depth ?? project.room.depth, project.room.depth);
  const height = clampRoomDimension(next.height ?? project.room.height, project.room.height);
  const cuts = next.cuts ?? project.room.cuts ?? [];
  const rebuilt = buildRoomConfig(width, depth, height, project.room.units, cuts, {
    ...(project.room.floorColor !== undefined ? { floorColor: project.room.floorColor } : {}),
    ...(project.room.wallColor !== undefined ? { wallColor: project.room.wallColor } : {}),
  });
  const after: RoomConfig = { ...rebuilt, walls: carryOpenings(project.room.walls, rebuilt.walls) };
  const ops: Command['ops'] = [{ kind: 'room', before: project.room, after }];
  const patches: ItemPatch[] = [];
  for (const item of project.items) {
    if (!item.mountWallId) continue;
    const wall = after.walls.find((w) => w.id === item.mountWallId);
    if (!wall) continue;
    const placement = snapToWallPlacement(item.dims, item.mountHeight ?? 0, wall, {
      x: item.position.x,
      z: item.position.z,
    });
    const patch: Partial<PlacedItem> = {
      position: placement.position,
      rotationEuler: { x: 0, y: placement.yaw, z: 0 },
    };
    patches.push({ id: item.instanceId, before: captureBefore(item, patch), after: patch });
  }
  if (patches.length > 0) ops.push({ kind: 'update', patches });
  return { label, ops };
}

/**
 * Reshape the room from a user-edited wall polygon (wall editor). Produces a
 * custom room (polygon authoritative, cuts cleared) and re-flushes every
 * wall-mounted item to its NEAREST wall in the new layout — wall ids are
 * positional, so a wall added/removed elsewhere would otherwise orphan the
 * mount. One undoable command.
 */
export function makeReshapeCommand(
  label: string,
  project: Project,
  polygon: Vec2[],
): Command | null {
  const validated = validateRoomPolygon(polygon);
  if (!validated) return null;
  const rebuilt = buildCustomRoom(validated, project.room.height, project.room.units, {
    ...(project.room.floorColor !== undefined ? { floorColor: project.room.floorColor } : {}),
    ...(project.room.wallColor !== undefined ? { wallColor: project.room.wallColor } : {}),
  });
  // Preserve doors/windows across the reshape by nearest-wall matching.
  const after: RoomConfig = { ...rebuilt, walls: carryOpenings(project.room.walls, rebuilt.walls) };
  const ops: Command['ops'] = [{ kind: 'room', before: project.room, after }];
  const patches: ItemPatch[] = [];
  for (const item of project.items) {
    if (!item.mountWallId) continue;
    const wall = nearestWall(after.walls, { x: item.position.x, z: item.position.z });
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
