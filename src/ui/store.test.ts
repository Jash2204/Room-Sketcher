/**
 * Store integration tests: the critical interaction flows end-to-end at the
 * state level (no browser/GPU needed thanks to the /core boundary).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  allWalls,
  billOfMaterials,
  deserializeProject,
  roomPolygon,
  serializeProject,
} from '@core/index';
import { FURNITURE_PRESETS } from '@catalogue/presets';
import { __resetHistoryForTests, useScene } from './store';

beforeEach(() => {
  __resetHistoryForTests();
  useScene.getState().newProject('Test');
  useScene.getState().setOptions({
    gridSnap: 0,
    angleSnapDeg: 0,
    collisionMode: 'warn',
    keepInRoom: true,
    edgeSnap: false,
  });
});

const state = () => useScene.getState();

describe('place → transform → edit dims → save → reload → identical scene', () => {
  it('reproduces the scene exactly after a full editing session', () => {
    // place
    state().placePreset('sofa-3seat', { position: { x: 0, y: 0.425, z: 0 }, yaw: 0 });
    const id = state().project.items[0]!.instanceId;

    // transform via a coalesced gesture (like a gizmo drag)
    state().beginGesture();
    for (let i = 1; i <= 10; i++) {
      state().transient([{ id, after: { position: { x: i * 0.1, y: 0.425, z: -0.5 } } }]);
    }
    state().endGesture('move');

    // typed dims edit (single command, clamped by /core)
    state().setItemDims(id, { w: 2.0, d: 0.9, h: 0.85 }, 'resize');

    // typed rotation edit
    state().setItemProps(id, { rotationEuler: { x: 0, y: Math.PI / 4, z: 0 } }, 'rotate');

    const before = state().project;
    const json = serializeProject(before);
    const result = deserializeProject(json, new Set(FURNITURE_PRESETS.map((p) => p.id)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toEqual([]);
    expect(result.project).toEqual(before); // deep equality — the whole scene
    expect(serializeProject(result.project)).toBe(json); // byte-identical resave
  });
});

describe('undo/redo through the store', () => {
  it('a 10-step drag gesture is exactly one undo entry', () => {
    state().placePreset('desk', { position: { x: 0, y: 0.375, z: 0 }, yaw: 0 });
    const id = state().project.items[0]!.instanceId;
    state().beginGesture();
    for (let i = 1; i <= 10; i++) {
      state().transient([{ id, after: { position: { x: i * 0.2, y: 0.375, z: 0 } } }]);
    }
    state().endGesture('move');
    expect(state().project.items[0]!.position.x).toBeCloseTo(2.0, 10);

    state().undo(); // undoes the WHOLE drag
    expect(state().project.items[0]!.position.x).toBe(0);
    state().undo(); // undoes the placement
    expect(state().project.items).toHaveLength(0);
    state().redo();
    state().redo();
    expect(state().project.items[0]!.position.x).toBeCloseTo(2.0, 10);
  });

  it('deleting a selection is undoable and restores selection targets', () => {
    state().placePreset('armchair', { position: { x: 1, y: 0.425, z: 1 }, yaw: 0 });
    const id = state().project.items[0]!.instanceId;
    state().select([id]);
    state().removeSelection();
    expect(state().project.items).toHaveLength(0);
    state().undo();
    expect(state().project.items[0]!.instanceId).toBe(id);
  });
});

describe('collision block mode', () => {
  it('reverts a gesture that ends inside another item', () => {
    state().placePreset('wardrobe', { position: { x: 0, y: 1.05, z: 0 }, yaw: 0 });
    state().placePreset('dresser', { position: { x: 2, y: 0.45, z: 0 }, yaw: 0 });
    state().setOptions({ collisionMode: 'block' });
    const dresser = state().project.items[1]!;
    state().beginGesture();
    state().transient([{ id: dresser.instanceId, after: { position: { x: 0.1, y: 0.45, z: 0 } } }]);
    state().endGesture('move');
    // reverted to the pre-gesture position, with a warning toast
    expect(state().project.items[1]!.position.x).toBe(2);
    expect(state().toasts.some((t) => t.kind === 'warn')).toBe(true);
  });

  it('blocks placing a preset inside another item', () => {
    state().setOptions({ collisionMode: 'block' });
    state().placePreset('wardrobe', { position: { x: 0, y: 1.05, z: 0 }, yaw: 0 });
    state().placePreset('wardrobe', { position: { x: 0.1, y: 1.05, z: 0 }, yaw: 0 });
    expect(state().project.items).toHaveLength(1);
  });
});

describe('grouping and duplication', () => {
  it('groups select together and duplicate remaps group ids', () => {
    state().placePreset('dining-table', { position: { x: 0, y: 0.375, z: 0 }, yaw: 0 });
    state().placePreset('dining-chair', { position: { x: 0, y: 0.45, z: 1 }, yaw: 0 });
    const [table, chair] = state().project.items;
    state().select([table!.instanceId, chair!.instanceId], true);
    state().groupSelection();
    const groupId = state().project.items[0]!.groupId;
    expect(groupId).toBeDefined();
    expect(state().project.items[1]!.groupId).toBe(groupId);

    // clicking one member selects the whole group
    state().clearSelection();
    state().select([table!.instanceId]);
    expect(state().selection).toHaveLength(2);

    state().duplicateSelection();
    expect(state().project.items).toHaveLength(4);
    const cloneGroup = state().project.items[2]!.groupId;
    expect(cloneGroup).toBeDefined();
    expect(cloneGroup).not.toBe(groupId);
    expect(state().project.items[3]!.groupId).toBe(cloneGroup);
  });
});

describe('per-item configuration (colour + name)', () => {
  it('recolour and rename are undoable and survive save/reload', () => {
    state().placePreset('sofa-3seat', { position: { x: 0, y: 0.425, z: 0 }, yaw: 0 });
    const id = state().project.items[0]!.instanceId;

    state().setItemProps(id, { color: '#ff8800' }, 'recolour');
    state().setItemProps(id, { name: 'Reading sofa' }, 'rename');
    expect(state().project.items[0]!.color).toBe('#ff8800');
    expect(state().project.items[0]!.name).toBe('Reading sofa');

    // Round-trips through save/load.
    const json = serializeProject(state().project);
    const result = deserializeProject(json, new Set(FURNITURE_PRESETS.map((p) => p.id)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project).toEqual(state().project);

    // Undo removes the name, then the colour.
    state().undo();
    expect(state().project.items[0]!.name).toBeUndefined();
    expect(state().project.items[0]!.color).toBe('#ff8800');
    state().undo();
    expect(state().project.items[0]!.color).toBeUndefined();
  });

  it('a custom colour lands in the BOM name/dims aggregation unchanged', () => {
    state().placePreset('armchair', { position: { x: 0, y: 0.425, z: 0 }, yaw: 0 });
    const id = state().project.items[0]!.instanceId;
    state().setItemProps(id, { name: 'Blue chair', color: '#3355ff' }, 'config');
    const rows = billOfMaterials(state().project.items, state().resolvePreset);
    expect(rows[0]!.name).toBe('Blue chair');
    expect(rows[0]!.count).toBe(1);
  });
});

describe('multiple rooms', () => {
  it('adds a room, makes it active, and places furniture into the active room', () => {
    expect(state().project.rooms).toHaveLength(1);
    const room1 = state().project.rooms[0]!.id;
    state().addRoom();
    expect(state().project.rooms).toHaveLength(2);
    const room2 = state().project.activeRoomId;
    expect(room2).not.toBe(room1);

    state().placePreset('armchair', { position: { x: 0, y: 0.425, z: 0 }, yaw: 0 });
    expect(state().project.items).toHaveLength(1);
    expect(state().project.items[0]!.roomId).toBe(room2);

    // Switching back to room 1 shows it has no items.
    state().setActiveRoom(room1);
    expect(state().project.activeRoomId).toBe(room1);
  });

  it('a new room is offset in world space so rooms do not overlap', () => {
    const w1 = state().project.rooms[0]!.width;
    state().addRoom();
    const r2 = state().project.rooms[1]!;
    expect(r2.origin.x).toBeGreaterThan(w1 / 2); // placed to the right
  });

  it('remove room deletes its furniture and is undoable; the last room cannot be removed', () => {
    state().addRoom();
    const room2 = state().project.activeRoomId;
    state().placePreset('desk', { position: { x: 0, y: 0.375, z: 0 }, yaw: 0 });
    expect(state().project.items).toHaveLength(1);

    state().removeRoom(room2);
    expect(state().project.rooms).toHaveLength(1);
    expect(state().project.items).toHaveLength(0); // its furniture went too

    state().undo(); // restores room + furniture
    expect(state().project.rooms).toHaveLength(2);
    expect(state().project.items).toHaveLength(1);

    // Cannot remove the only room.
    const only = state().project.rooms[0]!.id;
    state().removeRoom(room2);
    state().removeRoom(only);
    expect(state().project.rooms.length).toBeGreaterThanOrEqual(1);
  });

  it('duplicate room copies its furniture with fresh ids into the new room', () => {
    state().placePreset('sofa-3seat', { position: { x: 0, y: 0.425, z: 0 }, yaw: 0 });
    const room1 = state().project.rooms[0]!.id;
    state().duplicateRoom(room1);
    expect(state().project.rooms).toHaveLength(2);
    expect(state().project.items).toHaveLength(2);
    const [a, b] = state().project.items;
    expect(a!.instanceId).not.toBe(b!.instanceId);
    expect(a!.roomId).not.toBe(b!.roomId);
  });

  it('a two-room project round-trips through save/load exactly', () => {
    state().placePreset('armchair', { position: { x: 0, y: 0.425, z: 0 }, yaw: 0 });
    state().addRoom();
    state().placePreset('bookshelf', { position: { x: 0, y: 0.9, z: -1.8 }, yaw: 0 });
    state().renameRoom(state().project.activeRoomId, 'Study');

    const json = serializeProject(state().project);
    const result = deserializeProject(json, new Set(FURNITURE_PRESETS.map((p) => p.id)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project).toEqual(state().project);
    expect(result.project.rooms).toHaveLength(2);
  });
});

describe('doors & windows', () => {
  it('adds a door and a window to a wall, undoable, surviving save/reload', () => {
    state().addOpening(0, 'door');
    state().addOpening(0, 'window');
    const wall0 = () => state().project.rooms[0]!.walls[0]!;
    expect(wall0().openings?.length).toBe(2);
    expect(
      wall0()
        .openings!.map((o) => o.kind)
        .sort(),
    ).toEqual(['door', 'window']);

    const json = serializeProject(state().project);
    const result = deserializeProject(json, new Set(FURNITURE_PRESETS.map((p) => p.id)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project).toEqual(state().project);

    state().undo(); // removes the window
    expect(wall0().openings?.length).toBe(1);
    state().undo(); // removes the door
    expect(wall0().openings ?? []).toHaveLength(0);
  });

  it('editing an opening clamps it to the wall and removal works', () => {
    state().addOpening(0, 'door');
    const wall0 = () => state().project.rooms[0]!.walls[0]!;
    const id = wall0().openings![0]!.id;
    state().updateOpening(0, id, { width: 99 }); // absurd width → clamped
    expect(wall0().openings![0]!.width).toBeLessThanOrEqual(state().project.rooms[0]!.width + 1e-6);
    state().removeOpening(0, id);
    expect(wall0().openings ?? []).toHaveLength(0);
  });

  it('a door survives a wall move (carried by nearest-wall matching)', () => {
    state().addOpening(0, 'door');
    expect(state().project.rooms[0]!.walls[0]!.openings?.length).toBe(1);
    // Grow the room via a wall move; the door should be carried over.
    const poly = roomPolygon(state().project.rooms[0]!);
    const north = allWalls(poly).find((w) => w.orientation === 'h' && w.position < 0)!;
    state().nudgeWall(north.index, -0.5);
    const anyDoor = state().project.rooms[0]!.walls.some((w) =>
      (w.openings ?? []).some((o) => o.kind === 'door'),
    );
    expect(anyDoor).toBe(true);
  });
});

describe('wall editor', () => {
  it('moves a wall, growing the room, and is undoable', () => {
    const before = state().project.rooms[0]!;
    expect(before.width).toBe(5);
    const poly = roomPolygon(before);
    const east = allWalls(poly).find((w) => w.orientation === 'v' && w.position > 0)!;
    state().selectWall(east.index);
    state().nudgeWall(east.index, 1); // push east wall out 1 m
    expect(state().project.rooms[0]!.width).toBeCloseTo(6, 6);
    state().undo();
    expect(state().project.rooms[0]!.width).toBeCloseTo(5, 6);
    state().redo();
    expect(state().project.rooms[0]!.width).toBeCloseTo(6, 6);
  });

  it('adds a jog (4 walls) then removes it', () => {
    const poly = roomPolygon(state().project.rooms[0]!);
    const north = allWalls(poly).find((w) => w.orientation === 'h' && w.position < 0)!;
    state().addWallNiche(north.index, 'out');
    expect(state().project.rooms[0]!.floorPlan).toHaveLength(8);
    expect(state().project.rooms[0]!.walls).toHaveLength(8);

    // Find a wall of the new jog and remove it.
    const poly2 = roomPolygon(state().project.rooms[0]!);
    const face = allWalls(poly2).find((w) => w.orientation === 'h' && w.position < -2)!;
    state().removeWallNiche(face.index);
    expect(state().project.rooms[0]!.floorPlan).toBeUndefined(); // back to a rectangle
  });

  it('re-flushes a wall-mounted item onto its nearest wall after reshape, and survives save/reload', () => {
    // Place a wall TV on the north wall, then grow the room via that wall.
    state().placePreset('tv-wall', {
      position: { x: 0, y: 1.35, z: -1.96 },
      yaw: 0,
      mountWallId: 'wall-n',
    });
    const tvId = state().project.items[0]!.instanceId;
    const poly = roomPolygon(state().project.rooms[0]!);
    const north = allWalls(poly).find((w) => w.orientation === 'h' && w.position < 0)!;
    // Grow: north wall coordinate more negative (rectangle re-centres, depth ↑).
    state().nudgeWall(north.index, -0.5);
    expect(state().project.rooms[0]!.depth).toBeCloseTo(4.5, 6);
    const tv = state().project.items.find((i) => i.instanceId === tvId)!;
    expect(tv.mountWallId).toBeDefined();
    // TV re-flushed to the north wall's new position (z = -2.25 + half depth).
    expect(tv.position.z).toBeLessThan(-2.1);

    const json = serializeProject(state().project);
    const result = deserializeProject(json, new Set(FURNITURE_PRESETS.map((p) => p.id)));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project).toEqual(state().project);
  });
});

describe('room resize', () => {
  it('is undoable and keeps wall-mounted items flush', () => {
    state().placePreset('tv-wall', {
      position: { x: 0, y: 1.35, z: -1.96 },
      yaw: 0,
      mountWallId: 'wall-n',
    });
    state().setItemProps(
      state().project.items[0]!.instanceId,
      { mountHeight: 1.0 },
      'mount height',
    );
    state().setRoom({ depth: 6 });
    const tv = state().project.items[0]!;
    expect(state().project.rooms[0]!.depth).toBe(6);
    expect(tv.position.z).toBeCloseTo(-3 + 0.04, 10);
    state().undo();
    expect(state().project.rooms[0]!.depth).toBe(4);
  });
});
