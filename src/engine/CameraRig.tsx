/**
 * Camera management: perspective orbit (3D), orthographic top-down (2D),
 * camera presets (front/top/iso) and frame-selection. Exposes imperative
 * hooks through cameraBus for toolbar buttons outside the Canvas.
 */
import { useEffect, useRef } from 'react';
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { AABB } from '@core/index';
import { useScene } from '@ui/store';
import { cameraBus, pointerBridge } from './registry';

export function CameraRig() {
  const viewMode = useScene((s) => s.viewMode);
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);

  // Bridge for DOM-level raycasts (HTML5 drag-and-drop ghost placement).
  useEffect(() => {
    pointerBridge.camera = camera;
    pointerBridge.element = gl.domElement;
    return () => {
      pointerBridge.camera = null;
      pointerBridge.element = null;
    };
  }, [camera, gl]);

  useEffect(() => {
    cameraBus.setPreset = (preset) => {
      const controls = controlsRef.current;
      if (!controls) return;
      const cam = controls.object;
      controls.target.set(0, 0, 0);
      if (preset === 'iso') cam.position.set(6, 5, 7);
      if (preset === 'front') cam.position.set(0, 1.6, 9);
      if (preset === 'top') cam.position.set(0, 12, 0.001);
      controls.update();
    };
    cameraBus.frame = (box: AABB) => {
      const controls = controlsRef.current;
      if (!controls) return;
      const cam = controls.object;
      const cx = (box.min.x + box.max.x) / 2;
      const cy = (box.min.y + box.max.y) / 2;
      const cz = (box.min.z + box.max.z) / 2;
      const size = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
      const dist = Math.max(2, size * 2.2);
      controls.target.set(cx, cy, cz);
      const dir = cam.position.clone().sub(controls.target).normalize();
      if (dir.lengthSq() < 0.01) dir.set(0.6, 0.5, 0.7).normalize();
      cam.position.copy(controls.target.clone().add(dir.multiplyScalar(dist)));
      controls.update();
    };
    return () => {
      cameraBus.setPreset = null;
      cameraBus.frame = null;
    };
  }, []);

  return (
    <>
      {viewMode === '3d' ? (
        <PerspectiveCamera makeDefault position={[6, 5, 7]} fov={50} near={0.05} far={200} />
      ) : (
        <OrthographicCamera makeDefault position={[0, 20, 0]} zoom={60} near={0.1} far={100} />
      )}
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        minDistance={0.5}
        maxDistance={60}
        enableRotate={viewMode === '3d'}
        maxPolarAngle={Math.PI / 2 - 0.02}
      />
    </>
  );
}
