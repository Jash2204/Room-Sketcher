import { describe, expect, it } from 'vitest';
import {
  canPlaceOpening,
  carryOpenings,
  clampOpening,
  resolvedOpenings,
  wallPanels,
  OPENING_DEFAULTS,
} from './openings';
import { wallsForRect } from './walls';
import type { Opening } from '@shared/types';

const door = (offset: number, width = 0.9, height = 2.03): Opening => ({
  id: `d-${offset}`,
  kind: 'door',
  offset,
  width,
  height,
  sill: 0,
});
const window = (offset: number, width = 1.2, height = 1.2, sill = 0.9): Opening => ({
  id: `w-${offset}`,
  kind: 'window',
  offset,
  width,
  height,
  sill,
});

describe('wallPanels (wall minus openings)', () => {
  it('a clean wall is a single full panel', () => {
    const panels = wallPanels(4, 2.5, []);
    expect(panels).toEqual([{ x0: 0, x1: 4, y0: 0, y1: 2.5 }]);
  });

  it('a door leaves left + right full-height panels and a lintel above', () => {
    const panels = wallPanels(4, 2.5, [door(2, 0.9, 2.0)]);
    // left [0,1.55], right [2.45,4] full height; lintel over the door [1.55,2.45]×[2.0,2.5]
    expect(panels).toContainEqual({ x0: 0, x1: 1.55, y0: 0, y1: 2.5 });
    expect(panels).toContainEqual({ x0: 2.45, x1: 4, y0: 0, y1: 2.5 });
    expect(panels).toContainEqual({ x0: 1.55, x1: 2.45, y0: 2.0, y1: 2.5 });
    // no panel below a door (it reaches the floor)
    expect(panels.some((p) => p.x0 === 1.55 && p.y0 === 0 && p.y1 < 2)).toBe(false);
  });

  it('a window leaves a sill panel below and a lintel above', () => {
    const panels = wallPanels(4, 2.5, [window(2, 1.2, 1.2, 0.9)]);
    // opening spans x [1.4,2.6], sill 0.9, top 2.1
    expect(panels).toContainEqual({ x0: 1.4, x1: 2.6, y0: 0, y1: 0.9 }); // sill
    expect(panels).toContainEqual({ x0: 1.4, x1: 2.6, y0: 2.1, y1: 2.5 }); // lintel
    expect(panels).toContainEqual({ x0: 0, x1: 1.4, y0: 0, y1: 2.5 });
    expect(panels).toContainEqual({ x0: 2.6, x1: 4, y0: 0, y1: 2.5 });
  });

  it('the solid panel area equals wall area minus opening areas', () => {
    const openings = [door(1), window(3)];
    const panels = wallPanels(4, 2.5, openings);
    const area = panels.reduce((s, p) => s + (p.x1 - p.x0) * (p.y1 - p.y0), 0);
    const holeArea = 0.9 * 2.03 + 1.2 * 1.2;
    expect(area).toBeCloseTo(4 * 2.5 - holeArea, 6);
  });

  it('two non-overlapping openings both cut holes', () => {
    const panels = wallPanels(6, 2.5, [door(1.5), door(4.5)]);
    // Expect solid columns at the ends and between the doors.
    const fullHeight = panels.filter((p) => p.y0 === 0 && p.y1 === 2.5);
    expect(fullHeight.length).toBe(3);
  });
});

describe('clamping and placement', () => {
  it('clamps an opening to fit within the wall run', () => {
    const clamped = clampOpening(door(3.9, 0.9), 4, 2.5);
    expect(clamped.offset).toBeCloseTo(4 - 0.45, 9); // pushed in so it fits
  });

  it('doors are forced to the floor (sill 0); windows keep sill', () => {
    expect(clampOpening({ ...door(2), sill: 1 }, 4, 2.5).sill).toBe(0);
    expect(clampOpening(window(2), 4, 2.5).sill).toBe(0.9);
  });

  it('caps height so sill + height fits the wall', () => {
    const tall = clampOpening(window(2, 1.2, 5, 0.9), 4, 2.5);
    expect(tall.sill + tall.height).toBeLessThanOrEqual(2.5 + 1e-9);
  });

  it('canPlaceOpening rejects overlaps and off-wall placements', () => {
    const existing = [door(2)];
    expect(canPlaceOpening(door(2.1), existing, 4, 2.5)).toBe(false); // overlaps
    expect(canPlaceOpening(door(3.5), existing, 4, 2.5)).toBe(true); // clear
  });

  it('resolvedOpenings drops overlapping extras', () => {
    const resolved = resolvedOpenings(4, 2.5, [door(2), door(2.1)]);
    expect(resolved).toHaveLength(1);
  });

  it('defaults are sensible', () => {
    expect(OPENING_DEFAULTS.door.sill).toBe(0);
    expect(OPENING_DEFAULTS.window.sill).toBeGreaterThan(0);
  });
});

describe('carryOpenings across reshape', () => {
  it('carries a door onto the corresponding wall after a small move', () => {
    const oldWalls = wallsForRect(4, 3, 2.5);
    // Put a door on the north wall (index 0).
    oldWalls[0]!.openings = [door(2)];
    // New walls: same rectangle but slightly deeper (north wall in ~same place).
    const newWalls = wallsForRect(4, 3.2, 2.5);
    const carried = carryOpenings(oldWalls, newWalls);
    const north = carried.find((w) => w.id === 'wall-n')!;
    expect(north.openings?.length).toBe(1);
    expect(north.openings![0]!.kind).toBe('door');
  });

  it('drops openings when no wall is close enough', () => {
    const oldWalls = wallsForRect(4, 3, 2.5);
    oldWalls[0]!.openings = [door(2)];
    const newWalls = wallsForRect(20, 20, 2.5); // walls far away
    const carried = carryOpenings(oldWalls, newWalls);
    expect(carried.every((w) => (w.openings?.length ?? 0) === 0)).toBe(true);
  });
});
