/**
 * Command-pattern undo/redo (prototype defects #1 and #9 fixed by design).
 *
 * Every user mutation is a Command made of data-only SceneOps. The inverse of
 * each op is captured BEFORE it is applied (adds store the created items,
 * removes store full snapshots, updates store before/after partials), so undo
 * is mechanical and per-command memory is O(change), not O(scene).
 *
 * Gesture coalescing: continuous gestures (gizmo drag, scrub) mutate working
 * state transiently; when the gesture ends the caller builds ONE update
 * command from {state at gesture start} → {state now} and records it with
 * `record()` (the change is already on screen, so it must not be re-applied).
 */
import type { PlacedItem, Project, RoomConfig } from '@shared/types';

export interface ItemPatch {
  id: string;
  before: Partial<PlacedItem>;
  after: Partial<PlacedItem>;
}

export type SceneOp =
  | { kind: 'add'; items: PlacedItem[] }
  | { kind: 'remove'; items: PlacedItem[] }
  | { kind: 'update'; patches: ItemPatch[] }
  | { kind: 'room'; roomId: string; before: RoomConfig; after: RoomConfig }
  | { kind: 'rename'; before: string; after: string }
  | { kind: 'add-room'; room: RoomConfig; activeBefore: string; activeAfter: string }
  | { kind: 'remove-room'; room: RoomConfig; activeBefore: string; activeAfter: string };

export interface Command {
  label: string;
  ops: SceneOp[];
}

function applyOp(project: Project, op: SceneOp): Project {
  switch (op.kind) {
    case 'add':
      return { ...project, items: [...project.items, ...op.items.map((i) => ({ ...i }))] };
    case 'remove': {
      const ids = new Set(op.items.map((i) => i.instanceId));
      return { ...project, items: project.items.filter((i) => !ids.has(i.instanceId)) };
    }
    case 'update': {
      const byId = new Map(op.patches.map((p) => [p.id, p.after]));
      return {
        ...project,
        items: project.items.map((i) => {
          const after = byId.get(i.instanceId);
          return after ? { ...i, ...after } : i;
        }),
      };
    }
    case 'room':
      return {
        ...project,
        rooms: project.rooms.map((r) => (r.id === op.roomId ? op.after : r)),
      };
    case 'rename':
      return { ...project, name: op.after };
    case 'add-room':
      return { ...project, rooms: [...project.rooms, op.room], activeRoomId: op.activeAfter };
    case 'remove-room':
      return {
        ...project,
        rooms: project.rooms.filter((r) => r.id !== op.room.id),
        activeRoomId: op.activeAfter,
      };
  }
}

function invertOp(op: SceneOp): SceneOp {
  switch (op.kind) {
    case 'add':
      return { kind: 'remove', items: op.items };
    case 'remove':
      return { kind: 'add', items: op.items };
    case 'update':
      return {
        kind: 'update',
        patches: op.patches.map((p) => ({ id: p.id, before: p.after, after: p.before })),
      };
    case 'room':
      return { kind: 'room', roomId: op.roomId, before: op.after, after: op.before };
    case 'rename':
      return { kind: 'rename', before: op.after, after: op.before };
    case 'add-room':
      return {
        kind: 'remove-room',
        room: op.room,
        activeBefore: op.activeAfter,
        activeAfter: op.activeBefore,
      };
    case 'remove-room':
      return {
        kind: 'add-room',
        room: op.room,
        activeBefore: op.activeAfter,
        activeAfter: op.activeBefore,
      };
  }
}

export function applyCommand(project: Project, cmd: Command): Project {
  return cmd.ops.reduce(applyOp, project);
}

export function invertCommand(cmd: Command): Command {
  return { label: `undo ${cmd.label}`, ops: [...cmd.ops].reverse().map(invertOp) };
}

/** Build the before-partial for an update by picking the after-keys from the current item. */
export function captureBefore(item: PlacedItem, after: Partial<PlacedItem>): Partial<PlacedItem> {
  const before: Record<string, unknown> = {};
  for (const key of Object.keys(after)) {
    before[key] = (item as unknown as Record<string, unknown>)[key];
  }
  return before as Partial<PlacedItem>;
}

/** Convenience: one update command over many items. */
export function makeUpdateCommand(
  label: string,
  project: Project,
  updates: { id: string; after: Partial<PlacedItem> }[],
): Command | null {
  const patches: ItemPatch[] = [];
  for (const u of updates) {
    const item = project.items.find((i) => i.instanceId === u.id);
    if (!item) continue;
    patches.push({ id: u.id, before: captureBefore(item, u.after), after: u.after });
  }
  if (patches.length === 0) return null;
  return { label, ops: [{ kind: 'update', patches }] };
}

export class CommandHistory {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  constructor(private readonly limit = 200) {}

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Apply the command to the project and push it onto the history. */
  execute(project: Project, cmd: Command): Project {
    const next = applyCommand(project, cmd);
    this.record(cmd);
    return next;
  }

  /** Push a command whose effect is ALREADY in the current state (gesture end). */
  record(cmd: Command): void {
    this.undoStack.push(cmd);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(project: Project): Project {
    const cmd = this.undoStack.pop();
    if (!cmd) return project;
    this.redoStack.push(cmd);
    return applyCommand(project, invertCommand(cmd));
  }

  redo(project: Project): Project {
    const cmd = this.redoStack.pop();
    if (!cmd) return project;
    this.undoStack.push(cmd);
    return applyCommand(project, cmd);
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
