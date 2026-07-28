/**
 * The r3f scene: a thin renderer over the store. All logic lives in /core;
 * this layer draws and forwards interactions.
 */
import { useMemo } from 'react';
import { Canvas } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { GizmoHelper, GizmoViewport } from '@react-three/drei';
import { activeRoom, collidingItems, roomItems } from '@core/index';
import type { PlacedItem } from '@shared/types';
import { useScene } from '@ui/store';
import { Room } from './Room';
import { FurnitureItem } from './FurnitureItem';
import { TransformGizmo } from './TransformGizmo';
import { GhostPreview } from './GhostPreview';
import { ClearanceOverlays, Measurements, FootprintOutline } from './Overlays';
import { CameraRig } from './CameraRig';
import { WallEditor } from './WallEditor';
import { computeGhost } from './ghost';

export function SceneCanvas() {
  const project = useScene((s) => s.project);
  const clearSelection = useScene((s) => s.clearSelection);
  const wallsMode = useScene((s) => s.editorMode === 'walls');

  const active = activeRoom(project);
  const activeItems = roomItems(project, active.id);

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      style={{ background: '#151b2e' }}
      onPointerMissed={() => (wallsMode ? useScene.getState().selectWall(null) : clearSelection())}
    >
      <CameraRig />
      {/* Sky/ground hemisphere + key + cool fill — flatters the parametric models. */}
      <hemisphereLight args={['#cfe5ff', '#4a4335', 0.7]} />
      <ambientLight intensity={0.35} />
      <directionalLight
        position={[6, 9, 5]}
        intensity={1.45}
        color="#fff4e0"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0002}
        shadow-camera-near={0.5}
        shadow-camera-far={40}
        shadow-camera-left={-12}
        shadow-camera-right={12}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
      />
      <directionalLight position={[-5, 4, -5]} intensity={0.3} color="#7ecaff" />

      {/* Other rooms, offset in world space (active room sits at the origin). */}
      {project.rooms
        .filter((r) => r.id !== active.id)
        .map((r) => (
          <group
            key={r.id}
            position={[r.origin.x - active.origin.x, 0, r.origin.z - active.origin.z]}
          >
            <Room room={r} dimmed />
            {roomItems(project, r.id).map((item) => (
              <FurnitureItem
                key={item.instanceId}
                item={item}
                colliding={false}
                interactive={false}
              />
            ))}
          </group>
        ))}

      {/* Active room + its furniture + editing overlays, at the world origin. */}
      <Room room={active} />
      <ActiveRoomItems items={activeItems} interactive={!wallsMode} />
      {wallsMode ? (
        <WallEditor />
      ) : (
        <>
          <TransformGizmo />
          <GhostTracker />
          <GhostPreview />
          <ClearanceOverlays />
          <Measurements />
          <FootprintOutline />
        </>
      )}
      <GizmoHelper alignment="bottom-right" margin={[70, 70]}>
        <GizmoViewport axisColors={['#e94560', '#4ade80', '#7ecaff']} labelColor="white" />
      </GizmoHelper>
    </Canvas>
  );
}

/** The active room's furniture, with per-room collision highlighting. */
function ActiveRoomItems({ items, interactive }: { items: PlacedItem[]; interactive: boolean }) {
  const collisionMode = useScene((s) => s.options.collisionMode);
  const resolvePreset = useScene((s) => s.resolvePreset);
  const collidingIds = useMemo(() => {
    const set = new Set<string>();
    if (collisionMode === 'off') return set;
    for (let i = 0; i < items.length; i++) {
      const hits = collidingItems(items[i]!, items, undefined, resolvePreset);
      if (hits.length > 0) {
        set.add(items[i]!.instanceId);
        for (const h of hits) set.add(h.instanceId);
      }
    }
    return set;
  }, [items, collisionMode, resolvePreset]);
  return (
    <>
      {items.map((item) => (
        <FurnitureItem
          key={item.instanceId}
          item={item}
          colliding={collidingIds.has(item.instanceId)}
          interactive={interactive}
        />
      ))}
    </>
  );
}

/** Invisible tracking plane, active only while a ghost is armed. */
function GhostTracker() {
  const ghost = useScene((s) => s.ghost);
  if (!ghost) return null;
  return <GhostTrackerPlane />;
}

function GhostTrackerPlane() {
  const onPointerMove = (e: ThreeEvent<PointerEvent>) => {
    const s = useScene.getState();
    const ghost = s.ghost;
    if (!ghost) return;
    const preset = s.resolvePreset(ghost.presetId);
    if (!preset) return;
    s.setGhost(
      computeGhost(preset, { x: e.point.x, z: e.point.z }, s.project, s.resolvePreset, s.options),
    );
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    useScene.getState().commitGhost();
  };
  return (
    <mesh
      position={[0, 0.002, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      onPointerMove={onPointerMove}
      onClick={onClick}
    >
      <planeGeometry args={[400, 400]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </mesh>
  );
}
