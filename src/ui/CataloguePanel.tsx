/**
 * Left sidebar: room setup + searchable furniture bank + custom presets.
 * Items support HTML5 drag-to-place (ghost preview over the viewport) and
 * click-to-arm placement as the keyboard-accessible fallback.
 */
import { useMemo, useState } from 'react';
import type { Category, CustomPreset, FurniturePreset, RoomCorner, RoomCut } from '@shared/types';
import { activeRoom, formatLength, metresToUnit, parseLength, unitToMetres } from '@core/index';
import { CATEGORY_LABELS, CATEGORY_ORDER } from '@catalogue/presets';
import { useScene } from '@ui/store';
import { saveCustomPreset, deleteCustomPreset } from '@persistence/local';
import { NumberField } from './NumberField';

export function CataloguePanel() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Category | 'all'>('all');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const allPresets = useScene((s) => s.allPresets);
  const customPresets = useScene((s) => s.customPresets);
  const ghost = useScene((s) => s.ghost);

  // Only show category chips that actually have items (built-in + custom).
  const activeCategories = useMemo(() => {
    const present = new Set(allPresets().map((p) => p.category));
    return CATEGORY_ORDER.filter((c) => present.has(c));
  }, [allPresets, customPresets]); // eslint-disable-line react-hooks/exhaustive-deps

  const presets = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allPresets().filter((p) => {
      if (category !== 'all' && p.category !== category) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.category.includes(q) ||
        p.tags?.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [query, category, allPresets, customPresets]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="panel catalogue-panel">
      <RoomSection />
      <div className="panel-title">
        Furniture <span className="count-pill">{presets.length}</span>
        <button
          className="mini"
          onClick={() => setShowCustomForm((v) => !v)}
          title="Create a custom item"
        >
          {showCustomForm ? '×' : '+ Custom'}
        </button>
      </div>
      {showCustomForm ? <CustomPresetForm onDone={() => setShowCustomForm(false)} /> : null}
      <input
        className="search"
        placeholder="Search…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search furniture"
      />
      <div className="cat-chips">
        <button
          className={`chip${category === 'all' ? ' active' : ''}`}
          onClick={() => setCategory('all')}
        >
          All
        </button>
        {activeCategories.map((c) => (
          <button
            key={c}
            className={`chip${category === c ? ' active' : ''}`}
            onClick={() => setCategory(c)}
          >
            {CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      {ghost ? (
        <div className="hint">Click in the room to place · Esc to cancel</div>
      ) : (
        <div className="hint">Drag into the room, or click to arm placement</div>
      )}
      <div className="catalogue-list" role="list">
        {presets.map((preset) => (
          <CatalogueItem key={preset.id} preset={preset} />
        ))}
      </div>
    </div>
  );
}

function CatalogueItem({ preset }: { preset: FurniturePreset }) {
  const units = useScene((s) => activeRoom(s.project).units);
  const custom = 'custom' in preset && (preset as CustomPreset).custom;
  const { w, d, h } = preset.defaultDims;

  const arm = () => {
    const s = useScene.getState();
    s.setGhost({
      presetId: preset.id,
      position: { x: 0, y: h / 2, z: 0 },
      yaw: 0,
      valid: false,
    });
  };

  return (
    <div
      className="catalogue-item"
      role="listitem"
      tabIndex={0}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('application/x-roomsketcher-preset', preset.id);
        e.dataTransfer.effectAllowed = 'copy';
        arm();
      }}
      onClick={arm}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          // Keyboard path: place directly at the room centre.
          const s = useScene.getState();
          s.placePreset(preset.id, { position: { x: 0, y: h / 2, z: 0 }, yaw: 0 });
        }
      }}
      title={`${preset.name} — drag into the room`}
    >
      <span className="swatch" style={{ background: preset.color ?? '#666' }} />
      <span className="ci-info">
        <span className="ci-name">
          {preset.name}
          {preset.mount === 'wall' ? ' 🧱' : ''}
          {custom ? ' ✳' : ''}
        </span>
        <span className="ci-dims">
          {formatLength(w, units)} × {formatLength(d, units)} × {formatLength(h, units)}
        </span>
      </span>
      {custom ? (
        <button
          className="mini danger"
          onClick={(e) => {
            e.stopPropagation();
            void deleteCustomPreset(preset.id);
          }}
          title="Delete custom preset"
        >
          ×
        </button>
      ) : null}
    </div>
  );
}

function RoomSection() {
  const room = useScene((s) => activeRoom(s.project));
  const setRoom = useScene((s) => s.setRoom);
  const setRoomAppearance = useScene((s) => s.setRoomAppearance);
  const units = room.units;

  const field = (label: string, key: 'width' | 'depth' | 'height') => (
    <NumberField
      label={label}
      value={units === 'ft-in' ? room[key] : metresToUnit(room[key], units)}
      suffix={units === 'ft-in' ? '' : units}
      step={units === 'mm' ? 50 : units === 'cm' ? 5 : 0.1}
      format={(v) =>
        units === 'ft-in' ? formatLength(v, 'ft-in') : v.toFixed(units === 'mm' ? 0 : 1)
      }
      parse={(t) => parseLength(t, units)}
      onCommit={(v) => setRoom({ [key]: units === 'ft-in' ? v : unitToMetres(v, units) })}
    />
  );

  return (
    <div className="prop-group room-section">
      <div className="panel-title">Room</div>
      {field('Width', 'width')}
      {field('Depth', 'depth')}
      {field('Height', 'height')}
      <div className="btn-row">
        <label className="check">
          Floor
          <input
            type="color"
            value={room.floorColor ?? '#2a2a3e'}
            onChange={(e) => setRoomAppearance({ floorColor: e.target.value })}
            aria-label="Floor colour"
          />
        </label>
        <label className="check">
          Walls
          <input
            type="color"
            value={room.wallColor ?? '#233a5e'}
            onChange={(e) => setRoomAppearance({ wallColor: e.target.value })}
            aria-label="Wall colour"
          />
        </label>
      </div>
      <CutOutEditor />
    </div>
  );
}

const CORNER_LABELS: Record<RoomCorner, string> = {
  nw: 'Back-left',
  ne: 'Back-right',
  sw: 'Front-left',
  se: 'Front-right',
};

/**
 * Non-rectangular rooms: subtract rectangular cut-outs anchored to corners
 * (a closet, an entry step, an L-notch). Several cuts may share a corner —
 * they union into staircase shapes.
 */
function CutOutEditor() {
  const room = useScene((s) => activeRoom(s.project));
  const setRoom = useScene((s) => s.setRoom);
  const setEditorMode = useScene((s) => s.setEditorMode);
  const units = room.units;
  const cuts = room.cuts ?? [];

  // A room shaped in the Wall editor has an authoritative floorPlan but no
  // cuts. Editing cuts here would rebuild from the bounding rectangle and
  // silently discard that custom shape — so point the user to the Wall editor.
  const isCustomShape = room.floorPlan !== undefined && (room.cuts?.length ?? 0) === 0;
  if (isCustomShape) {
    return (
      <div className="cutouts">
        <div className="cutouts-title">Cut-outs</div>
        <div className="wall-hint">
          This room was shaped in the Wall editor. Use{' '}
          <button className="link-inline" onClick={() => setEditorMode('walls')}>
            🧱 Walls
          </button>{' '}
          to change it.
        </div>
      </div>
    );
  }

  const display = (m: number) => (units === 'ft-in' ? m : metresToUnit(m, units));
  const toMetres = (v: number) => (units === 'ft-in' ? v : unitToMetres(v, units));
  const fmt = (v: number) =>
    units === 'ft-in' ? formatLength(v, 'ft-in') : v.toFixed(units === 'mm' ? 0 : 1);

  const update = (next: RoomCut[]) => setRoom({ cuts: next });

  const addCut = () => {
    update([...cuts, { id: crypto.randomUUID(), corner: 'ne', width: 1, depth: 1 }]);
  };

  const patchCut = (id: string, patch: Partial<RoomCut>) => {
    update(cuts.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  return (
    <div className="cutouts">
      <div className="cutouts-title">
        Cut-outs <span className="cutouts-hint">(for L-shapes, closets…)</span>
        <button className="mini" onClick={addCut} title="Subtract a rectangle from a corner">
          + Add
        </button>
      </div>
      {cuts.map((cut) => (
        <div key={cut.id} className="cutout-row">
          <select
            value={cut.corner}
            onChange={(e) => patchCut(cut.id, { corner: e.target.value as RoomCorner })}
            aria-label="Cut-out corner"
          >
            {(Object.keys(CORNER_LABELS) as RoomCorner[]).map((c) => (
              <option key={c} value={c}>
                {CORNER_LABELS[c]}
              </option>
            ))}
          </select>
          <NumberField
            label="W"
            value={display(cut.width)}
            suffix={units === 'ft-in' ? '' : units}
            step={units === 'mm' ? 50 : units === 'cm' ? 5 : 0.1}
            format={fmt}
            parse={(t) => parseLength(t, units)}
            onCommit={(v) => patchCut(cut.id, { width: Math.max(0.1, toMetres(v)) })}
          />
          <NumberField
            label="D"
            value={display(cut.depth)}
            suffix={units === 'ft-in' ? '' : units}
            step={units === 'mm' ? 50 : units === 'cm' ? 5 : 0.1}
            format={fmt}
            parse={(t) => parseLength(t, units)}
            onCommit={(v) => patchCut(cut.id, { depth: Math.max(0.1, toMetres(v)) })}
          />
          <button
            className="mini danger"
            onClick={() => update(cuts.filter((c) => c.id !== cut.id))}
            title="Remove cut-out"
            aria-label="Remove cut-out"
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}

function CustomPresetForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('My item');
  const [w, setW] = useState(1);
  const [d, setD] = useState(0.5);
  const [h, setH] = useState(1);
  const [mount, setMount] = useState<'floor' | 'wall'>('floor');
  const [category, setCategory] = useState<Category>('decor');
  const [color, setColor] = useState('#5a6a7a');
  const [canSupport, setCanSupport] = useState(false);

  const save = async () => {
    const preset: CustomPreset = {
      id: `custom-${crypto.randomUUID()}`,
      name: name.trim() || 'Custom item',
      category,
      mount,
      defaultDims: {
        w: Math.max(0.05, w),
        d: Math.max(0.05, d),
        h: Math.max(0.05, h),
      },
      color,
      custom: true,
      ...(canSupport ? { canSupport: true } : {}),
    };
    await saveCustomPreset(preset);
    onDone();
  };

  return (
    <div className="custom-form">
      <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Custom item name" />
      <div className="btn-row">
        <NumberField label="W" value={w} suffix="m" step={0.05} onCommit={setW} />
        <NumberField label="D" value={d} suffix="m" step={0.05} onCommit={setD} />
        <NumberField label="H" value={h} suffix="m" step={0.05} onCommit={setH} />
      </div>
      <div className="btn-row">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as Category)}
          aria-label="Category"
        >
          {CATEGORY_ORDER.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <select
          value={mount}
          onChange={(e) => setMount(e.target.value as 'floor' | 'wall')}
          aria-label="Mount type"
        >
          <option value="floor">Floor</option>
          <option value="wall">Wall-mounted</option>
        </select>
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          aria-label="Colour"
        />
        <label className="check">
          <input
            type="checkbox"
            checked={canSupport}
            onChange={(e) => setCanSupport(e.target.checked)}
          />
          Stackable top
        </label>
      </div>
      <button onClick={() => void save()}>Save preset</button>
    </div>
  );
}
