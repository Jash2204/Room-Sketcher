import { beforeEach, describe, expect, it } from 'vitest';
import { clearanceZonesFor, clearanceViolations } from './clearance';
import { makeItem, makePreset, resetTestIds } from './fixtures';
import { makeRectRoom } from './walls';
import type { FurniturePreset } from '@shared/types';

beforeEach(resetTestIds);

const presets = new Map<string, FurniturePreset>([
  [
    'wardrobe',
    makePreset({
      id: 'wardrobe',
      defaultDims: { w: 1.6, d: 0.6, h: 2.1 },
      clearances: { front: 0.9 },
    }),
  ],
  ['bed', makePreset({ id: 'bed', clearances: { sides: 0.7 } })],
  ['box', makePreset({ id: 'box' })],
  ['desk', makePreset({ id: 'desk', canSupport: true })],
  ['tv-wall', makePreset({ id: 'tv-wall', mount: 'wall' })],
]);
const resolve = (id: string) => presets.get(id);

describe('clearance zones', () => {
  it('front zone sits in front of the item (+Z local) and rotates with yaw', () => {
    const wardrobe = makeItem({
      presetId: 'wardrobe',
      dims: { w: 1.6, d: 0.6, h: 2.1 },
      position: { x: 0, y: 1.05, z: 0 },
    });
    const [zone] = clearanceZonesFor(wardrobe, resolve);
    expect(zone!.kind).toBe('front');
    expect(zone!.rect.cz).toBeCloseTo(0.3 + 0.45, 12);
    expect(zone!.rect.halfW).toBeCloseTo(0.8, 12);

    const yawed = { ...wardrobe, rotationEuler: { x: 0, y: Math.PI / 2, z: 0 } };
    const [zoneYawed] = clearanceZonesFor(yawed, resolve);
    // Front now faces +X: local (0, 0.75) → world x = 0.75·sin(90°)
    expect(zoneYawed!.rect.cx).toBeCloseTo(0.75, 12);
    expect(zoneYawed!.rect.cz).toBeCloseTo(0, 12);
  });

  it('side clearances produce left and right zones', () => {
    const bed = makeItem({
      presetId: 'bed',
      dims: { w: 1.5, d: 2, h: 0.55 },
      position: { x: 0, y: 0.275, z: 0 },
    });
    const zones = clearanceZonesFor(bed, resolve);
    expect(zones.map((z) => z.kind)).toEqual(['left', 'right']);
    expect(zones[0]!.rect.cx).toBeCloseTo(-(0.75 + 0.35), 12);
    expect(zones[1]!.rect.cx).toBeCloseTo(0.75 + 0.35, 12);
  });

  it('items without declared clearances produce no zones', () => {
    expect(clearanceZonesFor(makeItem({ presetId: 'box' }), resolve)).toEqual([]);
  });
});

describe('clearance violations', () => {
  const room = makeRectRoom(6, 6, 2.8);

  it('flags an item standing in the walkway', () => {
    const wardrobe = makeItem({
      presetId: 'wardrobe',
      dims: { w: 1.6, d: 0.6, h: 2.1 },
      position: { x: 0, y: 1.05, z: 0 },
    });
    const blocker = makeItem({ presetId: 'box', position: { x: 0, y: 0.5, z: 0.9 } });
    const violations = clearanceViolations([wardrobe, blocker], room, resolve);
    expect(violations).toHaveLength(1);
    expect(violations[0]!.against).toBe(blocker.instanceId);
    // Move the blocker away → clear.
    const moved = { ...blocker, position: { x: 0, y: 0.5, z: 2.5 } };
    expect(clearanceViolations([wardrobe, moved], room, resolve)).toHaveLength(0);
  });

  it('flags a zone squashed against the wall', () => {
    const wardrobe = makeItem({
      presetId: 'wardrobe',
      dims: { w: 1.6, d: 0.6, h: 2.1 },
      position: { x: 0, y: 1.05, z: 2.6 }, // front zone would extend past z=3
    });
    const violations = clearanceViolations([wardrobe], room, resolve);
    expect(violations.some((v) => v.against === 'wall')).toBe(true);
  });

  it('exempts items stacked on the zone owner and wall-mounted items', () => {
    const desk = makeItem({
      presetId: 'desk',
      dims: { w: 1.4, d: 0.7, h: 0.75 },
      position: { x: 0, y: 0.375, z: 0 },
    });
    const deskWithClearance = { ...desk, presetId: 'wardrobe' };
    const lampOnTop = makeItem({
      presetId: 'box',
      dims: { w: 0.2, d: 0.2, h: 0.4 },
      position: { x: 0, y: 0.95, z: 0.8 },
      supportId: deskWithClearance.instanceId,
    });
    const tv = makeItem({
      presetId: 'tv-wall',
      position: { x: 0, y: 1.3, z: 0.85 },
      mountWallId: 'wall-s',
    });
    const violations = clearanceViolations([deskWithClearance, lampOnTop, tv], room, resolve);
    expect(violations).toHaveLength(0);
  });
});
