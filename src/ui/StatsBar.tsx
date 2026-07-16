/**
 * Bottom status bar: live room stats + keyboard hints.
 */
import { useMemo } from 'react';
import { roomStats } from '@core/index';
import { useScene } from '@ui/store';

export function StatsBar() {
  const room = useScene((s) => s.project.room);
  const items = useScene((s) => s.project.items);
  const resolvePreset = useScene((s) => s.resolvePreset);
  const selection = useScene((s) => s.selection);

  const stats = useMemo(() => roomStats(room, items, resolvePreset), [room, items, resolvePreset]);

  return (
    <div className="statsbar">
      <span>
        Floor {stats.floorArea.toFixed(1)} m² · furniture {stats.occupiedArea.toFixed(1)} m² ·{' '}
        {stats.freePercent.toFixed(0)}% free · {stats.itemCount} item
        {stats.itemCount === 1 ? '' : 's'}
        {selection.length > 0 ? ` · ${selection.length} selected` : ''}
      </span>
      <span className="hints">
        <kbd>T</kbd> move <kbd>R</kbd> rotate <kbd>S</kbd> scale <kbd>D</kbd> duplicate{' '}
        <kbd>Del</kbd> delete <kbd>Ctrl+Z</kbd> undo <kbd>Ctrl+Shift+Z</kbd> redo <kbd>F</kbd> frame{' '}
        <kbd>Esc</kbd> deselect
      </span>
    </div>
  );
}
