/**
 * Room renderer: floor plane + all four wall segments from the data model.
 * Wall visibility is a RENDER concern (defect #11): walls between the camera
 * and the room fade out each frame so the interior stays visible.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import { DoubleSide, Group, Mesh, MeshStandardMaterial, Shape, ShapeGeometry } from 'three';
import { Grid } from '@react-three/drei';
import {
  inwardNormal,
  openingLeft,
  openingRight,
  resolvedOpenings,
  wallLength,
  wallPanels,
} from '@core/index';
import type { Opening, RoomConfig, WallSegment } from '@shared/types';
import { useScene } from '@ui/store';

export function Room({ room, dimmed = false }: { room: RoomConfig; dimmed?: boolean }) {
  const commitGhost = useScene((s) => s.commitGhost);
  const ghost = useScene((s) => s.ghost);

  // Polygon rooms: floor from the traced plan. The mesh is rotated by
  // Rx(-90°) which maps shape (x, y) → world (x, −y·ẑ), so shape.y = −z.
  const floorGeometry = useMemo(() => {
    if (!room.floorPlan) return null;
    const shape = new Shape();
    room.floorPlan.forEach((p, i) => {
      if (i === 0) shape.moveTo(p.x, -p.z);
      else shape.lineTo(p.x, -p.z);
    });
    shape.closePath();
    return new ShapeGeometry(shape);
  }, [room.floorPlan]);

  // Deterministic disposal when the plan changes or unmounts.
  useEffect(() => {
    return () => floorGeometry?.dispose();
  }, [floorGeometry]);

  const onFloorClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const s = useScene.getState();
    if (dimmed) {
      s.setActiveRoom(room.id); // clicking another room activates it
      return;
    }
    if (s.editorMode === 'walls') s.selectWall(null);
    else if (ghost) commitGhost();
    else s.clearSelection();
  };

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.001, 0]}
        receiveShadow
        onClick={onFloorClick}
        {...(floorGeometry ? { geometry: floorGeometry } : {})}
      >
        {floorGeometry ? null : <planeGeometry args={[room.width, room.depth]} />}
        <meshStandardMaterial
          color={room.floorColor ?? '#2a2a3e'}
          roughness={0.9}
          transparent={dimmed}
          opacity={dimmed ? 0.55 : 1}
        />
      </mesh>
      {!dimmed ? (
        <Grid
          position={[0, 0.001, 0]}
          args={[room.width, room.depth]}
          cellSize={0.5}
          cellColor="#0f3460"
          sectionSize={1}
          sectionColor="#1d4e89"
          fadeDistance={40}
          infiniteGrid={false}
          side={DoubleSide}
        />
      ) : null}
      {room.walls.map((wall) => (
        <Wall key={wall.id} wall={wall} wallColor={room.wallColor ?? '#233a5e'} />
      ))}
    </group>
  );
}

function Wall({ wall, wallColor }: { wall: WallSegment; wallColor: string }) {
  const groupRef = useRef<Group>(null);

  const data = useMemo(() => {
    if (!wall) return null;
    const len = wallLength(wall);
    const normal = inwardNormal(wall);
    const t = wall.thickness ?? 0.1;
    // Centre the wall slab OUTSIDE the boundary line so its inner face is flush.
    const mid = {
      x: (wall.from.x + wall.to.x) / 2 - normal.x * (t / 2),
      z: (wall.from.z + wall.to.z) / 2 - normal.z * (t / 2),
    };
    // Group frame: local +Z runs along the wall (from → to), local +X = thickness.
    const angle = Math.atan2(wall.to.x - wall.from.x, wall.to.z - wall.from.z);
    const openings = wall.openings ?? [];
    return {
      len,
      mid,
      angle,
      normal,
      thickness: t,
      panels: wallPanels(len, wall.height, openings),
      resolved: resolvedOpenings(len, wall.height, openings),
    };
  }, [wall]);

  useFrame(({ camera }) => {
    const group = groupRef.current;
    if (!group || !data) return;
    // Camera on the outside of this wall → fade the solid panels out.
    const toCam = { x: camera.position.x - data.mid.x, z: camera.position.z - data.mid.z };
    const facing = toCam.x * data.normal.x + toCam.z * data.normal.z;
    const target = facing < 0 ? 0.05 : 0.9;
    group.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && m.userData.fade) {
        const mat = m.material as MeshStandardMaterial;
        mat.opacity += (target - mat.opacity) * 0.25;
      }
    });
  });

  if (!wall || !data) return null;
  const { len, mid, angle, thickness, panels, resolved } = data;
  return (
    <group ref={groupRef} position={[mid.x, 0, mid.z]} rotation={[0, angle, 0]}>
      {panels.map((p, i) => (
        <mesh
          key={i}
          position={[0, (p.y0 + p.y1) / 2, (p.x0 + p.x1) / 2 - len / 2]}
          userData={{ fade: true }}
          receiveShadow
        >
          <boxGeometry args={[thickness, p.y1 - p.y0, p.x1 - p.x0]} />
          <meshStandardMaterial color={wallColor} transparent opacity={0.9} roughness={0.95} />
        </mesh>
      ))}
      {resolved.map((o) => (
        <Opening3D key={o.id} opening={o} len={len} thickness={thickness} />
      ))}
    </group>
  );
}

/** A window glass pane or a door leaf inside a wall opening (wall-local frame). */
function Opening3D({
  opening,
  len,
  thickness,
}: {
  opening: Opening;
  len: number;
  thickness: number;
}) {
  const cz = (openingLeft(opening) + openingRight(opening)) / 2 - len / 2;
  const cy = opening.sill + opening.height / 2;
  if (opening.kind === 'window') {
    return (
      <mesh position={[0, cy, cz]}>
        <boxGeometry args={[thickness * 0.25, opening.height * 0.94, opening.width * 0.96]} />
        <meshStandardMaterial
          color="#bcd8ea"
          transparent
          opacity={0.32}
          roughness={0.05}
          metalness={0.1}
        />
      </mesh>
    );
  }
  return (
    <group position={[0, cy, cz]}>
      <mesh castShadow>
        <boxGeometry args={[thickness * 0.35, opening.height * 0.98, opening.width * 0.92]} />
        <meshStandardMaterial color="#7a5433" roughness={0.7} />
      </mesh>
      <mesh position={[thickness * 0.22, 0, opening.width * 0.3]}>
        <sphereGeometry args={[0.03, 10, 10]} />
        <meshStandardMaterial color="#c9b37e" metalness={0.7} roughness={0.3} />
      </mesh>
    </group>
  );
}
