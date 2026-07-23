/**
 * Wall-editor properties panel (walls mode). Select a wall in the viewport,
 * then move it (perpendicular offset — the room-resizing edit), or add / remove
 * a rectangular jog. Length is derived from where the perpendicular walls sit.
 */
import {
  allWalls,
  canRemoveNiche,
  formatLength,
  metresToUnit,
  parseLength,
  polygonArea,
  roomPolygon,
  setWallPosition,
  unitToMetres,
  wallInfo,
} from '@core/index';
import type { Vec2 } from '@shared/types';
import { useScene } from '@ui/store';
import { NumberField } from './NumberField';

/** +1 if increasing the wall's perpendicular coordinate grows the room. */
function outwardSign(poly: Vec2[], index: number): number {
  const info = wallInfo(poly, index);
  if (!info) return 1;
  const plus = setWallPosition(poly, index, info.position + 0.02);
  const base = polygonArea(poly);
  const grown = plus ? polygonArea(plus) : -Infinity;
  return grown >= base ? 1 : -1;
}

export function WallPropertiesPanel() {
  const room = useScene((s) => s.project.room);
  const selectedWall = useScene((s) => s.selectedWall);
  const units = room.units;

  const poly = roomPolygon(room);
  const walls = allWalls(poly);
  const info = selectedWall !== null ? wallInfo(poly, selectedWall) : null;

  return (
    <div className="panel props-panel">
      <div className="panel-title">Walls</div>

      <div className="prop-group">
        <div className="prop-group-title">Room shape</div>
        <div className="wall-hint">
          {walls.length} walls · click a wall in the room to select it. Arrow keys pan the view;
          <kbd>Home</kbd> recentres.
        </div>
      </div>

      {info ? (
        <SelectedWall index={info.index} />
      ) : (
        <div className="prop-group">
          <div className="props-empty">Select a wall to edit it</div>
        </div>
      )}

      <div className="prop-group">
        <div className="prop-group-title">All walls</div>
        <div className="wall-list">
          {walls.map((w) => (
            <button
              key={w.index}
              className={`wall-row${w.index === selectedWall ? ' active' : ''}`}
              onClick={() => useScene.getState().selectWall(w.index)}
            >
              <span>
                {w.orientation === 'h' ? '⇄' : '⇅'} Wall {w.index + 1}
              </span>
              <span className="wall-len">{formatLength(w.length, units)}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function SelectedWall({ index }: { index: number }) {
  const room = useScene((s) => s.project.room);
  const units = room.units;
  const poly = roomPolygon(room);
  const info = wallInfo(poly, index);
  if (!info) return null;

  const removable = canRemoveNiche(poly, index);
  const posDisplay = units === 'ft-in' ? info.position : metresToUnit(info.position, units);
  const step = units === 'mm' ? 10 : units === 'cm' ? 1 : 0.05;

  return (
    <div className="prop-group">
      <div className="prop-group-title">
        Wall {index + 1} · {info.orientation === 'h' ? 'horizontal' : 'vertical'}
      </div>
      <div className="wall-readout">
        Length {formatLength(info.length, units)} (set by its neighbours)
      </div>

      <NumberField
        label={info.orientation === 'h' ? 'Position Z' : 'Position X'}
        value={posDisplay}
        suffix={units === 'ft-in' ? '' : units}
        step={step}
        format={(v) =>
          units === 'ft-in' ? formatLength(v, 'ft-in') : v.toFixed(units === 'mm' ? 0 : 2)
        }
        parse={(t) => parseLength(t, units)}
        onCommit={(v) =>
          useScene
            .getState()
            .setWallPositionValue(index, units === 'ft-in' ? v : unitToMetres(v, units))
        }
      />

      <div className="btn-row">
        <button
          onClick={() => useScene.getState().nudgeWall(index, -outwardSign(poly, index) * 0.1)}
          title="Move this wall inward 10 cm (shrink the room)"
        >
          − Shrink
        </button>
        <button
          onClick={() => useScene.getState().nudgeWall(index, outwardSign(poly, index) * 0.1)}
          title="Move this wall outward 10 cm (grow the room)"
        >
          Grow +
        </button>
      </div>

      <div className="prop-group-title" style={{ marginTop: 8 }}>
        Add / remove walls
      </div>
      <div className="btn-row">
        <button
          onClick={() => useScene.getState().addWallNiche(index, 'out')}
          title="Bump a rectangular alcove outward"
        >
          + Alcove (out)
        </button>
        <button
          onClick={() => useScene.getState().addWallNiche(index, 'in')}
          title="Recess a rectangle into the room"
        >
          + Recess (in)
        </button>
      </div>
      <div className="btn-row">
        <button
          className="danger"
          disabled={!removable}
          onClick={() => useScene.getState().removeWallNiche(index)}
          title={
            removable
              ? 'Flatten this jog back to a straight wall'
              : 'Select a jog wall to remove it'
          }
        >
          🗑 Remove jog
        </button>
      </div>
    </div>
  );
}
