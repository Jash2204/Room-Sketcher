import { describe, expect, it } from 'vitest';
import {
  wallsForRect,
  inwardNormal,
  nearestWall,
  snapToWallPlacement,
  wallYaw,
  wallLength,
} from './walls';

describe('wallsForRect', () => {
  it('always produces four walls with stable ids (defect #11)', () => {
    const walls = wallsForRect(4, 6, 2.8);
    expect(walls.map((w) => w.id)).toEqual(['wall-n', 'wall-e', 'wall-s', 'wall-w']);
    expect(walls.every((w) => w.height === 2.8)).toBe(true);
    expect(wallLength(walls[0]!)).toBeCloseTo(4, 12);
    expect(wallLength(walls[1]!)).toBeCloseTo(6, 12);
  });

  it('inward normals point at the room centre', () => {
    const walls = wallsForRect(4, 6, 2.8);
    expect(inwardNormal(walls[0]!)).toEqual({ x: -0, z: 1 }); // north wall (z=-3) → +z
    expect(inwardNormal(walls[1]!).x).toBeCloseTo(-1, 12); // east wall (x=2) → -x
    expect(inwardNormal(walls[2]!).z).toBeCloseTo(-1, 12); // south wall → -z
    expect(inwardNormal(walls[3]!).x).toBeCloseTo(1, 12); // west wall → +x
  });
});

describe('wall-mount snapping', () => {
  const walls = wallsForRect(4, 6, 2.8);

  it('finds the nearest wall to a point', () => {
    expect(nearestWall(walls, { x: 1.8, z: 0 })!.id).toBe('wall-e');
    expect(nearestWall(walls, { x: 0, z: -2.9 })!.id).toBe('wall-n');
  });

  it('places the item flush with the wall, facing inward, at mount height', () => {
    const tv = snapToWallPlacement({ w: 1.2, d: 0.05, h: 0.7 }, 1.0, walls[0]!, { x: 0.5, z: -2 });
    expect(tv.position.z).toBeCloseTo(-3 + 0.025, 12); // back flush against z=-3
    expect(tv.position.x).toBeCloseTo(0.5, 12); // slid along the wall to the pointer
    expect(tv.position.y).toBeCloseTo(1.0 + 0.35, 12); // bottom at mountHeight
    expect(tv.yaw).toBeCloseTo(0, 12); // front (+Z) faces into the room
  });

  it('clamps the slide so the item cannot leave the wall run', () => {
    const wide = snapToWallPlacement({ w: 2, d: 0.05, h: 0.7 }, 1.0, walls[0]!, { x: 99, z: -3 });
    expect(wide.position.x).toBeCloseTo(2 - 1, 12); // centre stops half a width from the corner
  });

  it('centres an item wider than the wall itself', () => {
    const huge = snapToWallPlacement({ w: 10, d: 0.05, h: 0.7 }, 0, walls[0]!, { x: 2, z: -3 });
    expect(huge.position.x).toBeCloseTo(0, 12);
  });

  it('east wall yaw turns the item to face -x', () => {
    const yaw = wallYaw(walls[1]!);
    // front (+Z local) → world (sin yaw, cos yaw) = (-1, 0)
    expect(Math.sin(yaw)).toBeCloseTo(-1, 12);
    expect(Math.cos(yaw)).toBeCloseTo(0, 12);
  });
});
