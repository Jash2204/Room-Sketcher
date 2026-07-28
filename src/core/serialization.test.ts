import { beforeEach, describe, expect, it } from 'vitest';
import { deserializeProject, serializeProject, stableStringify } from './serialization';
import { SCHEMA_VERSION } from '@shared/schemas';
import { makeItem, makeProject, resetTestIds } from './fixtures';

beforeEach(resetTestIds);

describe('deterministic serialization', () => {
  it('save → load → save is byte-identical', () => {
    const project = makeProject([
      makeItem({ rotationEuler: { x: 0.1, y: -1.2345678901234, z: 2.999 } }),
      makeItem({ supportId: undefined, name: 'Named "thing"' }),
    ]);
    const first = serializeProject(project);
    const loaded = deserializeProject(first);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const second = serializeProject(loaded.project);
    expect(second).toBe(first);
  });

  it('stableStringify sorts keys regardless of insertion order', () => {
    expect(stableStringify({ b: 1, a: { z: 1, y: 2 } }, 0)).toBe(
      JSON.stringify({ a: { y: 2, z: 1 }, b: 1 }),
    );
  });

  it('round-trips rotation and dims exactly (float-lossless)', () => {
    const item = makeItem({
      rotationEuler: { x: Math.PI / 7, y: -Math.PI / 3, z: 0.123456789012345 },
      dims: { w: 1.23456789, d: 0.987654321, h: 2.13 },
    });
    const json = serializeProject(makeProject([item]));
    const loaded = deserializeProject(json);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.project.items[0]!.rotationEuler).toEqual(item.rotationEuler);
    expect(loaded.project.items[0]!.dims).toEqual(item.dims);
  });

  it('refuses to serialize an invalid project', () => {
    const bad = makeProject([makeItem({ dims: { w: NaN as number, d: 1, h: 1 } })]);
    expect(() => serializeProject(bad)).toThrow(/refusing to serialize/);
  });
});

describe('v0 (prototype) migration', () => {
  const v0 = {
    room: { w: 5, d: 4, h: 2.8 },
    furniture: [
      {
        presetId: 'sofa',
        position: [1, 0.425, -0.5],
        rotation: [0, Math.PI / 2, 0],
        scale: [2.2, 0.85, 0.9],
        currentDims: { w: 2.2, d: 0.9, h: 0.85 },
        snapFloor: true,
      },
      {
        presetId: 'desk',
        position: [0, 0.375, 1],
        rotation: [0, 0, 0],
        scale: [1.6, 0.75, 0.7], // desync: user scaled via gizmo, dims stale
        currentDims: { w: 1.4, d: 0.7, h: 0.75 },
        snapFloor: true,
      },
    ],
  };

  it('imports the prototype save format with a full upgrade to the current schema', () => {
    const result = deserializeProject(JSON.stringify(v0));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.schemaVersion).toBe(SCHEMA_VERSION);
    expect(result.project.rooms[0]!.width).toBe(5);
    expect(result.project.rooms[0]!.walls).toHaveLength(4);
    expect(result.project.items).toHaveLength(2);
    const sofa = result.project.items[0]!;
    expect(sofa.dims).toEqual({ w: 2.2, d: 0.9, h: 0.85 });
    expect(sofa.rotationEuler.y).toBeCloseTo(Math.PI / 2, 12);
  });

  it('resolves the prototype scale/dims desync in favour of the visual size, with a warning', () => {
    const result = deserializeProject(JSON.stringify(v0));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const desk = result.project.items[1]!;
    expect(desk.dims).toEqual({ w: 1.6, d: 0.7, h: 0.75 });
    expect(result.warnings.some((w) => w.includes('desk') && w.includes('visual size'))).toBe(true);
  });
});

describe('v1/v2 → v3 migration', () => {
  it('loads a genuine v1 file (single `room`, no floorPlan, un-roomed items) into rooms[]', () => {
    // A real v1 document: one `room`, items without roomId, schemaVersion 1.
    const v1 = {
      id: crypto.randomUUID(),
      name: 'Old project',
      room: {
        width: 5,
        depth: 4,
        height: 2.8,
        units: 'm',
        walls: [
          {
            id: 'wall-n',
            from: { x: -2.5, z: -2 },
            to: { x: 2.5, z: -2 },
            height: 2.8,
            thickness: 0.1,
          },
          {
            id: 'wall-e',
            from: { x: 2.5, z: -2 },
            to: { x: 2.5, z: 2 },
            height: 2.8,
            thickness: 0.1,
          },
          {
            id: 'wall-s',
            from: { x: 2.5, z: 2 },
            to: { x: -2.5, z: 2 },
            height: 2.8,
            thickness: 0.1,
          },
          {
            id: 'wall-w',
            from: { x: -2.5, z: 2 },
            to: { x: -2.5, z: -2 },
            height: 2.8,
            thickness: 0.1,
          },
        ],
      },
      items: [
        {
          instanceId: crypto.randomUUID(),
          presetId: 'test-box',
          position: { x: 0, y: 0.5, z: 0 },
          rotationEuler: { x: 0, y: 0, z: 0 },
          dims: { w: 1, d: 1, h: 1 },
          snapToFloor: true,
        },
      ],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      schemaVersion: 1,
    };
    const result = deserializeProject(JSON.stringify(v1));
    expect(result.ok, result.ok ? '' : result.error).toBe(true);
    if (!result.ok) return;
    expect(result.project.schemaVersion).toBe(SCHEMA_VERSION);
    expect(result.project.rooms).toHaveLength(1);
    expect(result.project.rooms[0]!.floorPlan).toBeUndefined();
    expect(result.project.activeRoomId).toBe(result.project.rooms[0]!.id);
    // Items get tagged with the room's id.
    expect(result.project.items).toHaveLength(1);
    expect(result.project.items[0]!.roomId).toBe(result.project.rooms[0]!.id);
  });
});

describe('validation and repair on load', () => {
  it('rejects non-JSON and non-object files with readable errors', () => {
    expect(deserializeProject('not json {')).toEqual({
      ok: false,
      error: 'File is not valid JSON.',
    });
    expect(deserializeProject('[1,2,3]').ok).toBe(false);
  });

  it('rejects files from a newer schema version', () => {
    const result = deserializeProject(JSON.stringify({ schemaVersion: 999 }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('newer');
  });

  it('warns about unknown presets but KEEPS the items (defect #6)', () => {
    const project = makeProject([makeItem({ presetId: 'discontinued-sofa' })]);
    const result = deserializeProject(serializeProject(project), new Set(['test-box']));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.items).toHaveLength(1);
    expect(result.warnings.some((w) => w.includes('discontinued-sofa'))).toBe(true);
  });

  it('repairs dangling support references with a warning', () => {
    const orphan = makeItem({ supportId: '11111111-1111-4111-8111-111111111111' });
    const result = deserializeProject(serializeProject(makeProject([orphan])));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.project.items[0]!.supportId).toBeUndefined();
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('breaks support cycles', () => {
    const a = makeItem();
    const b = makeItem();
    a.supportId = b.instanceId;
    b.supportId = a.instanceId;
    const project = makeProject([a, b]);
    const json = JSON.stringify(JSON.parse(serializeProject(project)));
    const result = deserializeProject(json);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const supports = result.project.items.map((i) => i.supportId);
    expect(supports.filter((s) => s !== undefined).length).toBeLessThan(2);
    expect(result.warnings.some((w) => w.includes('cycle'))).toBe(true);
  });

  it('rejects duplicate instance ids as corrupt', () => {
    const item = makeItem();
    const raw = JSON.parse(serializeProject(makeProject([item])));
    raw.items.push(raw.items[0]);
    const result = deserializeProject(JSON.stringify(raw));
    expect(result.ok).toBe(false);
  });
});
