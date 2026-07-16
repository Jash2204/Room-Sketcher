/**
 * Imperative bridges between React components (registered inside the Canvas)
 * and UI controls outside it. Kept deliberately tiny.
 */
import type { Object3D, Camera } from 'three';
import type { AABB } from '@core/index';

/** instanceId → live three.js group for gizmo attachment. */
export const objectRegistry = new Map<string, Object3D>();

export type CameraPreset = 'iso' | 'front' | 'top';

interface CameraBus {
  setPreset: ((preset: CameraPreset) => void) | null;
  frame: ((box: AABB) => void) | null;
}

export const cameraBus: CameraBus = { setPreset: null, frame: null };

/** Set from inside the Canvas so DOM drag events can raycast to the floor. */
interface PointerBridge {
  camera: Camera | null;
  element: HTMLCanvasElement | null;
}

export const pointerBridge: PointerBridge = { camera: null, element: null };
