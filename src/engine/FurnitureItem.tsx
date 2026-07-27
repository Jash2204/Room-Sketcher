/**
 * Renderer for one placed item. The parametric model lives in the UNIT cube;
 * the group scale is derived from item.dims every render — dims stay the
 * single source of truth (defect #2 is impossible by construction). Unknown
 * presets render as a grey proxy box with an amber outline instead of
 * vanishing (defect #6).
 */
import { useEffect, useMemo, useRef } from 'react';
import { Group } from 'three';
import { Edges } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import type { PlacedItem } from '@shared/types';
import { useScene } from '@ui/store';
import { objectRegistry } from './registry';
import { FurnitureModel, ShadingContext, type PartShading } from './models';

export function FurnitureItem({
  item,
  colliding,
  interactive = true,
}: {
  item: PlacedItem;
  colliding: boolean;
  interactive?: boolean;
}) {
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

  const onClick = interactive
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        select([instanceId], e.shiftKey);
      }
    : undefined;

  const shading: PartShading = useMemo(() => {
    const override = colliding || selected;
    return {
      override,
      emissive: colliding ? '#7a1f1f' : selected ? '#1d3a5e' : '#000000',
      emissiveIntensity: colliding ? 0.9 : 0.7,
      transparent: item.locked === true,
      opacity: item.locked ? 0.55 : 1,
    };
  }, [colliding, selected, item.locked]);

  return (
    <group
      ref={groupRef}
      position={[item.position.x, item.position.y, item.position.z]}
      // three.js applies our canonical 'YXZ' order here — must match /core math.
      rotation={[item.rotationEuler.x, item.rotationEuler.y, item.rotationEuler.z, 'YXZ']}
      scale={[item.dims.w, item.dims.h, item.dims.d]}
      onClick={onClick}
    >
      <ShadingContext.Provider value={shading}>
        <FurnitureModel
          preset={preset}
          presetId={item.presetId}
          dims={item.dims}
          color={item.color ?? preset?.color ?? (preset ? '#6b7280' : '#8a8a8a')}
        />
      </ShadingContext.Provider>
      {selected || !preset ? <OutlineBox color={preset ? '#7ecaff' : '#ffb020'} /> : null}
    </group>
  );
}

/** Unit-cube outline that never captures pointer rays. */
function OutlineBox({ color }: { color: string }) {
  return (
    <mesh raycast={() => null}>
      <boxGeometry args={[1.004, 1.004, 1.004]} />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      <Edges color={color} />
    </mesh>
  );
}
