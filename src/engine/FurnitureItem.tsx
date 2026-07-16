/**
 * Box-proxy renderer for one placed item. The mesh is a UNIT cube; the group
 * scale is derived from item.dims every render — dims stay the single source
 * of truth (defect #2 is impossible by construction). Unknown presets render
 * as a grey proxy box with an amber outline instead of vanishing (defect #6).
 */
import { useEffect, useRef } from 'react';
import { Group } from 'three';
import { Edges } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import type { PlacedItem } from '@shared/types';
import { useScene } from '@ui/store';
import { objectRegistry } from './registry';

export function FurnitureItem({ item, colliding }: { item: PlacedItem; colliding: boolean }) {
  const preset = useScene((s) => s.resolvePreset(item.presetId));
  const selected = useScene((s) => s.selection.includes(item.instanceId));
  const select = useScene((s) => s.select);
  const groupRef = useRef<Group>(null);
  const { instanceId } = item;

  useEffect(() => {
    const group = groupRef.current;
    if (group) objectRegistry.set(instanceId, group);
    return () => {
      objectRegistry.delete(instanceId);
    };
  }, [instanceId]);

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    select([instanceId], e.shiftKey);
  };

  const color = preset ? (preset.color ?? '#6b7280') : '#8a8a8a';
  const emissive = colliding ? '#7a1f1f' : selected ? '#1d3a5e' : '#000000';

  return (
    <group
      ref={groupRef}
      position={[item.position.x, item.position.y, item.position.z]}
      // three.js applies our canonical 'YXZ' order here — must match /core math.
      rotation={[item.rotationEuler.x, item.rotationEuler.y, item.rotationEuler.z, 'YXZ']}
      scale={[item.dims.w, item.dims.h, item.dims.d]}
    >
      <mesh castShadow receiveShadow onClick={onClick}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color={color}
          roughness={0.85}
          emissive={emissive}
          transparent={item.locked === true}
          opacity={item.locked ? 0.55 : 1}
        />
        <Edges scale={1.001} color={selected ? '#7ecaff' : preset ? '#3a4a63' : '#ffb020'} />
      </mesh>
      {/* Front marker: a thin bar near the top of the +Z face so yaw is visible. */}
      <mesh position={[0, 0.4, 0.5]}>
        <boxGeometry args={[0.3, 0.06, 0.02]} />
        <meshStandardMaterial color="#dfe6ef" roughness={0.6} />
      </mesh>
    </group>
  );
}
