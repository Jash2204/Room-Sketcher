/**
 * Single source-of-truth scene store (zustand). The React/three layer renders
 * this store; it is not the store. Every mutation flows through /core
 * commands so undo/redo covers everything, and continuous gestures coalesce
 * into exactly one command via beginGesture / transient / endGesture.
 */
import { create } from 'zustand';
import type {
  CustomPreset,
  Dims,
  FurniturePreset,
  Opening,
  OpeningKind,
  PlacedItem,
  Project,
  RoomConfig,
  RoomCut,
  Vec2,
  Vec3,
} from '@shared/types';
import {
  CommandHistory,
  type Command,
  applyCommand,
  makeUpdateCommand,
  makeAddCommand,
  makeRemoveCommand,
  makeDuplicateCommand,
  makeRoomCommand,
  makeGroupCommand,
  makeUngroupCommand,
  makeLockCommand,
  makeReshapeCommand,
  roomPolygon,
  setWallPosition,
  moveWall,
  addNiche,
  removeNiche,
  wallInfo,
  wallLength,
  OPENING_DEFAULTS,
  clampOpening,
  canPlaceOpening,
  createProject,
  instantiatePreset,
  expandSelection,
  dependantsOf,
  validatePlacement,
  clampDims,
  resolveRestingY,
  alignItems,
  distributeItems,
  alignToNearestWall,
  activeRoom,
  roomItems,
  makeAddRoomCommand,
  makeDuplicateRoomCommand,
  makeRemoveRoomCommand,
  makeRenameRoomCommand,
  type AlignAxis,
  type AlignMode,
  type PositionUpdate,
} from '@core/index';
import { FURNITURE_PRESETS } from '@catalogue/presets';

export type GizmoMode = 'translate' | 'rotate' | 'scale';
export type ViewMode = '3d' | '2d';
export type CollisionMode = 'off' | 'warn' | 'block';
/** Furnish = place/edit items; Walls = select walls and reshape the room. */
export type EditorMode = 'furnish' | 'walls';

export interface SceneOptions {
  gridSnap: number; // metres, 0 = off
  angleSnapDeg: number; // degrees, 0 = off
  collisionMode: CollisionMode;
  keepInRoom: boolean;
  showClearances: boolean;
  showMeasurements: boolean;
  edgeSnap: boolean;
}

export interface GhostState {
  presetId: string;
  position: Vec3;
  yaw: number;
  valid: boolean;
  mountWallId?: string;
  supportId?: string;
}

export interface Toast {
  id: number;
  kind: 'info' | 'warn' | 'error';
  text: string;
}

const CLIPBOARD_KEY = 'roomsketcher.clipboard.v1';
const history = new CommandHistory();
let toastSeq = 0;

/** Keys the gesture differ compares — everything a drag can touch. */
const GESTURE_KEYS = [
  'position',
  'rotationEuler',
  'dims',
  'supportId',
  'mountWallId',
  'mountHeight',
] as const;

interface SceneStore {
  project: Project;
  selection: string[];
  gizmoMode: GizmoMode;
  viewMode: ViewMode;
  editorMode: EditorMode;
  /** Index of the selected wall in the room polygon (walls mode). */
  selectedWall: number | null;
  options: SceneOptions;
  ghost: GhostState | null;
  /** Non-null while a continuous gesture is running. */
  gestureBase: Project | null;
  canUndo: boolean;
  canRedo: boolean;
  toasts: Toast[];
  customPresets: CustomPreset[];

  resolvePreset: (presetId: string) => FurniturePreset | undefined;
  allPresets: () => FurniturePreset[];

  setGizmoMode: (mode: GizmoMode) => void;
  setViewMode: (mode: ViewMode) => void;
  setEditorMode: (mode: EditorMode) => void;
  setOptions: (partial: Partial<SceneOptions>) => void;
  setCustomPresets: (presets: CustomPreset[]) => void;

  // ── wall editor ──
  selectWall: (index: number | null) => void;
  setWallPositionValue: (index: number, position: number) => void;
  nudgeWall: (index: number, delta: number) => void;
  addWallNiche: (index: number, direction: 'in' | 'out') => void;
  removeWallNiche: (index: number) => void;

  // ── doors & windows ──
  addOpening: (wallIndex: number, kind: OpeningKind) => void;
  updateOpening: (wallIndex: number, openingId: string, patch: Partial<Opening>) => void;
  removeOpening: (wallIndex: number, openingId: string) => void;

  select: (ids: string[], additive?: boolean) => void;
  clearSelection: () => void;

  exec: (cmd: Command | null) => void;
  undo: () => void;
  redo: () => void;

  placePreset: (
    presetId: string,
    placement: { position: Vec3; yaw: number; mountWallId?: string; supportId?: string },
  ) => void;
  removeSelection: () => void;
  duplicateSelection: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  toggleLockSelection: () => void;
  setItemProps: (id: string, after: Partial<PlacedItem>, label: string) => void;
  setItemDims: (id: string, dims: Dims, label: string) => void;
  applyAlign: (axis: AlignAxis, mode: AlignMode) => void;
  applyDistribute: (axis: AlignAxis) => void;
  applyAlignToWall: () => void;
  setRoom: (partial: { width?: number; depth?: number; height?: number; cuts?: RoomCut[] }) => void;
  setRoomAppearance: (partial: { floorColor?: string; wallColor?: string }) => void;
  setUnits: (units: RoomConfig['units']) => void;

  // ── multiple rooms ──
  setActiveRoom: (roomId: string) => void;
  addRoom: () => void;
  duplicateRoom: (roomId: string) => void;
  removeRoom: (roomId: string) => void;
  renameRoom: (roomId: string, name: string) => void;
  renameProject: (name: string) => void;

  beginGesture: () => void;
  transient: (updates: { id: string; after: Partial<PlacedItem> }[]) => void;
  endGesture: (label: string) => void;
  cancelGesture: () => void;

  setGhost: (ghost: GhostState | null) => void;
  commitGhost: () => void;

  copySelection: () => void;
  paste: () => void;

  loadProjectData: (project: Project) => void;
  newProject: (name?: string) => void;

  toast: (kind: Toast['kind'], text: string) => void;
  dismissToast: (id: number) => void;

  /** ids that move together with the given ids during a drag (groups + stacked). */
  movingSetFor: (ids: string[]) => string[];
}

function touch(project: Project): Project {
  return { ...project, updatedAt: new Date().toISOString() };
}

export const useScene = create<SceneStore>()((set, get) => ({
  project: createProject('My Room'),
  selection: [],
  gizmoMode: 'translate',
  viewMode: '3d',
  editorMode: 'furnish',
  selectedWall: null,
  options: {
    gridSnap: 0.05,
    angleSnapDeg: 15,
    collisionMode: 'warn',
    keepInRoom: true,
    showClearances: false,
    showMeasurements: true,
    edgeSnap: true,
  },
  ghost: null,
  gestureBase: null,
  canUndo: false,
  canRedo: false,
  toasts: [],
  customPresets: [],

  resolvePreset: (presetId) =>
    FURNITURE_PRESETS.find((p) => p.id === presetId) ??
    get().customPresets.find((p) => p.id === presetId),

  allPresets: () => [...FURNITURE_PRESETS, ...get().customPresets],

  setGizmoMode: (gizmoMode) => set({ gizmoMode }),
  setViewMode: (viewMode) => set({ viewMode }),
  setEditorMode: (editorMode) =>
    set(() => {
      // Leaving walls mode drops the wall selection; entering it clears any
      // furniture selection so the two selection models don't collide.
      if (editorMode === 'walls') return { editorMode, selection: [], ghost: null };
      return { editorMode, selectedWall: null };
    }),
  setOptions: (partial) => set((s) => ({ options: { ...s.options, ...partial } })),
  setCustomPresets: (customPresets) => set({ customPresets }),

  selectWall: (index) => set({ selectedWall: index }),

  setWallPositionValue: (index, position) => {
    const state = get();
    const poly = roomPolygon(activeRoom(state.project));
    const next = setWallPosition(poly, index, position);
    if (!next) {
      state.toast('warn', 'That wall position would break the room.');
      return;
    }
    reshape(state, next, 'move wall');
  },

  nudgeWall: (index, delta) => {
    const state = get();
    const poly = roomPolygon(activeRoom(state.project));
    const next = moveWall(poly, index, delta);
    if (!next) {
      state.toast('warn', 'That wall move would break the room.');
      return;
    }
    reshape(state, next, 'move wall');
  },

  addWallNiche: (index, direction) => {
    const state = get();
    const poly = roomPolygon(activeRoom(state.project));
    const next = addNiche(poly, index, { direction });
    if (!next) {
      state.toast('warn', 'Not enough room on that wall to add a jog.');
      return;
    }
    reshape(state, next, 'add walls');
    set({ selectedWall: null });
    state.toast('info', 'Added a jog — select its walls to size it.');
  },

  removeWallNiche: (index) => {
    const state = get();
    const poly = roomPolygon(activeRoom(state.project));
    const next = removeNiche(poly, index);
    if (!next) {
      state.toast('warn', 'That wall is not part of a removable jog.');
      return;
    }
    reshape(state, next, 'remove walls');
    set({ selectedWall: null });
  },

  addOpening: (wallIndex, kind) => {
    const state = get();
    const wall = activeRoom(state.project).walls[wallIndex];
    if (!wall) return;
    const length = wallLength(wall);
    const def = OPENING_DEFAULTS[kind];
    const existing = wall.openings ?? [];
    // Try the centre first, then scan for a free slot along the wall.
    let opening: Opening | null = null;
    for (const offset of candidateOffsets(length, def.width, existing.length)) {
      const trial: Opening = { id: crypto.randomUUID(), kind, offset, ...def };
      if (canPlaceOpening(trial, existing, length, wall.height)) {
        opening = clampOpening(trial, length, wall.height);
        break;
      }
    }
    if (!opening) {
      state.toast('warn', `No free space on this wall for a ${kind}.`);
      return;
    }
    state.exec(
      makeOpeningsCommand(state.project, wallIndex, [...existing, opening], `add ${kind}`),
    );
  },

  updateOpening: (wallIndex, openingId, patch) => {
    const state = get();
    const wall = activeRoom(state.project).walls[wallIndex];
    if (!wall) return;
    const length = wallLength(wall);
    const next = (wall.openings ?? []).map((o) =>
      o.id === openingId ? clampOpening({ ...o, ...patch }, length, wall.height) : o,
    );
    state.exec(makeOpeningsCommand(state.project, wallIndex, next, 'edit opening'));
  },

  removeOpening: (wallIndex, openingId) => {
    const state = get();
    const wall = activeRoom(state.project).walls[wallIndex];
    if (!wall) return;
    const next = (wall.openings ?? []).filter((o) => o.id !== openingId);
    state.exec(makeOpeningsCommand(state.project, wallIndex, next, 'remove opening'));
  },

  select: (ids, additive = false) =>
    set((s) => {
      // Clicking a grouped item selects its whole group.
      const withGroups = new Set<string>(additive ? s.selection : []);
      for (const id of ids) {
        withGroups.add(id);
        const item = s.project.items.find((i) => i.instanceId === id);
        if (item?.groupId) {
          for (const member of s.project.items) {
            if (member.groupId === item.groupId) withGroups.add(member.instanceId);
          }
        }
      }
      return { selection: [...withGroups] };
    }),

  clearSelection: () => set({ selection: [] }),

  exec: (cmd) => {
    if (!cmd) return;
    set((s) => ({
      project: touch(history.execute(s.project, cmd)),
      canUndo: history.canUndo,
      canRedo: history.canRedo,
    }));
  },

  undo: () =>
    set((s) => {
      const project = history.undo(s.project);
      const ids = new Set(project.items.map((i) => i.instanceId));
      return {
        project,
        selection: s.selection.filter((id) => ids.has(id)),
        canUndo: history.canUndo,
        canRedo: history.canRedo,
      };
    }),

  redo: () =>
    set((s) => {
      const project = history.redo(s.project);
      const ids = new Set(project.items.map((i) => i.instanceId));
      return {
        project,
        selection: s.selection.filter((id) => ids.has(id)),
        canUndo: history.canUndo,
        canRedo: history.canRedo,
      };
    }),

  placePreset: (presetId, placement) => {
    const state = get();
    const preset = state.resolvePreset(presetId);
    if (!preset) return;
    const item = instantiatePreset(preset, { x: placement.position.x, z: placement.position.z });
    item.position = { ...placement.position };
    item.rotationEuler = { x: 0, y: placement.yaw, z: 0 };
    item.roomId = state.project.activeRoomId;
    if (placement.mountWallId) item.mountWallId = placement.mountWallId;
    if (placement.supportId) item.supportId = placement.supportId;
    if (state.options.collisionMode === 'block') {
      const validity = validatePlacement(
        item,
        roomItems(state.project, state.project.activeRoomId),
        activeRoom(state.project),
        {
          checkCollisions: true,
          checkRoom: state.options.keepInRoom,
        },
        state.resolvePreset,
      );
      if (!validity.valid) {
        state.toast('warn', 'Cannot place here — placement is blocked by a collision.');
        return;
      }
    }
    state.exec(makeAddCommand(`place ${preset.name}`, [item]));
    set({ selection: [item.instanceId] });
  },

  removeSelection: () => {
    const state = get();
    if (state.selection.length === 0) return;
    const unlocked = state.selection.filter(
      (id) => !state.project.items.find((i) => i.instanceId === id)?.locked,
    );
    if (unlocked.length === 0) {
      state.toast('info', 'Selection is locked.');
      return;
    }
    state.exec(makeRemoveCommand('delete', state.project, unlocked));
    set({ selection: [] });
  },

  duplicateSelection: () => {
    const state = get();
    if (state.selection.length === 0) return;
    const result = makeDuplicateCommand('duplicate', state.project, state.selection);
    if (!result) return;
    state.exec(result.command);
    set({ selection: result.newIds });
  },

  groupSelection: () => {
    const state = get();
    state.exec(makeGroupCommand('group', state.project, state.selection));
  },

  ungroupSelection: () => {
    const state = get();
    state.exec(makeUngroupCommand('ungroup', state.project, state.selection));
  },

  toggleLockSelection: () => {
    const state = get();
    const items = state.project.items.filter((i) => state.selection.includes(i.instanceId));
    if (items.length === 0) return;
    const anyUnlocked = items.some((i) => !i.locked);
    state.exec(
      makeLockCommand(anyUnlocked ? 'lock' : 'unlock', state.project, state.selection, anyUnlocked),
    );
  },

  setItemProps: (id, after, label) => {
    const state = get();
    state.exec(makeUpdateCommand(label, state.project, [{ id, after }]));
  },

  setItemDims: (id, dims, label) => {
    const state = get();
    const item = state.project.items.find((i) => i.instanceId === id);
    if (!item) return;
    const clamped = clampDims(dims, state.resolvePreset(item.presetId));
    const draft: PlacedItem = { ...item, dims: clamped };
    const after: Partial<PlacedItem> = {
      dims: clamped,
      position: { ...item.position, y: resolveRestingY(state.project, draft) },
    };
    state.exec(makeUpdateCommand(label, state.project, [{ id, after }]));
  },

  applyAlign: (axis, mode) => {
    const state = get();
    const items = state.project.items.filter((i) => state.selection.includes(i.instanceId));
    state.exec(
      positionCommand(`align ${mode} ${axis}`, state.project, alignItems(items, axis, mode)),
    );
  },

  applyDistribute: (axis) => {
    const state = get();
    const items = state.project.items.filter((i) => state.selection.includes(i.instanceId));
    state.exec(positionCommand(`distribute ${axis}`, state.project, distributeItems(items, axis)));
  },

  applyAlignToWall: () => {
    const state = get();
    const items = state.project.items.filter((i) => state.selection.includes(i.instanceId));
    state.exec(
      positionCommand(
        'align to wall',
        state.project,
        alignToNearestWall(items, activeRoom(state.project)),
      ),
    );
  },

  setRoom: (partial) => {
    const state = get();
    state.exec(makeRoomCommand('room shape', state.project, partial));
  },

  setRoomAppearance: (partial) => {
    const state = get();
    const room = activeRoom(state.project);
    const after = { ...room, ...partial };
    state.exec({
      label: 'room appearance',
      ops: [{ kind: 'room', roomId: room.id, before: room, after }],
    });
  },

  setUnits: (units) => {
    const state = get();
    // Display unit is project-wide: change every room in one command.
    const ops = state.project.rooms.map((room) => ({
      kind: 'room' as const,
      roomId: room.id,
      before: room,
      after: { ...room, units },
    }));
    state.exec({ label: 'display units', ops });
  },

  setActiveRoom: (roomId) =>
    set((s) => {
      if (!s.project.rooms.some((r) => r.id === roomId)) return s;
      return {
        project: { ...s.project, activeRoomId: roomId },
        selection: [],
        selectedWall: null,
        ghost: null,
      };
    }),

  addRoom: () => {
    const state = get();
    const { command, roomId } = makeAddRoomCommand('add room', state.project);
    state.exec(command);
    set({ selection: [], selectedWall: null });
    state.toast('info', `Added a room. Click it or use the room tabs to edit it.`);
    void roomId;
  },

  duplicateRoom: (roomId) => {
    const state = get();
    const result = makeDuplicateRoomCommand('duplicate room', state.project, roomId);
    if (!result) return;
    state.exec(result.command);
    set({ selection: [], selectedWall: null });
  },

  removeRoom: (roomId) => {
    const state = get();
    const cmd = makeRemoveRoomCommand('remove room', state.project, roomId);
    if (!cmd) {
      state.toast('warn', 'A project needs at least one room.');
      return;
    }
    state.exec(cmd);
    set({ selection: [], selectedWall: null });
  },

  renameRoom: (roomId, name) => {
    const state = get();
    state.exec(makeRenameRoomCommand('rename room', state.project, roomId, name));
  },

  renameProject: (name) => {
    const state = get();
    if (!name.trim() || name === state.project.name) return;
    state.exec({
      label: 'rename',
      ops: [{ kind: 'rename', before: state.project.name, after: name.trim() }],
    });
  },

  beginGesture: () => set((s) => ({ gestureBase: s.gestureBase ?? s.project })),

  transient: (updates) =>
    set((s) => {
      if (updates.length === 0) return s;
      const byId = new Map(updates.map((u) => [u.id, u.after]));
      return {
        project: {
          ...s.project,
          items: s.project.items.map((i) => {
            const after = byId.get(i.instanceId);
            return after ? { ...i, ...after } : i;
          }),
        },
      };
    }),

  endGesture: (label) => {
    const state = get();
    const base = state.gestureBase;
    if (!base) return;
    // Collision "block": an invalid end state reverts the whole gesture.
    if (state.options.collisionMode === 'block') {
      const moved = diffGesture(base, state.project);
      const anyInvalid = moved.some(({ id }) => {
        const item = state.project.items.find((i) => i.instanceId === id);
        if (!item) return false;
        return !validatePlacement(
          item,
          roomItems(state.project, item.roomId ?? state.project.activeRoomId),
          activeRoom(state.project),
          {
            checkCollisions: true,
            checkRoom: state.options.keepInRoom,
          },
          state.resolvePreset,
        ).valid;
      });
      if (anyInvalid) {
        set({ project: base, gestureBase: null });
        state.toast('warn', 'Move blocked by a collision — reverted.');
        return;
      }
    }
    const patches = diffGesture(base, state.project);
    if (patches.length > 0) {
      history.record({ label, ops: [{ kind: 'update', patches }] });
    }
    set({
      gestureBase: null,
      project: patches.length > 0 ? touch(state.project) : state.project,
      canUndo: history.canUndo,
      canRedo: history.canRedo,
    });
  },

  cancelGesture: () =>
    set((s) => (s.gestureBase ? { project: s.gestureBase, gestureBase: null } : s)),

  setGhost: (ghost) => set({ ghost }),

  commitGhost: () => {
    const state = get();
    const ghost = state.ghost;
    if (!ghost) return;
    if (!ghost.valid) {
      state.toast('warn', 'Cannot place here.');
      return;
    }
    const placement: Parameters<SceneStore['placePreset']>[1] = {
      position: ghost.position,
      yaw: ghost.yaw,
    };
    if (ghost.mountWallId) placement.mountWallId = ghost.mountWallId;
    if (ghost.supportId) placement.supportId = ghost.supportId;
    state.placePreset(ghost.presetId, placement);
    set({ ghost: null });
  },

  copySelection: () => {
    const state = get();
    const items = state.project.items.filter((i) => state.selection.includes(i.instanceId));
    if (items.length === 0) return;
    try {
      localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(items));
      state.toast('info', `Copied ${items.length} item${items.length > 1 ? 's' : ''}.`);
    } catch {
      state.toast('error', 'Clipboard unavailable.');
    }
  },

  paste: () => {
    const state = get();
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(CLIPBOARD_KEY);
    } catch {
      /* storage unavailable */
    }
    if (!raw) return;
    let items: PlacedItem[];
    try {
      items = JSON.parse(raw) as PlacedItem[];
    } catch {
      return;
    }
    if (!Array.isArray(items) || items.length === 0) return;
    // Re-id everything; remap internal support/group references; offset.
    const idMap = new Map<string, string>();
    for (const item of items) idMap.set(item.instanceId, crypto.randomUUID());
    const groupMap = new Map<string, string>();
    const clones = items.map((item) => {
      const clone: PlacedItem = {
        ...item,
        instanceId: idMap.get(item.instanceId)!,
        position: { x: item.position.x + 0.4, y: item.position.y, z: item.position.z + 0.4 },
      };
      if (clone.supportId) {
        const mapped = idMap.get(clone.supportId);
        if (mapped) clone.supportId = mapped;
        else delete clone.supportId;
      }
      if (clone.groupId) {
        if (!groupMap.has(clone.groupId)) groupMap.set(clone.groupId, crypto.randomUUID());
        clone.groupId = groupMap.get(clone.groupId)!;
      }
      return clone;
    });
    state.exec(makeAddCommand('paste', clones));
    set({ selection: clones.map((c) => c.instanceId) });
  },

  loadProjectData: (project) => {
    history.clear();
    set({
      project,
      selection: [],
      selectedWall: null,
      ghost: null,
      gestureBase: null,
      canUndo: false,
      canRedo: false,
    });
  },

  newProject: (name = 'My Room') => {
    history.clear();
    set({
      project: createProject(name),
      selection: [],
      selectedWall: null,
      ghost: null,
      gestureBase: null,
      canUndo: false,
      canRedo: false,
    });
  },

  toast: (kind, text) =>
    set((s) => ({ toasts: [...s.toasts.slice(-4), { id: ++toastSeq, kind, text }] })),

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  movingSetFor: (ids) => {
    const state = get();
    const expanded = new Set(expandSelection(state.project, ids));
    for (const id of ids) {
      for (const dep of dependantsOf(id, state.project.items)) expanded.add(dep.instanceId);
    }
    return [...expanded];
  },
}));

/** Wrap core PositionUpdates into one command. */
function positionCommand(
  label: string,
  project: Project,
  updates: PositionUpdate[],
): Command | null {
  if (updates.length === 0) return null;
  return makeUpdateCommand(label, project, updates);
}

/**
 * Apply a reshaped room polygon and keep the wall selection pointed at the
 * "same" wall — wall indices shift when walls are added/removed/merged, so we
 * re-find the wall whose midpoint is closest to the previously selected one.
 */
function reshape(state: SceneStore, polygon: Vec2[], label: string): void {
  const prevWall =
    state.selectedWall !== null
      ? wallInfo(roomPolygon(activeRoom(state.project)), state.selectedWall)
      : null;
  const cmd = makeReshapeCommand(label, state.project, polygon);
  if (!cmd) {
    state.toast('warn', 'That change would break the room.');
    return;
  }
  state.exec(cmd);
  if (!prevWall) return;
  const newPoly = roomPolygon(activeRoom(useScene.getState().project));
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < newPoly.length; i++) {
    const info = wallInfo(newPoly, i);
    if (!info) continue;
    const d = Math.hypot(info.mid.x - prevWall.mid.x, info.mid.z - prevWall.mid.z);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  useScene.setState({ selectedWall: best });
}

/** Room command that replaces one wall's openings — undoable via the room op. */
function makeOpeningsCommand(
  project: Project,
  wallIndex: number,
  openings: Opening[],
  label: string,
): Command {
  const before = activeRoom(project);
  const walls = before.walls.map((w, i) =>
    i === wallIndex ? { ...w, openings: openings.length > 0 ? openings : undefined } : w,
  );
  const after: RoomConfig = { ...before, walls };
  return { label, ops: [{ kind: 'room', roomId: before.id, before, after }] };
}

/** Candidate centre offsets to try when auto-placing a new opening on a wall. */
function candidateOffsets(length: number, width: number, existingCount: number): number[] {
  const half = width / 2;
  const offsets = [length / 2];
  // Spread subsequent openings across the wall.
  const slots = Math.max(2, existingCount + 2);
  for (let i = 1; i <= slots; i++) offsets.push((length * i) / (slots + 1));
  return offsets.map((o) => Math.min(Math.max(o, half), length - half));
}

/** Shallow diff of gesture-relevant keys between two project snapshots. */
function diffGesture(base: Project, current: Project) {
  const baseById = new Map(base.items.map((i) => [i.instanceId, i]));
  const patches: { id: string; before: Partial<PlacedItem>; after: Partial<PlacedItem> }[] = [];
  for (const item of current.items) {
    const prev = baseById.get(item.instanceId);
    if (!prev || prev === item) continue;
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    let changed = false;
    for (const key of GESTURE_KEYS) {
      const a = prev[key];
      const b = item[key];
      if (JSON.stringify(a) !== JSON.stringify(b)) {
        before[key] = a;
        after[key] = b;
        changed = true;
      }
    }
    if (changed) {
      patches.push({
        id: item.instanceId,
        before: before as Partial<PlacedItem>,
        after: after as Partial<PlacedItem>,
      });
    }
  }
  return patches;
}

/** Test/StrictMode-safe access to the singleton history (not for UI use). */
export function __resetHistoryForTests(): void {
  history.clear();
}

export { applyCommand };
