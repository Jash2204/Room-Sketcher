/**
 * Room renderer: floor plane + all four wall segments from the data model.
 * Wall visibility is a RENDER concern (defect #11): walls between the camera
 * and the room fade out each frame so the interior stays visible.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide, Mesh, MeshStandardMaterial, Shape, ShapeGeometry } from 'three';
import { Grid } from '@react-three/drei';
import { inwardNormal, wallLength } from '@core/index';
import { useScene } from '@ui/store';

export function Room() {
  const room = useScene((s) => s.project.room);
  const clearSelection = useScene((s) => s.clearSelection);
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

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.001, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          if (useScene.getState().editorMode === 'walls') useScene.getState().selectWall(null);
          else if (ghost) commitGhost();
          else clearSelection();
        }}
        {...(floorGeometry ? { geometry: floorGeometry } : {})}
      >
        {floorGeometry ? null : <planeGeometry args={[room.width, room.depth]} />}
        <meshStandardMaterial color={room.floorColor ?? '#2a2a3e'} roughness={0.9} />
      </mesh>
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
      {room.walls.map((wall) => (
        <Wall key={wall.id} wallId={wall.id} />
      ))}
    </group>
  );
}

function Wall({ wallId }: { wallId: string }) {
  const wall = useScene((s) => s.project.room.walls.find((w) => w.id === wallId));
  const wallColor = useScene((s) => s.project.room.wallColor ?? '#233a5e');
  const meshRef = useRef<Mesh>(null);

  const placement = useMemo(() => {
    if (!wall) return null;
    const len = wallLength(wall);
    const normal = inwardNormal(wall);
    const t = (wall.thickness ?? 0.1) / 2;
    // Centre the wall slab OUTSIDE the boundary line so its inner face is flush.
    const mid = {
      x: (wall.from.x + wall.to.x) / 2 - normal.x * t,
      z: (wall.from.z + wall.to.z) / 2 - normal.z * t,
    };
    // Local +Z of the box (its long axis) must follow the segment direction.
    const angle = Math.atan2(wall.to.x - wall.from.x, wall.to.z - wall.from.z);
    return { len, mid, angle, normal };
  }, [wall]);

  useFrame(({ camera }) => {
    const mesh = meshRef.current;
    if (!mesh || !placement || !wall) return;
    // Camera on the outside of this wall → fade it out.
    const toCam = {
      x: camera.position.x - placement.mid.x,
      z: camera.position.z - placement.mid.z,
    };
    const facing = toCam.x * placement.normal.x + toCam.z * placement.normal.z;
    const material = mesh.material as MeshStandardMaterial;
    const target = facing < 0 ? 0.04 : 0.85;
    material.opacity += (target - material.opacity) * 0.25;
  });

  if (!wall || !placement) return null;
  return (
    <mesh
      ref={meshRef}
      position={[placement.mid.x, wall.height / 2, placement.mid.z]}
      rotation={[0, placement.angle, 0]}
    >
      <boxGeometry args={[wall.thickness ?? 0.1, wall.height, placement.len]} />
      <meshStandardMaterial color={wallColor} transparent opacity={0.85} roughness={0.95} />
    </mesh>
  );
}
