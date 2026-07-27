import { describe, expect, it } from 'vitest';
import { CATEGORY_LABELS, CATEGORY_ORDER, FURNITURE_PRESETS } from './presets';
import { furniturePresetSchema } from '@shared/schemas';
import { instantiatePreset } from '@core/index';

describe('furniture catalogue integrity', () => {
  it('has a generously sized, growing catalogue', () => {
    expect(FURNITURE_PRESETS.length).toBeGreaterThanOrEqual(50);
  });

  it('every preset validates against the schema', () => {
    for (const preset of FURNITURE_PRESETS) {
      const parsed = furniturePresetSchema.safeParse(preset);
      expect(
        parsed.success,
        `${preset.id}: ${parsed.success ? '' : JSON.stringify(parsed.error.issues)}`,
      ).toBe(true);
    }
  });

  it('preset ids are unique', () => {
    const ids = FURNITURE_PRESETS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('any preset declaring clearances also cites a source (no invented numbers)', () => {
    for (const preset of FURNITURE_PRESETS) {
      if (preset.clearances) {
        expect(preset.clearanceSource, `${preset.id} missing clearanceSource`).toBeTruthy();
      }
    }
  });

  it('every category is labelled and appears in the display order', () => {
    for (const preset of FURNITURE_PRESETS) {
      expect(CATEGORY_LABELS[preset.category]).toBeTruthy();
      expect(CATEGORY_ORDER).toContain(preset.category);
    }
    // The order list has no duplicates and only known categories.
    expect(new Set(CATEGORY_ORDER).size).toBe(CATEGORY_ORDER.length);
  });

  it('every preset instantiates into a valid placed item', () => {
    for (const preset of FURNITURE_PRESETS) {
      const item = instantiatePreset(
        preset,
        { x: 0, z: 0 },
        () => '00000000-0000-4000-8000-000000000001',
      );
      expect(item.dims).toEqual(preset.defaultDims);
      expect(Number.isFinite(item.position.y)).toBe(true);
      if (preset.mount === 'wall') expect(item.snapToFloor).toBe(false);
    }
  });

  it('covers the new categories', () => {
    const cats = new Set(FURNITURE_PRESETS.map((p) => p.category));
    for (const c of ['kitchen', 'bathroom', 'outdoor'] as const) {
      expect(cats.has(c), `expected at least one ${c} item`).toBe(true);
    }
  });
});
