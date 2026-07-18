import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildRoomConfig,
  polygonFromCuts,
  polygonArea,
  pointInPolygon,
  polygonContainsQuad,
  wallsForPolygon,
} from './roomPlan';
import { inwardNormal, nearestWall, snapToWallPlacement } from './walls';
import { outsideRoom } from './collision';
import { roomStats } from './stats';
import { makeItem, resetTestIds } from './fixtures';
import type { RoomCut } from '@shared/types';

beforeEach(resetTestIds);

const cut = (corner: RoomCut['corner'], width: number, depth: number, id = 'c'): RoomCut => ({
  id: `${id}-${corner}-${width}x${depth}`,
  corner,
  width,
  depth,
});

/** The measured main bedroom: 2.86 × 4.26 m, NE notch 0.61 × 2.13 m. */
const bedroomCuts = [cut('ne', 0.61, 2.13)];
/** The measured Jash room: two NW cuts (closet 1.27 × 1.03 + step 0.51 × 2.13). */
const jashCuts = [cut('nw', 1.27, 1.03, 'a'), cut('nw', 0.51, 2.13, 'b')];

describe('polygonFromCuts', () => {
  it('returns null for a plain rectangle', () => {
    expect(polygonFromCuts(4, 3, [])).toBeNull();
  });

  it('traces the measured main bedroom into a 6-vertex L-shape', () => {
    const poly = polygonFromCuts(2.86, 4.26, bedroomCuts)!;
    expect(poly).toHaveLength(6);
    const expected = [
      { x: -1.43, z: -2.13 },
      { x: 0.82, z: -2.13 },
      { x: 0.82, z: 0 },
      { x: 1.43, z: 0 },
      { x: 1.43, z: 2.13 },
      { x: -1.43, z: 2.13 },
    ];
    // Same cycle regardless of start index.
    const startIndex = poly.findIndex(
      (p) => Math.abs(p.x + 1.43) < 1e-9 && Math.abs(p.z + 2.13) < 1e-9,
    );
    expect(startIndex).toBeGreaterThanOrEqual(0);
    for (let i = 0; i < 6; i++) {
      const p = poly[(startIndex + i) % 6]!;
      expect(p.x).toBeCloseTo(expected[i]!.x, 9);
      expect(p.z).toBeCloseTo(expected[i]!.z, 9);
    }
  });

  it('unions two overlapping corner cuts into a staircase (8 vertices)', () => {
    const poly = polygonFromCuts(2.86, 4.26, jashCuts)!;
    expect(poly).toHaveLength(8);
    expect(polygonArea(poly)).toBeCloseTo(2.86 * 4.26 - 1.27 * 1.03 - 0.51 * 2.13 + 0.51 * 1.03, 9);
  });

  it('area of the L-shape matches rectangle minus notch', () => {
    const poly = polygonFromCuts(2.86, 4.26, bedroomCuts)!;
    expect(polygonArea(poly)).toBeCloseTo(2.86 * 4.26 - 0.61 * 2.13, 9);
  });

  it('clamps absurd cuts instead of consuming the room', () => {
    const poly = polygonFromCuts(3, 3, [cut('se', 99, 99)]);
    expect(poly).not.toBeNull();
    expect(polygonArea(poly!)).toBeGreaterThan(3 * 3 * 0.25);
  });
});

describe('point / quad containment', () => {
  const poly = polygonFromCuts(2.86, 4.26, bedroomCuts)!;

  it('centre of the main area is inside; the notch is outside', () => {
    expect(pointInPolygon(poly, { x: 0, z: 1 })).toBe(true);
    expect(pointInPolygon(poly, { x: 1.2, z: -1.5 })).toBe(false);
    expect(pointInPolygon(poly, { x: 0, z: -2 })).toBe(true); // top strip, west of the notch
  });

  it('rejects a quad whose corner reaches into the notch', () => {
    const inside = [
      { x: -1, z: 1 },
      { x: 1, z: 1 },
      { x: 1, z: 2 },
      { x: -1, z: 2 },
    ];
    expect(polygonContainsQuad(poly, inside)).toBe(true);
    const intoNotch = [
      { x: 0.5, z: -1.5 },
      { x: 1.3, z: -1.5 },
      { x: 1.3, z: -0.5 },
      { x: 0.5, z: -0.5 },
    ];
    expect(polygonContainsQuad(poly, intoNotch)).toBe(false);
  });

  it('rejects a rotated quad that clips the inner corner even with all corners inside', () => {
    // Diamond around (0.7, 0.2): every corner is in the room, but one edge
    // crosses the notch wall at x = 0.82 below z = 0.
    const diamond = [
      { x: 0.7, z: -0.4 },
      { x: 1.3, z: 0.2 },
      { x: 0.7, z: 0.8 },
      { x: 0.1, z: 0.2 },
    ];
    for (const c of diamond) expect(pointInPolygon(poly, c)).toBe(true);
    expect(polygonContainsQuad(poly, diamond)).toBe(false);
  });
});

describe('walls from polygon', () => {
  const poly = polygonFromCuts(2.86, 4.26, bedroomCuts)!;
  const walls = wallsForPolygon(poly, 2.5);

  it('creates one wall per edge with inward normals pointing into the room', () => {
    expect(walls).toHaveLength(6);
    for (const wall of walls) {
      const mid = { x: (wall.from.x + wall.to.x) / 2, z: (wall.from.z + wall.to.z) / 2 };
      const n = inwardNormal(wall);
      const probe = { x: mid.x + n.x * 0.05, z: mid.z + n.z * 0.05 };
      expect(pointInPolygon(poly, probe), `wall ${wall.id} inward`).toBe(true);
      const outsideProbe = { x: mid.x - n.x * 0.05, z: mid.z - n.z * 0.05 };
      expect(pointInPolygon(poly, outsideProbe), `wall ${wall.id} outward`).toBe(false);
    }
  });

  it('wall-mounting works on a notch wall segment', () => {
    // The notch's west-facing wall runs along x = 0.82 between z −2.13 and 0.
    const notchWall = nearestWall(walls, { x: 0.8, z: -1 })!;
    expect(notchWall.from.x).toBeCloseTo(0.82, 6);
    const placed = snapToWallPlacement({ w: 0.6, d: 0.05, h: 0.4 }, 1, notchWall, {
      x: 0.8,
      z: -1,
    });
    expect(placed.position.x).toBeCloseTo(0.82 - 0.025, 6); // flush on the room side
    expect(pointInPolygon(poly, { x: placed.position.x, z: placed.position.z })).toBe(true);
  });
});

describe('buildRoomConfig', () => {
  it('keeps legacy four walls + no polygon for plain rectangles', () => {
    const room = buildRoomConfig(4, 3, 2.5, 'm', []);
    expect(room.walls.map((w) => w.id)).toEqual(['wall-n', 'wall-e', 'wall-s', 'wall-w']);
    expect(room.floorPlan).toBeUndefined();
    expect(room.cuts).toBeUndefined();
  });

  it('produces polygon walls + floorPlan when cuts apply', () => {
    const room = buildRoomConfig(2.86, 4.26, 2.5, 'm', bedroomCuts);
    expect(room.floorPlan).toHaveLength(6);
    expect(room.walls).toHaveLength(6);
    expect(room.walls.every((w) => w.inward !== undefined)).toBe(true);
  });

  it('outsideRoom respects the notch', () => {
    const room = buildRoomConfig(2.86, 4.26, 2.5, 'm', bedroomCuts);
    const inMain = makeItem({ position: { x: 0, y: 0.5, z: 1 } });
    const inNotch = makeItem({ position: { x: 1.1, y: 0.5, z: -1.5 } });
    expect(outsideRoom(inMain, room)).toBe(false);
    expect(outsideRoom(inNotch, room)).toBe(true);
  });

  it('room stats use the polygon area', () => {
    const room = buildRoomConfig(2.86, 4.26, 2.5, 'm', bedroomCuts);
    const stats = roomStats(room, [], () => undefined);
    expect(stats.floorArea).toBeCloseTo(2.86 * 4.26 - 0.61 * 2.13, 9);
  });
});
