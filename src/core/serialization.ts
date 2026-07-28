/**
 * Deterministic serialization + versioned migration.
 *
 * - `serializeProject` validates, then emits stable JSON (sorted keys) so
 *   save → load → save is byte-identical.
 * - `deserializeProject` migrates old versions forward (v0 = the original
 *   prototype's save format), validates with zod, and reports warnings for
 *   recoverable issues instead of silently dropping data (defect #6).
 */
import type { PlacedItem, Project } from '@shared/types';
import { SCHEMA_VERSION, projectSchema } from '@shared/schemas';
import { wallsForRect } from './walls';

export type DeserializeResult =
  { ok: true; project: Project; warnings: string[] } | { ok: false; error: string };

/** JSON.stringify with recursively sorted object keys (deterministic output). */
export function stableStringify(value: unknown, space = 2): string {
  return JSON.stringify(sortKeys(value), null, space);
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = sortKeys(v);
    }
    return out;
  }
  return value;
}

export function serializeProject(project: Project): string {
  const candidate: Project = { ...project, schemaVersion: SCHEMA_VERSION };
  const parsed = projectSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new Error(`refusing to serialize an invalid project: ${formatIssues(parsed.error)}`);
  }
  return stableStringify(parsed.data);
}

function formatIssues(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('; ');
}

type Migration = (data: Record<string, unknown>, warnings: string[]) => Record<string, unknown>;

/** migrations[n] takes a version-n document to version n+1. */
const migrations: Record<number, Migration> = {
  0: migrateV0toV1,
  1: migrateV1toV2,
  2: migrateV2toV3,
};

/**
 * v3 introduces multiple rooms: the single `room` becomes `rooms: [room]` with
 * an id/name/origin, `activeRoomId` points at it, and every item is tagged with
 * that room's id.
 */
function migrateV2toV3(data: Record<string, unknown>): Record<string, unknown> {
  const room = (data['room'] ?? {}) as Record<string, unknown>;
  const roomId = crypto.randomUUID();
  const fullRoom = { id: roomId, name: 'Room 1', origin: { x: 0, z: 0 }, ...room };
  const items = Array.isArray(data['items'])
    ? (data['items'] as Record<string, unknown>[]).map((i) => ({ ...i, roomId }))
    : [];
  const rest = { ...data };
  delete rest['room'];
  return { ...rest, rooms: [fullRoom], activeRoomId: roomId, items, schemaVersion: 3 };
}

/**
 * v2 adds optional non-rectangular floor plans (room.cuts / room.floorPlan /
 * wall.inward). Every v1 document is a valid v2 document — plain rectangles —
 * so the migration only stamps the version.
 */
function migrateV1toV2(data: Record<string, unknown>): Record<string, unknown> {
  return { ...data, schemaVersion: 2 };
}

/**
 * v0 = the throwaway prototype's format:
 * { room: {w,d,h}, furniture: [{presetId, position:[x,y,z], rotation:[x,y,z],
 *   scale:[sx,sy,sz], currentDims:{w,d,h}, snapFloor}] }
 */
function migrateV0toV1(data: Record<string, unknown>, warnings: string[]): Record<string, unknown> {
  const now = new Date().toISOString();
  const room = (data['room'] ?? {}) as Record<string, unknown>;
  const width = numberOr(room['w'], 5);
  const depth = numberOr(room['d'], 4);
  const height = numberOr(room['h'], 2.8);
  const furniture = Array.isArray(data['furniture']) ? (data['furniture'] as unknown[]) : [];
  const items: PlacedItem[] = [];
  furniture.forEach((raw, index) => {
    if (raw === null || typeof raw !== 'object') {
      warnings.push(`v0 item #${index} is not an object — skipped`);
      return;
    }
    const f = raw as Record<string, unknown>;
    const presetId = typeof f['presetId'] === 'string' ? f['presetId'] : `unknown-${index}`;
    const pos = arr3(f['position'], [0, 0, 0]);
    const rot = arr3(f['rotation'], [0, 0, 0]);
    const dimsRaw = (f['currentDims'] ?? {}) as Record<string, unknown>;
    const scale = arr3(f['scale'], [1, 1, 1]);
    // The prototype's scale desync bug means currentDims may be stale; the
    // mesh scale was the visual truth, so prefer scale when they disagree.
    const dims = {
      w: Math.max(0.05, numberOr(dimsRaw['w'], scale[0])),
      d: Math.max(0.05, numberOr(dimsRaw['d'], scale[2])),
      h: Math.max(0.05, numberOr(dimsRaw['h'], scale[1])),
    };
    if (
      Math.abs(dims.w - scale[0]) > 1e-6 ||
      Math.abs(dims.h - scale[1]) > 1e-6 ||
      Math.abs(dims.d - scale[2]) > 1e-6
    ) {
      dims.w = Math.max(0.05, scale[0]);
      dims.h = Math.max(0.05, scale[1]);
      dims.d = Math.max(0.05, scale[2]);
      warnings.push(
        `v0 item #${index} (${presetId}): stored dims disagreed with mesh scale — used the visual size`,
      );
    }
    // v0 rotations used three.js default order 'XYZ'; ours is 'YXZ'. Only
    // single-axis rotations translate exactly — flag anything else.
    if ([rot[0], rot[1], rot[2]].filter((r) => Math.abs(r) > 1e-9).length > 1) {
      warnings.push(
        `v0 item #${index} (${presetId}): multi-axis rotation imported approximately (XYZ → YXZ order change)`,
      );
    }
    items.push({
      instanceId: crypto.randomUUID(),
      presetId,
      position: { x: pos[0], y: pos[1], z: pos[2] },
      rotationEuler: { x: rot[0], y: rot[1], z: rot[2] },
      dims,
      snapToFloor: typeof f['snapFloor'] === 'boolean' ? f['snapFloor'] : true,
    });
  });
  return {
    id: crypto.randomUUID(),
    name: 'Imported layout',
    room: { width, depth, height, walls: wallsForRect(width, depth, height), units: 'm' },
    items,
    createdAt: now,
    updatedAt: now,
    schemaVersion: 1,
  };
}

function numberOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function arr3(v: unknown, fallback: [number, number, number]): [number, number, number] {
  if (Array.isArray(v) && v.length >= 3) {
    return [numberOr(v[0], fallback[0]), numberOr(v[1], fallback[1]), numberOr(v[2], fallback[2])];
  }
  return fallback;
}

export function deserializeProject(
  json: string,
  knownPresetIds?: ReadonlySet<string>,
): DeserializeResult {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'File does not contain a project object.' };
  }
  const warnings: string[] = [];
  let doc = data as Record<string, unknown>;
  let version = typeof doc['schemaVersion'] === 'number' ? (doc['schemaVersion'] as number) : 0;
  if (version > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `This file uses schema version ${version}, newer than this app supports (${SCHEMA_VERSION}). Please update the app.`,
    };
  }
  while (version < SCHEMA_VERSION) {
    const migrate = migrations[version];
    if (!migrate) return { ok: false, error: `No migration path from schema version ${version}.` };
    doc = migrate(doc, warnings);
    version = doc['schemaVersion'] as number;
  }
  const parsed = projectSchema.safeParse(doc);
  if (!parsed.success) {
    return { ok: false, error: `Project failed validation: ${formatIssues(parsed.error)}` };
  }
  const project = parsed.data;

  // Referential integrity — repair with warnings, never silently drop items.
  const seen = new Set<string>();
  for (const item of project.items) {
    if (seen.has(item.instanceId)) {
      return { ok: false, error: `Duplicate item id "${item.instanceId}" — file is corrupt.` };
    }
    seen.add(item.instanceId);
  }
  const ids = new Set(project.items.map((i) => i.instanceId));
  const roomIds = new Set(project.rooms.map((r) => r.id));
  const wallIds = new Set(project.rooms.flatMap((r) => r.walls.map((w) => w.id)));
  if (!roomIds.has(project.activeRoomId)) {
    project.activeRoomId = project.rooms[0]!.id;
  }
  for (const item of project.items) {
    if (item.roomId !== undefined && !roomIds.has(item.roomId)) {
      warnings.push(
        `"${item.name ?? item.presetId}" referenced a missing room — moved to the first room.`,
      );
      item.roomId = project.rooms[0]!.id;
    }
    if (item.supportId !== undefined && !ids.has(item.supportId)) {
      warnings.push(
        `"${item.name ?? item.presetId}" referenced a missing support — dropped to the floor.`,
      );
      delete item.supportId;
    }
    if (item.supportId === item.instanceId) {
      warnings.push(`"${item.name ?? item.presetId}" claimed to rest on itself — link removed.`);
      delete item.supportId;
    }
    if (item.mountWallId !== undefined && !wallIds.has(item.mountWallId)) {
      warnings.push(`"${item.name ?? item.presetId}" referenced a missing wall — detached.`);
      delete item.mountWallId;
    }
    if (knownPresetIds && !knownPresetIds.has(item.presetId)) {
      warnings.push(`Unknown furniture type "${item.presetId}" — shown as a generic box.`);
    }
  }
  // Break any support cycles (a→b→a) defensively.
  for (const item of project.items) {
    const visited = new Set<string>([item.instanceId]);
    let current = item.supportId;
    while (current !== undefined) {
      if (visited.has(current)) {
        warnings.push(`Support cycle detected at "${item.name ?? item.presetId}" — link removed.`);
        delete item.supportId;
        break;
      }
      visited.add(current);
      current = project.items.find((i) => i.instanceId === current)?.supportId;
    }
  }
  return { ok: true, project, warnings };
}
