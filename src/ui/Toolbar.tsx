/**
 * Top toolbar: project actions, undo/redo, gizmo modes, view toggle,
 * camera presets, and option toggles.
 */
import { useRef, useState } from 'react';
import { activeRoom, serializeProject, deserializeProject } from '@core/index';
import { useScene } from '@ui/store';
import { cameraBus } from '@engine/registry';
import { saveProjectNow } from '@persistence/autosave';
import { ProjectsDialog } from './ProjectsDialog';
import { BomDialog } from './BomDialog';
import { frameCurrentSelection } from './frame';

export function Toolbar() {
  const project = useScene((s) => s.project);
  const selection = useScene((s) => s.selection);
  const gizmoMode = useScene((s) => s.gizmoMode);
  const viewMode = useScene((s) => s.viewMode);
  const editorMode = useScene((s) => s.editorMode);
  const canUndo = useScene((s) => s.canUndo);
  const canRedo = useScene((s) => s.canRedo);
  const options = useScene((s) => s.options);
  const [showProjects, setShowProjects] = useState(false);
  const [showBom, setShowBom] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const s = useScene.getState;

  const exportJson = () => {
    try {
      const json = serializeProject(project);
      const blob = new Blob([json], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${project.name.replace(/[^\w\- ]+/g, '') || 'room'}.roomsketcher.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      s().toast('error', `Export failed: ${err instanceof Error ? err.message : 'unknown error'}`);
    }
  };

  const importJson = async (file: File) => {
    const text = await file.text();
    const known = new Set(
      s()
        .allPresets()
        .map((p) => p.id),
    );
    const result = deserializeProject(text, known);
    if (!result.ok) {
      s().toast('error', result.error);
      return;
    }
    for (const w of result.warnings) s().toast('warn', w);
    s().loadProjectData(result.project);
    void saveProjectNow(result.project);
    s().toast('info', `Imported “${result.project.name}”.`);
  };

  return (
    <div className="toolbar">
      <span className="logo">RoomSketcher</span>
      <ProjectNameInput key={project.id} name={project.name} />
      <div className="tb-sep" />
      <button onClick={() => setShowProjects(true)} title="Projects">
        📂 Projects
      </button>
      <button onClick={exportJson} title="Export layout as JSON">
        ⭳ Export
      </button>
      <button onClick={() => fileRef.current?.click()} title="Import layout JSON">
        ⭱ Import
      </button>
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void importJson(f);
          e.target.value = '';
        }}
      />
      <button onClick={() => setShowBom(true)} title="Shopping list / bill of materials">
        🧾 List
      </button>
      <div className="tb-sep" />
      <button disabled={!canUndo} onClick={() => s().undo()} title="Undo (Ctrl+Z)">
        ↩
      </button>
      <button disabled={!canRedo} onClick={() => s().redo()} title="Redo (Ctrl+Shift+Z)">
        ↪
      </button>
      <div className="tb-sep" />
      <button
        className={editorMode === 'furnish' ? 'active' : ''}
        onClick={() => s().setEditorMode('furnish')}
        title="Furnish: place and edit furniture"
      >
        🛋 Furnish
      </button>
      <button
        className={editorMode === 'walls' ? 'active' : ''}
        onClick={() => s().setEditorMode('walls')}
        title="Walls: select walls, resize, add/remove"
      >
        🧱 Walls
      </button>
      {editorMode === 'furnish' ? (
        <>
          <div className="tb-sep" />
          <button
            className={gizmoMode === 'translate' ? 'active' : ''}
            onClick={() => s().setGizmoMode('translate')}
            title="Move (T)"
          >
            ↔ Move
          </button>
          <button
            className={gizmoMode === 'rotate' ? 'active' : ''}
            onClick={() => s().setGizmoMode('rotate')}
            title="Rotate (R)"
          >
            ↺ Rotate
          </button>
          <button
            className={gizmoMode === 'scale' ? 'active' : ''}
            onClick={() => s().setGizmoMode('scale')}
            title="Scale (S)"
          >
            ⤢ Scale
          </button>
          <div className="tb-sep" />
          <button
            disabled={selection.length === 0}
            onClick={() => s().duplicateSelection()}
            title="Duplicate (D)"
          >
            ⧉
          </button>
          <button
            disabled={selection.length === 0}
            onClick={() => s().removeSelection()}
            title="Delete (Del)"
            className="danger"
          >
            🗑
          </button>
        </>
      ) : null}
      <div className="tb-sep" />
      <button
        className={viewMode === '3d' ? 'active' : ''}
        onClick={() => s().setViewMode('3d')}
        title="3D orbit view"
      >
        3D
      </button>
      <button
        className={viewMode === '2d' ? 'active' : ''}
        onClick={() => s().setViewMode('2d')}
        title="2D floor plan"
      >
        2D
      </button>
      <button onClick={() => cameraBus.setPreset?.('iso')} title="Isometric camera">
        Iso
      </button>
      <button onClick={() => cameraBus.setPreset?.('front')} title="Front camera">
        Front
      </button>
      <button onClick={() => cameraBus.recenter?.()} title="Recentre view (Home)">
        ⌂ Recenter
      </button>
      <button onClick={frameCurrentSelection} title="Frame selection (F)">
        ⌖
      </button>
      <div className="tb-spacer" />
      <label className="check" title="Snap positions to the grid">
        <input
          type="checkbox"
          checked={options.gridSnap > 0}
          onChange={(e) => s().setOptions({ gridSnap: e.target.checked ? 0.05 : 0 })}
        />
        Grid
      </label>
      <label className="check" title="Snap edges/centres to nearby items and walls">
        <input
          type="checkbox"
          checked={options.edgeSnap}
          onChange={(e) => s().setOptions({ edgeSnap: e.target.checked })}
        />
        Edges
      </label>
      <label className="check" title="Keep items inside the room">
        <input
          type="checkbox"
          checked={options.keepInRoom}
          onChange={(e) => s().setOptions({ keepInRoom: e.target.checked })}
        />
        In room
      </label>
      <label className="check" title="Show clearance zones and violations">
        <input
          type="checkbox"
          checked={options.showClearances}
          onChange={(e) => s().setOptions({ showClearances: e.target.checked })}
        />
        Clearance
      </label>
      <label className="check" title="Show dimensions of the selected item">
        <input
          type="checkbox"
          checked={options.showMeasurements}
          onChange={(e) => s().setOptions({ showMeasurements: e.target.checked })}
        />
        Measure
      </label>
      <select
        className="select"
        value={options.collisionMode}
        onChange={(e) =>
          s().setOptions({ collisionMode: e.target.value as typeof options.collisionMode })
        }
        title="Collision handling"
        aria-label="Collision handling"
      >
        <option value="off">Collisions: off</option>
        <option value="warn">Collisions: warn</option>
        <option value="block">Collisions: block</option>
      </select>
      <select
        className="select"
        value={activeRoom(project).units}
        onChange={(e) => s().setUnits(e.target.value as ReturnType<typeof activeRoom>['units'])}
        title="Display units"
        aria-label="Display units"
      >
        <option value="m">m</option>
        <option value="cm">cm</option>
        <option value="mm">mm</option>
        <option value="ft-in">ft-in</option>
      </select>
      {showProjects ? <ProjectsDialog onClose={() => setShowProjects(false)} /> : null}
      {showBom ? <BomDialog onClose={() => setShowBom(false)} /> : null}
    </div>
  );
}

/** Rename commits once on blur/Enter (one undoable command, not per keystroke). */
function ProjectNameInput({ name }: { name: string }) {
  const [text, setText] = useState(name);
  const [prevName, setPrevName] = useState(name);
  if (name !== prevName) {
    // Reset local draft when the store name changes (derived-state pattern).
    setPrevName(name);
    setText(name);
  }
  const commit = () => useScene.getState().renameProject(text);
  return (
    <input
      className="project-name"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        e.stopPropagation();
      }}
      aria-label="Project name"
    />
  );
}
