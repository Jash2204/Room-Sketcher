/**
 * Shopping list / bill of materials: aggregated placed items with CSV export.
 */
import { useMemo } from 'react';
import { activeRoom, billOfMaterials, bomToCsv, formatLength } from '@core/index';
import { useScene } from '@ui/store';

export function BomDialog({ onClose }: { onClose: () => void }) {
  const items = useScene((s) => s.project.items);
  const units = useScene((s) => activeRoom(s.project).units);
  const projectName = useScene((s) => s.project.name);
  const resolvePreset = useScene((s) => s.resolvePreset);

  const rows = useMemo(() => billOfMaterials(items, resolvePreset), [items, resolvePreset]);

  const downloadCsv = () => {
    const csv = bomToCsv(rows, units);
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${projectName.replace(/[^\w\- ]+/g, '') || 'room'}-shopping-list.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        className="dialog"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Shopping list"
      >
        <div className="dialog-title">
          Shopping list
          <button className="mini" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        {rows.length === 0 ? (
          <div className="props-empty">Nothing placed yet</div>
        ) : (
          <table className="bom-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>W</th>
                <th>D</th>
                <th>H</th>
                <th>Qty</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>{r.name}</td>
                  <td>{formatLength(r.dims.w, units)}</td>
                  <td>{formatLength(r.dims.d, units)}</td>
                  <td>{formatLength(r.dims.h, units)}</td>
                  <td>{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="dialog-section">
          <button disabled={rows.length === 0} onClick={downloadCsv}>
            ⭳ Export CSV
          </button>
        </div>
      </div>
    </div>
  );
}
