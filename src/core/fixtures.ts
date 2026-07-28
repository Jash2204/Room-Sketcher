/** Test fixtures (imported only by *.test.ts files — not part of the public API). */
import type { FurniturePreset, PlacedItem, Project } from '@shared/types';
import { makeRectRoom } from './walls';

let counter = 0;

/** Deterministic UUID-shaped ids for reproducible tests. */
export function testId(): string {
  counter += 1;
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`;
}

export function resetTestIds(): void {
  counter = 0;
}

export function makeItem(overrides: Partial<PlacedItem> = {}): PlacedItem {
  return {
    instanceId: testId(),
    presetId: 'test-box',
    position: { x: 0, y: 0.5, z: 0 },
    rotationEuler: { x: 0, y: 0, z: 0 },
    dims: { w: 1, d: 1, h: 1 },
    snapToFloor: true,
    ...overrides,
  };
}

export function makeProject(items: PlacedItem[] = [], overrides: Partial<Project> = {}): Project {
  const room = { ...makeRectRoom(6, 6, 2.8), id: 'room-1', name: 'Room 1', origin: { x: 0, z: 0 } };
  return {
    id: testId(),
    name: 'Test project',
    rooms: [room],
    activeRoomId: room.id,
    items: items.map((i) => (i.roomId ? i : { ...i, roomId: room.id })),
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    schemaVersion: 3,
    ...overrides,
  };
}

export function makePreset(overrides: Partial<FurniturePreset> = {}): FurniturePreset {
  return {
    id: 'test-box',
    name: 'Test Box',
    category: 'storage',
    mount: 'floor',
    defaultDims: { w: 1, d: 1, h: 1 },
    ...overrides,
  };
}
