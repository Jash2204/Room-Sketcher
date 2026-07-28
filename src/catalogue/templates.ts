/**
 * Room starter templates, expressed as native project JSON and loaded through
 * the exact same validated import path as user files (deserializeProject) —
 * so templates continuously exercise import/migration for free.
 */
import type { PlacedItem, Project, RoomCut } from '@shared/types';
import { buildRoomConfig, createProject, deserializeProject, serializeProject } from '@core/index';
import { FURNITURE_PRESETS } from './presets';
import type { DeserializeResult } from '@core/index';

export interface RoomTemplate {
  id: string;
  name: string;
  description: string;
  /** Native project JSON (v-current). */
  json: string;
}

const D2R = Math.PI / 180;

function item(
  presetId: string,
  x: number,
  z: number,
  yawDeg = 0,
  extra: Partial<PlacedItem> = {},
): PlacedItem {
  const preset = FURNITURE_PRESETS.find((p) => p.id === presetId);
  if (!preset) throw new Error(`template references unknown preset ${presetId}`);
  const dims = { ...preset.defaultDims };
  return {
    instanceId: crypto.randomUUID(),
    presetId,
    position: { x, y: dims.h / 2, z },
    rotationEuler: { x: 0, y: yawDeg * D2R, z: 0 },
    dims,
    snapToFloor: preset.mount !== 'wall',
    ...extra,
  };
}

function project(
  name: string,
  w: number,
  d: number,
  h: number,
  items: PlacedItem[],
  cuts: RoomCut[] = [],
): string {
  const base = createProject(name, { width: w, depth: d, height: h });
  const first = base.rooms[0]!;
  const room =
    cuts.length > 0
      ? {
          ...buildRoomConfig(w, d, h, 'm', cuts),
          id: first.id,
          name: first.name,
          origin: first.origin,
        }
      : first;
  const p: Project = {
    ...base,
    rooms: [room],
    items: items.map((i) => ({ ...i, roomId: first.id })),
  };
  return serializeProject(p);
}

const cut = (corner: RoomCut['corner'], width: number, depth: number): RoomCut => ({
  id: crypto.randomUUID(),
  corner,
  width,
  depth,
});

function buildLivingRoom(): string {
  const rug = item('rug', 0, 0.55, 0, { position: { x: 0, y: 0.01, z: 0.55 } });
  const coffee = item('coffee-table', 0, 0.55, 0, {
    supportId: rug.instanceId,
    position: { x: 0, y: 0.02 + 0.225, z: 0.55 },
  });
  return project('Living Room', 5, 4, 2.8, [
    item('sofa-3seat', 0, 1.55, 180),
    rug,
    coffee,
    item('tv-unit', 0, -1.8, 0),
    item('tv-wall', 0, -1.96, 0, {
      mountWallId: 'wall-n',
      mountHeight: 1.1,
      position: { x: 0, y: 1.45, z: -1.96 },
    }),
    item('bookshelf', 2.35, 0.8, -90),
    item('plant-pot', 2.1, -1.5, 0),
    item('armchair', -1.8, 0.9, 120),
  ]);
}

function buildHomeOffice(): string {
  const desk = item('desk', 0, -1.15, 0);
  return project('Home Office', 3.5, 3, 2.8, [
    desk,
    item('desk-chair', 0, -0.35, 180),
    item('table-lamp', 0.5, -1.15, 0, {
      supportId: desk.instanceId,
      position: { x: 0.5, y: 0.75 + 0.225, z: -1.15 },
    }),
    item('bookshelf', -1.6, 0.3, 90),
    item('floor-lamp', 1.4, 1.1, 0),
    item('shelf-wall', 1.0, -1.375, 0, {
      mountWallId: 'wall-n',
      mountHeight: 1.4,
      position: { x: 1.0, y: 1.4 + 0.025, z: -1.375 },
    }),
  ]);
}

let cache: RoomTemplate[] | null = null;

export function getTemplates(): RoomTemplate[] {
  cache ??= buildTemplates();
  return cache;
}

function buildTemplates(): RoomTemplate[] {
  return [
    {
      id: 'empty-bedroom',
      name: 'Empty Bedroom',
      description: '3.5 × 3 m blank bedroom shell',
      json: project('Bedroom', 3.5, 3, 2.5, []),
    },
    {
      id: 'living-room',
      name: 'Furnished Living Room',
      description: 'Sofa, TV wall, rug with stacked coffee table',
      json: buildLivingRoom(),
    },
    {
      id: 'home-office',
      name: 'Home Office',
      description: 'Desk with lamp, shelving, reading corner',
      json: buildHomeOffice(),
    },
    // From the measured floor plans ("room measurements.pdf"), cm → m.
    // Door/window positions become wall openings in a later milestone.
    {
      id: 'main-bedroom-plan',
      name: 'Main Bedroom (measured)',
      description: 'L-shape: 2.86 × 4.26 m with a 0.61 × 2.13 m corner notch',
      json: project('Main Bedroom', 2.86, 4.26, 2.5, [], [cut('ne', 0.61, 2.13)]),
    },
    {
      id: 'jash-room-plan',
      name: "Jash's Room (measured)",
      description: 'Staircase shape: storage closet + entry step cut from one corner',
      json: project(
        "Jash's Room",
        2.86,
        4.26,
        2.5,
        [],
        [cut('nw', 1.27, 1.03), cut('nw', 0.51, 2.13)],
      ),
    },
  ];
}

/** Load a template through the standard validated import path. */
export function loadTemplate(template: RoomTemplate): DeserializeResult {
  return deserializeProject(template.json, new Set(FURNITURE_PRESETS.map((p) => p.id)));
}
