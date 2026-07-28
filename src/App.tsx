/**
 * Application shell: layout, HTML5 drag-and-drop ghost placement over the
 * viewport, startup session restore + autosave.
 */
import { useEffect, useRef } from 'react';
import { SceneCanvas } from '@engine/SceneCanvas';
import { clientToFloor } from '@engine/ghost';
import { computeGhost } from '@engine/ghost';
import { useScene } from '@ui/store';
import { Toolbar } from '@ui/Toolbar';
import { RoomTabs } from '@ui/RoomTabs';
import { CataloguePanel } from '@ui/CataloguePanel';
import { PropertiesPanel } from '@ui/PropertiesPanel';
import { StatsBar } from '@ui/StatsBar';
import { Toasts } from '@ui/Toasts';
import { useShortcuts } from '@ui/useShortcuts';
import { frameCurrentSelection } from '@ui/frame';
import { restoreSession, startAutosave, saveProjectNow } from '@persistence/autosave';

export default function App() {
  const bootRef = useRef(false);
  useShortcuts(frameCurrentSelection);

  useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    void (async () => {
      const restored = await restoreSession();
      if (!restored) await saveProjectNow(useScene.getState().project);
      startAutosave();
    })();
  }, []);

  const onDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('application/x-roomsketcher-preset')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const s = useScene.getState();
    const ghost = s.ghost;
    if (!ghost) return;
    const preset = s.resolvePreset(ghost.presetId);
    if (!preset) return;
    const point = clientToFloor(e.clientX, e.clientY);
    if (!point) return;
    s.setGhost(computeGhost(preset, point, s.project, s.resolvePreset, s.options));
  };

  const onDrop = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('application/x-roomsketcher-preset')) return;
    e.preventDefault();
    useScene.getState().commitGhost();
  };

  const onDragEnd = () => {
    // Drag cancelled outside the viewport.
    const s = useScene.getState();
    if (s.ghost) s.setGhost(null);
  };

  return (
    <div className="app" onDragEnd={onDragEnd}>
      <Toolbar />
      <RoomTabs />
      <div className="main">
        <CataloguePanel />
        <div className="viewport" onDragOver={onDragOver} onDrop={onDrop}>
          <SceneCanvas />
        </div>
        <PropertiesPanel />
      </div>
      <StatsBar />
      <Toasts />
    </div>
  );
}
