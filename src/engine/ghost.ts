/**
 * Ghost-placement computation shared by pointer-move (armed placement) and
 * HTML5 drag-and-drop. Pure apart from reading the store snapshot.
 */
import { Raycaster, Vector2, Plane, Vector3 } from 'three';
import type { FurniturePreset, PlacedItem, Project, Vec3 } from '@shared/types';
import {
  activeRoom,
  roomItems,
  instantiatePreset,
  restingY,
  topSurfaceY,
  clampToRoom,
  snapValue,
  nearestWall,
  snapToWallPlacement,
  findSupportAt,
  validatePlacement,
} from '@core/index';
import type { GhostState, SceneOptions } from '@ui/store';
import { pointerBridge } from './registry';

const raycaster = new Raycaster();
const ndc = new Vector2();
const floorPlane = new Plane(new Vector3(0, 1, 0), 0);
const hit = new Vector3();

/** Client coordinates → floor-plane point, using the live scene camera. */
export function clientToFloor(clientX: number, clientY: number): { x: number; z: number } | null {
  const { camera, element } = pointerBridge;
  if (!camera || !element) return null;
  const rect = element.getBoundingClientRect();
  ndc.set(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray.intersectPlane(floorPlane, hit) ? { x: hit.x, z: hit.z } : null;
}

export function computeGhost(
  preset: FurniturePreset,
  point: { x: number; z: number },
  project: Project,
  resolvePreset: (id: string) => FurniturePreset | undefined,
  options: SceneOptions,
): GhostState {
  const dims = preset.defaultDims;
  const room = activeRoom(project);
  const items = roomItems(project, room.id);

  if (preset.mount === 'wall') {
    const wall = nearestWall(room.walls, point);
    if (!wall) {
      return {
        presetId: preset.id,
        position: { x: point.x, y: 1, z: point.z },
        yaw: 0,
        valid: false,
      };
    }
    const mountHeight = 1.0;
    const placement = snapToWallPlacement(dims, mountHeight, wall, point);
    const probe = makeProbe(preset, placement.position, placement.yaw);
    probe.mountWallId = wall.id;
    probe.mountHeight = mountHeight;
    const validity = validatePlacement(
      probe,
      items,
      room,
      {
        checkCollisions: options.collisionMode !== 'off',
        checkRoom: false, // flush to a wall by construction
      },
      resolvePreset,
    );
    return {
      presetId: preset.id,
      position: placement.position,
      yaw: placement.yaw,
      valid: validity.collisions.length === 0,
      mountWallId: wall.id,
    };
  }

  const x = snapValue(point.x, options.gridSnap);
  const z = snapValue(point.z, options.gridSnap);

  const support = findSupportAt({ x, z }, null, items, resolvePreset);
  const supportTop = support ? topSurfaceY(support) : 0;
  const y = restingY(dims, { x: 0, y: 0, z: 0 }, supportTop);
  let position: Vec3 = { x, y, z };

  const probe = makeProbe(preset, position, 0);
  if (options.keepInRoom && !support) {
    position = clampToRoom(probe, room, position);
    probe.position = position;
  }
  if (support) probe.supportId = support.instanceId;

  const validity = validatePlacement(
    probe,
    items,
    room,
    {
      checkCollisions: options.collisionMode !== 'off',
      checkRoom: options.keepInRoom,
    },
    resolvePreset,
  );

  const ghost: GhostState = {
    presetId: preset.id,
    position,
    yaw: 0,
    valid: validity.valid || options.collisionMode === 'off',
  };
  if (support) ghost.supportId = support.instanceId;
  return ghost;
}

function makeProbe(preset: FurniturePreset, position: Vec3, yaw: number): PlacedItem {
  const probe = instantiatePreset(preset, { x: position.x, z: position.z });
  probe.position = { ...position };
  probe.rotationEuler = { x: 0, y: yaw, z: 0 };
  return probe;
}
