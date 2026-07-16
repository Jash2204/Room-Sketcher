/**
 * Translucent placement preview: green-ish when valid, red when invalid
 * (collision / outside room / no valid wall). Committing is the store's job.
 */
import { useScene } from '@ui/store';

export function GhostPreview() {
  const ghost = useScene((s) => s.ghost);
  const preset = useScene((s) => (ghost ? s.resolvePreset(ghost.presetId) : undefined));
  if (!ghost || !preset) return null;
  const { w, h, d } = { ...preset.defaultDims };
  return (
    <group
      position={[ghost.position.x, ghost.position.y, ghost.position.z]}
      rotation={[0, ghost.yaw, 0, 'YXZ']}
    >
      <mesh>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial
          color={ghost.valid ? '#4ade80' : '#ef4444'}
          transparent
          opacity={0.45}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}
