/**
 * Shopping list / bill of materials: placed items aggregated by preset and
 * size (dims rounded to the cm so “two identical sofas” collapse to count 2).
 */
import type { Dims, PlacedItem } from '@shared/types';
import type { PresetResolver } from './stacking';
import { formatLength } from './units';
import type { DisplayUnit } from '@shared/types';

export interface BomRow {
  presetId: string;
  name: string;
  dims: Dims;
  count: number;
}

export function billOfMaterials(
  items: readonly PlacedItem[],
  resolvePreset: PresetResolver,
): BomRow[] {
  const rows = new Map<string, BomRow>();
  for (const item of items) {
    const preset = resolvePreset(item.presetId);
    const name = item.name ?? preset?.name ?? item.presetId;
    const dims: Dims = {
      w: Math.round(item.dims.w * 100) / 100,
      d: Math.round(item.dims.d * 100) / 100,
      h: Math.round(item.dims.h * 100) / 100,
    };
    const key = `${item.presetId}|${dims.w}|${dims.d}|${dims.h}|${name}`;
    const existing = rows.get(key);
    if (existing) existing.count += 1;
    else rows.set(key, { presetId: item.presetId, name, dims, count: 1 });
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function bomToCsv(rows: readonly BomRow[], unit: DisplayUnit = 'm'): string {
  const header = ['Item', `Width`, `Depth`, `Height`, 'Count'].join(',');
  const lines = rows.map((r) =>
    [
      csvEscape(r.name),
      csvEscape(formatLength(r.dims.w, unit)),
      csvEscape(formatLength(r.dims.d, unit)),
      csvEscape(formatLength(r.dims.h, unit)),
      String(r.count),
    ].join(','),
  );
  return [header, ...lines].join('\r\n');
}
