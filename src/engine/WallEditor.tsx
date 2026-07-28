/**
 * Wall-editor overlay (walls mode only): draws a clickable handle over each
 * wall segment of the room polygon. Clicking selects the wall; the selected
 * wall is highlighted. Reshaping is driven from the wall properties panel.
 */
import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { activeRoom, allWalls, roomPolygon } from '@core/index';
import { useScene } from '@ui/store';

const HANDLE_HEIGHT = 0.12;
const HANDLE_Y = 0.06;

export function WallEditor() {
  const editorMode = useScene((s) => s.editorMode);
  const room = useScene((s) => activeRoom(s.project));
  const selectedWall = useScene((s) => s.selectedWall);
  const selectWall = useScene((s) => s.selectWall);

  const walls = useMemo(() => allWalls(roomPolygon(room)), [room]);

  if (editorMode !== 'walls') return null;

  return (
    <group>
      {walls.map((wall) => {
        const selected = wall.index === selectedWall;
        const thickness = selected ? 0.16 : 0.08;
        const onClick = (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          selectWall(wall.index);
        };
        // Walls are axis-aligned, so an axis-aligned box needs no rotation.
        const lenX = wall.orientation === 'h' ? wall.length : thickness;
        const lenZ = wall.orientation === 'h' ? thickness : wall.length;
        return (
          <mesh
            key={wall.index}
            position={[wall.mid.x, HANDLE_Y, wall.mid.z]}
            onClick={onClick}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <boxGeometry args={[lenX, HANDLE_HEIGHT, lenZ]} />
            <meshStandardMaterial
              color={selected ? '#e94560' : '#7ecaff'}
              emissive={selected ? '#e94560' : '#1d4e89'}
              emissiveIntensity={selected ? 0.5 : 0.25}
              transparent
              opacity={0.85}
            />
          </mesh>
        );
      })}
    </group>
  );
}
