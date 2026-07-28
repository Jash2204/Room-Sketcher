/**
 * Camera management: perspective orbit (3D), orthographic top-down (2D),
 * camera presets (front/top/iso) and frame-selection. Exposes imperative
 * hooks through cameraBus for toolbar buttons outside the Canvas.
 */
import { useEffect, useRef } from 'react';
import { OrbitControls, OrthographicCamera, PerspectiveCamera } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import { Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { activeRoom, projectBounds, type AABB } from '@core/index';
import { useScene } from '@ui/store';
import { cameraBus, pointerBridge } from './registry';

/** How far past the room edge the view target may pan (metres). */
const PAN_MARGIN = 4;
/** Metres moved per arrow-key press, scaled by room size. */
const PAN_STEP = 0.5;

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

    // Arrow-key panning: move BOTH the orbit target and the camera by the same
    // ground-plane vector (so the view slides without rotating), then clamp the
    // target inside the room's bounds + margin so the user can never fly away.
    const forwardDir = new Vector3();
    const rightDir = new Vector3();
    const move = new Vector3();
    cameraBus.pan = (forward, right) => {
      const controls = controlsRef.current;
      if (!controls) return;
      const cam = controls.object;
      const proj = useScene.getState().project;
      const bounds = projectBounds(proj);
      const active = activeRoom(proj);
      const spanX = bounds.maxX - bounds.minX;
      const spanZ = bounds.maxZ - bounds.minZ;
      const step = PAN_STEP * Math.max(1, Math.min(2.5, Math.max(spanX, spanZ) / 4));

      // Camera forward projected onto the ground plane.
      cam.getWorldDirection(forwardDir);
      forwardDir.y = 0;
      if (forwardDir.lengthSq() < 1e-6) forwardDir.set(0, 0, -1);
      forwardDir.normalize();
      rightDir.set(forwardDir.z, 0, -forwardDir.x); // 90° clockwise on the ground

      move.set(0, 0, 0);
      move.addScaledVector(forwardDir, forward * step);
      move.addScaledVector(rightDir, right * step);

      // Bounds in the rendered frame (active room at world origin): all rooms'
      // world extents shifted by -activeOrigin, padded by the margin.
      const minX = bounds.minX - active.origin.x - PAN_MARGIN;
      const maxX = bounds.maxX - active.origin.x + PAN_MARGIN;
      const minZ = bounds.minZ - active.origin.z - PAN_MARGIN;
      const maxZ = bounds.maxZ - active.origin.z + PAN_MARGIN;
      const nextTx = Math.max(minX, Math.min(maxX, controls.target.x + move.x));
      const nextTz = Math.max(minZ, Math.min(maxZ, controls.target.z + move.z));
      move.x = nextTx - controls.target.x;
      move.z = nextTz - controls.target.z;

      controls.target.x = nextTx;
      controls.target.z = nextTz;
      cam.position.x += move.x;
      cam.position.z += move.z;
      controls.update();
    };

    cameraBus.recenter = () => {
      const controls = controlsRef.current;
      if (!controls) return;
      const cam = controls.object;
      controls.target.set(0, 0, 0);
      if (useScene.getState().viewMode === '3d') cam.position.set(6, 5, 7);
      else cam.position.set(0, 20, 0.001);
      controls.update();
    };

    return () => {
      cameraBus.setPreset = null;
      cameraBus.frame = null;
      cameraBus.pan = null;
      cameraBus.recenter = null;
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
