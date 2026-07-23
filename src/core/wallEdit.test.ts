import { describe, expect, it } from 'vitest';
import {
  addNiche,
  allWalls,
  canRemoveNiche,
  edgeOrientation,
  moveWall,
  removeNiche,
  setWallPosition,
  validateRoomPolygon,
  MIN_EDGE,
} from './wallEdit';
import {
  buildCustomRoom,
  polygonArea,
  polygonBBox,
  rectanglePolygon,
  roomPolygon,
} from './roomPlan';
import type { Vec2 } from '@shared/types';

const rect = (w: number, d: number) => rectanglePolygon(w, d);

describe('wallInfo / orientation', () => {
  it('reports orientation, length, and perpendicular position per wall', () => {
    const poly = rect(4, 3); // CCW rectangle centred on origin
    const walls = allWalls(poly);
    expect(walls).toHaveLength(4);
    // Every wall is axis-aligned; two horizontals of length 4, two verticals of length 3.
    const lengths = walls.map((w) => Math.round(w.length * 100) / 100).sort();
    expect(lengths).toEqual([3, 3, 4, 4]);
    for (const w of walls) expect(w.orientation === 'h' || w.orientation === 'v').toBe(true);
  });

  it('edgeOrientation flags non-axis-aligned edges', () => {
    expect(edgeOrientation({ x: 0, z: 0 }, { x: 1, z: 0 })).toBe('h');
    expect(edgeOrientation({ x: 0, z: 0 }, { x: 0, z: 1 })).toBe('v');
    expect(edgeOrientation({ x: 0, z: 0 }, { x: 1, z: 1 })).toBe('d');
  });
});

describe('moveWall (perpendicular offset = the dimension edit)', () => {
  it('moving a wall outward increases the room, keeping it rectilinear', () => {
    const poly = rect(4, 3);
    // Find the east wall (vertical at x = +2).
    const east = allWalls(poly).find((w) => w.orientation === 'v' && w.position > 0)!;
    const moved = moveWall(poly, east.index, 1)!; // +1 m outward
    expect(moved).not.toBeNull();
    const bbox = polygonBBox(moved);
    expect(bbox.width).toBeCloseTo(5, 9);
    expect(bbox.depth).toBeCloseTo(3, 9);
    // Still four axis-aligned walls.
    expect(allWalls(moved).every((w) => w.orientation !== undefined)).toBe(true);
  });

  it('setWallPosition sets the absolute coordinate', () => {
    const poly = rect(4, 3);
    const north = allWalls(poly).find((w) => w.orientation === 'h' && w.position < 0)!;
    // North wall starts at z=-1.5 (depth 3); push it out to z=-2.5 → depth 4.
    const moved = setWallPosition(poly, north.index, -2.5)!;
    expect(polygonBBox(moved).depth).toBeCloseTo(4, 9);
  });

  it('rejects a move that would collapse the room below the minimum area', () => {
    const poly = rect(4, 3);
    const east = allWalls(poly).find((w) => w.orientation === 'v' && w.position > 0)!;
    // Push the east wall far past the west wall — would invert/degenerate.
    expect(moveWall(poly, east.index, -4.1)).toBeNull();
  });

  it('rejects a move shorter than the minimum edge', () => {
    const poly = rect(4, 0.3);
    const north = allWalls(poly).find((w) => w.orientation === 'h' && w.position < 0)!;
    // Squeeze depth under MIN_EDGE.
    expect(moveWall(poly, north.index, 0.3 - MIN_EDGE / 2)).toBeNull();
  });
});

describe('addNiche (adds four walls)', () => {
  it('inserts a rectangular alcove and grows the polygon by four vertices', () => {
    const poly = rect(4, 3);
    const north = allWalls(poly).find((w) => w.orientation === 'h' && w.position < 0)!;
    const withNiche = addNiche(poly, north.index, { span: 1, depth: 0.5, direction: 'out' })!;
    expect(withNiche).not.toBeNull();
    expect(withNiche.length).toBe(8);
    // Alcove protrudes outward → area grows.
    expect(polygonArea(withNiche)).toBeCloseTo(4 * 3 + 1 * 0.5, 6);
  });

  it('a recess removes area', () => {
    const poly = rect(4, 3);
    const north = allWalls(poly).find((w) => w.orientation === 'h' && w.position < 0)!;
    const recess = addNiche(poly, north.index, { span: 1, depth: 0.5, direction: 'in' })!;
    expect(polygonArea(recess)).toBeCloseTo(4 * 3 - 1 * 0.5, 6);
  });

  it('refuses a niche wider than the wall leaves stubs for', () => {
    const poly = rect(4, 3);
    const north = allWalls(poly).find((w) => w.orientation === 'h')!;
    expect(addNiche(poly, north.index, { span: 3.9, depth: 0.5 })).toBeNull();
  });

  it('every wall of the niche is axis-aligned and long enough', () => {
    const poly = rect(4, 3);
    const w0 = allWalls(poly)[0]!;
    const niche = addNiche(poly, w0.index, { span: 1, depth: 0.6 })!;
    for (const w of allWalls(niche)) {
      expect(w.orientation === 'h' || w.orientation === 'v').toBe(true);
      expect(w.length).toBeGreaterThanOrEqual(MIN_EDGE - 1e-9);
    }
  });
});

describe('removeNiche (removes the jog)', () => {
  it('collapses an alcove back to a straight wall from any of its three walls', () => {
    const poly = rect(4, 3);
    const north = allWalls(poly).find((w) => w.orientation === 'h' && w.position < 0)!;
    const withNiche = addNiche(poly, north.index, { span: 1, depth: 0.5, direction: 'out' })!;
    expect(withNiche.length).toBe(8);

    // The three inserted walls occupy the indices right after the original.
    const nicheWalls = allWalls(withNiche);
    // Find the protruding face (horizontal wall at z < -1.5).
    const face = nicheWalls.find((w) => w.orientation === 'h' && w.position < -1.5)!;
    expect(canRemoveNiche(withNiche, face.index)).toBe(true);
    const flat = removeNiche(withNiche, face.index)!;
    expect(flat).not.toBeNull();
    // Back to a plain rectangle.
    expect(validateRoomPolygon(flat)!.length).toBe(4);
    expect(polygonArea(flat)).toBeCloseTo(12, 6);

    // Also removable when a side wall is selected.
    const side = nicheWalls.find((w) => w.orientation === 'v' && Math.abs(w.position) < 1.9)!;
    expect(canRemoveNiche(withNiche, side.index)).toBe(true);
  });

  it('returns null for a wall that is not part of a jog', () => {
    const poly = rect(4, 3);
    expect(removeNiche(poly, 0)).toBeNull();
    expect(canRemoveNiche(poly, 0)).toBe(false);
  });
});

describe('buildCustomRoom integration', () => {
  it('a reshaped rectangle stays a legacy rectangle (no floorPlan)', () => {
    const poly = rect(4, 3);
    const east = allWalls(poly).find((w) => w.orientation === 'v' && w.position > 0)!;
    const wider = moveWall(poly, east.index, 1)!;
    const room = buildCustomRoom(wider, 2.5, 'm');
    expect(room.floorPlan).toBeUndefined();
    expect(room.walls.map((w) => w.id)).toEqual(['wall-n', 'wall-e', 'wall-s', 'wall-w']);
    expect(room.width).toBeCloseTo(5, 9);
  });

  it('a niched room becomes a polygon room with per-edge walls', () => {
    const poly = rect(4, 3);
    const niche = addNiche(poly, allWalls(poly)[0]!.index, { span: 1, depth: 0.5 })!;
    const room = buildCustomRoom(niche, 2.5, 'm');
    expect(room.floorPlan).toHaveLength(8);
    expect(room.walls).toHaveLength(8);
    expect(room.walls.every((w) => w.inward !== undefined)).toBe(true);
  });

  it('roomPolygon returns the rectangle for a plain room', () => {
    const room = buildCustomRoom(rect(4, 3), 2.5, 'm');
    const poly = roomPolygon(room);
    expect(polygonBBox(poly).width).toBeCloseTo(4, 9);
  });
});

describe('validateRoomPolygon', () => {
  it('rejects self-intersecting (figure-eight) polygons', () => {
    const bowtie: Vec2[] = [
      { x: -1, z: -1 },
      { x: 1, z: 1 },
      { x: 1, z: -1 },
      { x: -1, z: 1 },
    ];
    expect(validateRoomPolygon(bowtie)).toBeNull();
  });

  it('accepts a clean L-shape and normalises winding', () => {
    const L: Vec2[] = [
      { x: -1.43, z: -2.13 },
      { x: 0.82, z: -2.13 },
      { x: 0.82, z: 0 },
      { x: 1.43, z: 0 },
      { x: 1.43, z: 2.13 },
      { x: -1.43, z: 2.13 },
    ];
    const ok = validateRoomPolygon(L)!;
    expect(ok).toHaveLength(6);
    expect(polygonArea(ok)).toBeGreaterThan(0);
  });
});
