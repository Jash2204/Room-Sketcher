/**
 * Frame-selection helper shared by the toolbar button and the F shortcut.
 */
import { itemAABB, type AABB } from '@core/index';
import { cameraBus } from '@engine/registry';
import { useScene } from '@ui/store';

export function frameCurrentSelection(): void {
  const s = useScene.getState();
  const selected = s.project.items.filter((i) => s.selection.includes(i.instanceId));
  const boxes = (selected.length > 0 ? selected : s.project.items).map(itemAABB);
  if (boxes.length === 0) {
    cameraBus.setPreset?.('iso');
    return;
  }
  const box: AABB = boxes.reduce((acc, b) => ({
    min: {
      x: Math.min(acc.min.x, b.min.x),
      y: Math.min(acc.min.y, b.min.y),
      z: Math.min(acc.min.z, b.min.z),
    },
    max: {
      x: Math.max(acc.max.x, b.max.x),
      y: Math.max(acc.max.y, b.max.y),
      z: Math.max(acc.max.z, b.max.z),
    },
  }));
  cameraBus.frame?.(box);
}
