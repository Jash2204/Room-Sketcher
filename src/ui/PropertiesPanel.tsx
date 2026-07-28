/**
 * Right-hand properties panel: live bidirectional numeric editing for the
 * primary selection, align/distribute for multi-selections. Every edit goes
 * through /core (clamping, resting-Y) — typed commits are single commands,
 * scrubs coalesce via the gesture protocol.
 */
import { useState } from 'react';
import type { PlacedItem } from '@shared/types';
import {
  activeRoom,
  degToRad,
  radToDeg,
  normalizeDeg,
  clampDims,
  resolveRestingY,
  metresToUnit,
  unitToMetres,
  parseLength,
  formatLength,
  unitSuffix,
} from '@core/index';
import { useScene } from '@ui/store';
import { NumberField } from './NumberField';
import { WallPropertiesPanel } from './WallPropertiesPanel';

export function PropertiesPanel() {
  const editorMode = useScene((s) => s.editorMode);
  const selection = useScene((s) => s.selection);
  const item = useScene((s) =>
    s.selection.length > 0
      ? s.project.items.find((i) => i.instanceId === s.selection[s.selection.length - 1])
      : undefined,
  );

  if (editorMode === 'walls') return <WallPropertiesPanel />;

  if (selection.length === 0 || !item) {
    return (
      <div className="panel props-panel">
        <div className="panel-title">Properties</div>
        <div className="props-empty">Select an item to edit it</div>
      </div>
    );
  }
  return (
    <div className="panel props-panel">
      <div className="panel-title">Properties</div>
      {selection.length > 1 ? <MultiSelectTools count={selection.length} /> : null}
      <ItemProperties item={item} />
    </div>
  );
}

function MultiSelectTools({ count }: { count: number }) {
  const applyAlign = useScene((s) => s.applyAlign);
  const applyDistribute = useScene((s) => s.applyDistribute);
  const applyAlignToWall = useScene((s) => s.applyAlignToWall);
  const groupSelection = useScene((s) => s.groupSelection);
  const ungroupSelection = useScene((s) => s.ungroupSelection);
  return (
    <div className="prop-group">
      <div className="prop-group-title">{count} selected</div>
      <div className="btn-row">
        <button onClick={() => applyAlign('x', 'min')} title="Align left edges">
          ⇤ X
        </button>
        <button onClick={() => applyAlign('x', 'center')} title="Align X centres">
          ⇔ X
        </button>
        <button onClick={() => applyAlign('x', 'max')} title="Align right edges">
          ⇥ X
        </button>
        <button onClick={() => applyAlign('z', 'min')} title="Align back edges">
          ⇤ Z
        </button>
        <button onClick={() => applyAlign('z', 'center')} title="Align Z centres">
          ⇔ Z
        </button>
        <button onClick={() => applyAlign('z', 'max')} title="Align front edges">
          ⇥ Z
        </button>
      </div>
      <div className="btn-row">
        <button onClick={() => applyDistribute('x')} title="Distribute evenly along X">
          ⋯ X
        </button>
        <button onClick={() => applyDistribute('z')} title="Distribute evenly along Z">
          ⋯ Z
        </button>
        <button onClick={applyAlignToWall} title="Push each item to its nearest wall">
          ⇥ Wall
        </button>
      </div>
      <div className="btn-row">
        <button onClick={groupSelection}>Group</button>
        <button onClick={ungroupSelection}>Ungroup</button>
      </div>
    </div>
  );
}

/** Per-item configuration: rename and recolour (with reset-to-default). */
function AppearanceGroup({ item, defaultColor }: { item: PlacedItem; defaultColor: string }) {
  const id = item.instanceId;
  const locked = item.locked === true;
  const [nameDraft, setNameDraft] = useState(item.name ?? '');
  const [prevId, setPrevId] = useState(id);
  if (id !== prevId) {
    setPrevId(id);
    setNameDraft(item.name ?? '');
  }

  const commitName = () => {
    const trimmed = nameDraft.trim();
    const next = trimmed === '' ? undefined : trimmed;
    if (next === (item.name ?? undefined)) return;
    useScene.getState().setItemProps(id, { name: next }, 'rename item');
  };

  return (
    <div className="prop-group">
      <div className="prop-group-title">Appearance</div>
      <div className="numfield">
        <span className="numfield-label">Name</span>
        <input
          className="numfield-input"
          value={nameDraft}
          disabled={locked}
          placeholder="(default)"
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            e.stopPropagation();
          }}
          aria-label="Item name"
        />
      </div>
      <div className="prop-row-color">
        <span className="numfield-label">Colour</span>
        <input
          type="color"
          disabled={locked}
          value={item.color ?? defaultColor}
          onChange={(e) =>
            useScene.getState().setItemProps(id, { color: e.target.value }, 'recolour')
          }
          aria-label="Item colour"
        />
        {item.color ? (
          <button
            className="mini"
            disabled={locked}
            onClick={() =>
              useScene.getState().setItemProps(id, { color: undefined }, 'reset colour')
            }
            title="Use the preset's default colour"
          >
            Reset
          </button>
        ) : null}
      </div>
    </div>
  );
}

function ItemProperties({ item }: { item: PlacedItem }) {
  const units = useScene((s) => activeRoom(s.project).units);
  const preset = useScene((s) => s.resolvePreset(item.presetId));
  const setItemProps = useScene((s) => s.setItemProps);
  const setItemDims = useScene((s) => s.setItemDims);
  const beginGesture = useScene((s) => s.beginGesture);
  const transient = useScene((s) => s.transient);
  const endGesture = useScene((s) => s.endGesture);
  const toggleLock = useScene((s) => s.toggleLockSelection);

  const id = item.instanceId;
  const locked = item.locked === true;
  const isWall = item.mountWallId !== undefined;
  const lengthField = (metres: number) => metresToUnit(metres, units);
  const lengthParse = (text: string) => {
    const m = parseLength(text, units);
    return m === null ? null : m;
  };

  // ── position handlers ──────────────────────────────────────────────
  const commitPosition = (axis: 'x' | 'y' | 'z', displayValue: number) => {
    const metres = units === 'ft-in' ? displayValue : unitToMetres(displayValue, units);
    setItemProps(id, { position: { ...item.position, [axis]: metres } }, `set ${axis}`);
  };
  const scrubPosition = (axis: 'x' | 'y' | 'z') => (displayValue: number) => {
    const s = useScene.getState();
    const current = s.project.items.find((i) => i.instanceId === id);
    if (!current) return;
    const metres = units === 'ft-in' ? displayValue : unitToMetres(displayValue, units);
    transient([{ id, after: { position: { ...current.position, [axis]: metres } } }]);
  };

  // ── rotation handlers (degrees at the UI edge) ─────────────────────
  const rotKeys = { yaw: 'y', pitch: 'x', roll: 'z' } as const;
  const commitRotation = (which: keyof typeof rotKeys, deg: number) => {
    const s = useScene.getState();
    const current = s.project.items.find((i) => i.instanceId === id);
    if (!current) return;
    const rotationEuler = {
      ...current.rotationEuler,
      [rotKeys[which]]: degToRad(normalizeDeg(deg)),
    };
    const draft = { ...current, rotationEuler };
    setItemProps(
      id,
      { rotationEuler, position: { ...current.position, y: resolveRestingY(s.project, draft) } },
      `set ${which}`,
    );
  };
  const scrubRotation = (which: keyof typeof rotKeys) => (deg: number) => {
    const s = useScene.getState();
    const current = s.project.items.find((i) => i.instanceId === id);
    if (!current) return;
    const rotationEuler = { ...current.rotationEuler, [rotKeys[which]]: degToRad(deg) };
    const draft = { ...current, rotationEuler };
    transient([
      {
        id,
        after: {
          rotationEuler,
          position: { ...current.position, y: resolveRestingY(s.project, draft) },
        },
      },
    ]);
  };

  // ── dims handlers ──────────────────────────────────────────────────
  const commitDim = (axis: 'w' | 'd' | 'h', displayValue: number) => {
    const metres = units === 'ft-in' ? displayValue : unitToMetres(displayValue, units);
    setItemDims(id, { ...item.dims, [axis]: metres }, `set ${axis}`);
  };
  const scrubDim = (axis: 'w' | 'd' | 'h') => (displayValue: number) => {
    const s = useScene.getState();
    const current = s.project.items.find((i) => i.instanceId === id);
    if (!current) return;
    const metres = units === 'ft-in' ? displayValue : unitToMetres(displayValue, units);
    const dims = clampDims({ ...current.dims, [axis]: metres }, s.resolvePreset(current.presetId));
    const draft = { ...current, dims };
    transient([
      {
        id,
        after: { dims, position: { ...current.position, y: resolveRestingY(s.project, draft) } },
      },
    ]);
  };

  const scrubStep = units === 'mm' ? 5 : units === 'cm' ? 0.5 : 0.01;
  const lengthFormat = (v: number) =>
    units === 'ft-in'
      ? formatLength(v, 'ft-in')
      : v.toFixed(units === 'mm' ? 0 : units === 'cm' ? 1 : 2);
  const gesture = (label: string) => ({
    onScrubStart: beginGesture,
    onScrubEnd: () => endGesture(label),
  });

  const lengthProps = {
    suffix: unitSuffix(units),
    step: scrubStep,
    parse: lengthParse,
    format: lengthFormat,
    disabled: locked,
  };
  // NumberField works in display space; for ft-in we scrub in metres directly.
  const display = (m: number) => (units === 'ft-in' ? m : lengthField(m));

  return (
    <>
      <div className="prop-group">
        <div className="prop-group-title">
          {item.name ?? preset?.name ?? item.presetId}
          {!preset ? <span className="prop-warn"> (unknown preset)</span> : null}
        </div>
        <div className="btn-row">
          <button onClick={toggleLock}>{locked ? '🔓 Unlock' : '🔒 Lock'}</button>
          <label className="check">
            <input
              type="checkbox"
              checked={item.snapToFloor}
              disabled={locked || isWall}
              onChange={(e) => {
                const snapToFloor = e.target.checked;
                const s = useScene.getState();
                const current = s.project.items.find((i) => i.instanceId === id);
                if (!current) return;
                const draft = { ...current, snapToFloor };
                setItemProps(
                  id,
                  {
                    snapToFloor,
                    position: snapToFloor
                      ? { ...current.position, y: resolveRestingY(s.project, draft) }
                      : current.position,
                  },
                  'snap to floor',
                );
              }}
            />
            Snap to floor
          </label>
        </div>
      </div>

      <AppearanceGroup item={item} defaultColor={preset?.color ?? '#6b7280'} />

      <div className="prop-group">
        <div className="prop-group-title">Position</div>
        <NumberField
          label="X"
          {...lengthProps}
          value={display(item.position.x)}
          onCommit={(v) => commitPosition('x', v)}
          onScrub={scrubPosition('x')}
          {...gesture('scrub x')}
        />
        <NumberField
          label="Y"
          {...lengthProps}
          disabled={locked || item.snapToFloor || item.supportId !== undefined || isWall}
          value={display(item.position.y)}
          onCommit={(v) => commitPosition('y', v)}
          onScrub={scrubPosition('y')}
          {...gesture('scrub y')}
        />
        <NumberField
          label="Z"
          {...lengthProps}
          value={display(item.position.z)}
          onCommit={(v) => commitPosition('z', v)}
          onScrub={scrubPosition('z')}
          {...gesture('scrub z')}
        />
        {isWall ? (
          <NumberField
            label="Height off floor"
            {...lengthProps}
            value={display(item.mountHeight ?? 0)}
            onCommit={(v) => {
              const metres = units === 'ft-in' ? v : unitToMetres(v, units);
              const s = useScene.getState();
              const current = s.project.items.find((i) => i.instanceId === id);
              if (!current) return;
              const mh = Math.max(
                0,
                Math.min(metres, activeRoom(s.project).height - current.dims.h),
              );
              setItemProps(
                id,
                { mountHeight: mh, position: { ...current.position, y: mh + current.dims.h / 2 } },
                'mount height',
              );
            }}
          />
        ) : null}
      </div>

      <div className="prop-group">
        <div className="prop-group-title">Rotation</div>
        <NumberField
          label="Yaw"
          suffix="°"
          step={1}
          decimals={0}
          disabled={locked}
          value={Math.round(normalizeDeg(radToDeg(item.rotationEuler.y)))}
          onCommit={(v) => commitRotation('yaw', v)}
          onScrub={scrubRotation('yaw')}
          {...gesture('scrub yaw')}
        />
        <NumberField
          label="Pitch"
          suffix="°"
          step={1}
          decimals={0}
          disabled={locked || isWall}
          value={Math.round(normalizeDeg(radToDeg(item.rotationEuler.x)))}
          onCommit={(v) => commitRotation('pitch', v)}
          onScrub={scrubRotation('pitch')}
          {...gesture('scrub pitch')}
        />
        <NumberField
          label="Roll"
          suffix="°"
          step={1}
          decimals={0}
          disabled={locked || isWall}
          value={Math.round(normalizeDeg(radToDeg(item.rotationEuler.z)))}
          onCommit={(v) => commitRotation('roll', v)}
          onScrub={scrubRotation('roll')}
          {...gesture('scrub roll')}
        />
      </div>

      <div className="prop-group">
        <div className="prop-group-title">Dimensions</div>
        <NumberField
          label="W"
          {...lengthProps}
          value={display(item.dims.w)}
          onCommit={(v) => commitDim('w', v)}
          onScrub={scrubDim('w')}
          {...gesture('scrub width')}
        />
        <NumberField
          label="D"
          {...lengthProps}
          value={display(item.dims.d)}
          onCommit={(v) => commitDim('d', v)}
          onScrub={scrubDim('d')}
          {...gesture('scrub depth')}
        />
        <NumberField
          label="H"
          {...lengthProps}
          value={display(item.dims.h)}
          onCommit={(v) => commitDim('h', v)}
          onScrub={scrubDim('h')}
          {...gesture('scrub height')}
        />
      </div>
    </>
  );
}
