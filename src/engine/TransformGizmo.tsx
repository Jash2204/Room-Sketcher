/**
 * TransformControls wired to the store's gesture protocol: one full drag =
 * one undoable command. All constraint math (snapping, stacking, wall mount,
 * keep-in-room, dims clamping) comes from /core.
 *
 * - translate: grid + edge snapping, surface stacking, wall sliding, room clamp
 * - rotate: yaw ring only (pitch/roll live in the properties panel), angle snap
 * - scale: single selection only; writes back to dims (dims stay canonical)
 * Multi-select transform pivot: centre of the combined AABB (documented).
 */
import { useMemo, useRef } from 'react';
import { TransformControls } from '@react-three/drei';
import type { Object3D } from 'three';
import type { PlacedItem } from '@shared/types';
import {
  activeRoom,
  roomItems,
  clampDims,
  clampToRoom,
  edgeSnap,
  findSupportAt,
  itemAABB,
  nearestWall,
  restingY,
  snapAngleRad,
  snapToWallPlacement,
  snapValue,
  topSurfaceY,
} from '@core/index';
import { useScene } from '@ui/store';
import { objectRegistry } from './registry';

interface DragState {
  movingIds: string[];
  startItems: Map<string, PlacedItem>;
  primaryStart: PlacedItem;
  pivot: { x: number; z: number };
}

export function TransformGizmo() {
  const selection = useScene((s) => s.selection);
  const gizmoMode = useScene((s) => s.gizmoMode);
  const viewMode = useScene((s) => s.viewMode);
  const items = useScene((s) => s.project.items);
  const drag = useRef<DragState | null>(null);

  const primary = useMemo(() => {
    for (let i = selection.length - 1; i >= 0; i--) {
      const item = items.find((it) => it.instanceId === selection[i]);
      if (item && !item.locked) return item;
    }
    return undefined;
  }, [selection, items]);

  const object = primary ? objectRegistry.get(primary.instanceId) : undefined;
  if (!primary || !object) return null;

  const multi = selection.length > 1;
  // Scale on multi-select is not supported; fall back to translate.
  const mode = gizmoMode === 'scale' && multi ? 'translate' : gizmoMode;
  const isWallItem = primary.mountWallId !== undefined;

  const onMouseDown = () => {
    const s = useScene.getState();
    s.beginGesture();
    const movingIds = s
      .movingSetFor(s.selection)
      .filter((id) => !s.project.items.find((i) => i.instanceId === id)?.locked);
    const startItems = new Map<string, PlacedItem>();
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const id of movingIds) {
      const item = s.project.items.find((i) => i.instanceId === id);
      if (!item) continue;
      startItems.set(id, structuredClone(item));
      const box = itemAABB(item);
      minX = Math.min(minX, box.min.x);
      maxX = Math.max(maxX, box.max.x);
      minZ = Math.min(minZ, box.min.z);
      maxZ = Math.max(maxZ, box.max.z);
    }
    drag.current = {
      movingIds,
      startItems,
      primaryStart: structuredClone(primary),
      pivot: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 },
    };
  };

  const onObjectChange = () => {
    const d = drag.current;
    if (!d) return;
    const s = useScene.getState();
    const obj = objectRegistry.get(d.primaryStart.instanceId);
    if (!obj) return;
    const { primaryStart } = d;
    const options = s.options;
    const room = activeRoom(s.project);
    const roomFurniture = roomItems(s.project, room.id);
    const updates: { id: string; after: Partial<PlacedItem> }[] = [];

    if (mode === 'translate') {
      const raw = obj.position;
      if (isWallItem) {
        // Wall items slide along walls; vertical drag adjusts mount height.
        const wall = nearestWall(room.walls, { x: raw.x, z: raw.z });
        if (!wall) return;
        const h = primaryStart.dims.h;
        const mountHeight = Math.min(Math.max(raw.y - h / 2, 0), Math.max(0, room.height - h));
        const placement = snapToWallPlacement(primaryStart.dims, mountHeight, wall, {
          x: raw.x,
          z: raw.z,
        });
        updates.push({
          id: primaryStart.instanceId,
          after: {
            position: placement.position,
            rotationEuler: { x: 0, y: placement.yaw, z: 0 },
            mountWallId: wall.id,
            mountHeight,
          },
        });
        obj.position.set(placement.position.x, placement.position.y, placement.position.z);
      } else {
        let x = snapValue(raw.x, options.gridSnap);
        let z = snapValue(raw.z, options.gridSnap);
        let y = raw.y;
        let supportId: string | undefined;
        const probe: PlacedItem = { ...primaryStart, position: { x, y, z } };

        if (options.edgeSnap && !multi) {
          const snap = edgeSnap(
            probe,
            roomFurniture.filter((i) => !d.startItems.has(i.instanceId)),
            room,
          );
          x += snap.dx;
          z += snap.dz;
          probe.position = { x, y, z };
        }
        if (!multi) {
          const support = findSupportAt(
            { x, z },
            primaryStart.instanceId,
            roomFurniture,
            s.resolvePreset,
          );
          if (support) {
            supportId = support.instanceId;
            y = restingY(primaryStart.dims, primaryStart.rotationEuler, topSurfaceY(support));
          } else if (primaryStart.snapToFloor) {
            y = restingY(primaryStart.dims, primaryStart.rotationEuler, 0);
          }
        } else if (primaryStart.snapToFloor && !primaryStart.supportId) {
          y = primaryStart.position.y;
        }
        probe.position = { x, y, z };
        if (options.keepInRoom && !supportId) {
          // Polygon rooms can't axis-clamp into a notch; the fallback is the
          // item's current (last valid) position, so the drag stops there.
          const lastValid = s.project.items.find(
            (i) => i.instanceId === primaryStart.instanceId,
          )?.position;
          const clamped = clampToRoom(probe, room, probe.position, lastValid);
          x = clamped.x;
          z = clamped.z;
        }
        const delta = {
          x: x - primaryStart.position.x,
          y: y - primaryStart.position.y,
          z: z - primaryStart.position.z,
        };
        for (const id of d.movingIds) {
          const start = d.startItems.get(id);
          if (!start) continue;
          if (id === primaryStart.instanceId) {
            updates.push({ id, after: { position: { x, y, z }, supportId } });
          } else {
            updates.push({
              id,
              after: {
                position: {
                  x: start.position.x + delta.x,
                  y: start.position.y + delta.y,
                  z: start.position.z + delta.z,
                },
              },
            });
          }
        }
        obj.position.set(x, y, z);
      }
    } else if (mode === 'rotate') {
      const yaw = snapAngleRad(obj.rotation.y, options.angleSnapDeg);
      const delta = yaw - primaryStart.rotationEuler.y;
      const cos = Math.cos(delta);
      const sin = Math.sin(delta);
      for (const id of d.movingIds) {
        const start = d.startItems.get(id);
        if (!start) continue;
        const rotationEuler = { ...start.rotationEuler, y: start.rotationEuler.y + delta };
        let position = start.position;
        if (multi) {
          // Orbit around the combined-AABB pivot (yaw maps +x toward −z).
          const dx = start.position.x - d.pivot.x;
          const dz = start.position.z - d.pivot.z;
          position = {
            x: d.pivot.x + dx * cos + dz * sin,
            y: start.position.y,
            z: d.pivot.z - dx * sin + dz * cos,
          };
        }
        // Re-rest on the support/floor (pitch/roll items change extent under yaw).
        let yPos = position.y;
        if (start.snapToFloor || start.supportId) {
          const support = start.supportId
            ? s.project.items.find((i) => i.instanceId === start.supportId)
            : undefined;
          yPos = restingY(start.dims, rotationEuler, support ? topSurfaceY(support) : 0);
        }
        updates.push({ id, after: { rotationEuler, position: { ...position, y: yPos } } });
      }
      obj.rotation.y = yaw;
    } else {
      // scale — single selection; dims are canonical, write back clamped.
      const preset = s.resolvePreset(primaryStart.presetId);
      const dims = clampDims({ w: obj.scale.x, h: obj.scale.y, d: obj.scale.z }, preset);
      let y = primaryStart.position.y;
      if (primaryStart.snapToFloor || primaryStart.supportId) {
        const support = primaryStart.supportId
          ? s.project.items.find((i) => i.instanceId === primaryStart.supportId)
          : undefined;
        y = restingY(dims, primaryStart.rotationEuler, support ? topSurfaceY(support) : 0);
      }
      updates.push({
        id: primaryStart.instanceId,
        after: { dims, position: { ...primaryStart.position, y } },
      });
      obj.scale.set(dims.w, dims.h, dims.d);
    }

    s.transient(updates);
  };

  const onMouseUp = () => {
    if (!drag.current) return;
    drag.current = null;
    useScene
      .getState()
      .endGesture(mode === 'translate' ? 'move' : mode === 'rotate' ? 'rotate' : 'resize');
  };

  return (
    <TransformControls
      object={object as Object3D}
      mode={mode}
      size={0.75}
      showX={mode === 'rotate' ? false : true}
      showZ={mode === 'rotate' ? false : true}
      showY={
        mode === 'translate' ? viewMode === '3d' && (!primary.snapToFloor || isWallItem) : true
      }
      onMouseDown={onMouseDown}
      onObjectChange={onObjectChange}
      onMouseUp={onMouseUp}
    />
  );
}
