import { describe, expect, it } from 'vitest';
import { getTemplates, loadTemplate } from './templates';
import { FURNITURE_PRESETS } from './presets';

describe('room starter templates', () => {
  it('every template loads cleanly through the validated import path', () => {
    const templates = getTemplates();
    expect(templates.length).toBeGreaterThanOrEqual(3);
    for (const template of templates) {
      const result = loadTemplate(template);
      expect(result.ok, `${template.id}: ${result.ok ? '' : result.error}`).toBe(true);
      if (!result.ok) continue;
      expect(result.warnings, `${template.id} should import without warnings`).toEqual([]);
    }
  });

  it('the living room template exercises stacking and wall mounting', () => {
    const living = getTemplates().find((t) => t.id === 'living-room')!;
    const result = loadTemplate(living);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const items = result.project.items;
    const rug = items.find((i) => i.presetId === 'rug')!;
    const coffee = items.find((i) => i.presetId === 'coffee-table')!;
    const tv = items.find((i) => i.presetId === 'tv-wall')!;
    expect(coffee.supportId).toBe(rug.instanceId);
    expect(tv.mountWallId).toBe('wall-n');
    expect(tv.mountHeight).toBeCloseTo(1.1, 10);
  });

  it('the measured rooms carry non-rectangular floor plans', () => {
    const bedroom = getTemplates().find((t) => t.id === 'main-bedroom-plan')!;
    const jash = getTemplates().find((t) => t.id === 'jash-room-plan')!;
    const bedroomResult = loadTemplate(bedroom);
    const jashResult = loadTemplate(jash);
    expect(bedroomResult.ok && jashResult.ok).toBe(true);
    if (!bedroomResult.ok || !jashResult.ok) return;
    expect(bedroomResult.project.rooms[0]!.floorPlan).toHaveLength(6); // L-shape
    expect(jashResult.project.rooms[0]!.floorPlan).toHaveLength(8); // staircase
    expect(bedroomResult.project.rooms[0]!.walls).toHaveLength(6);
    expect(jashResult.project.rooms[0]!.walls).toHaveLength(8);
  });

  it('template preset references all exist in the catalogue', () => {
    const known = new Set(FURNITURE_PRESETS.map((p) => p.id));
    for (const template of getTemplates()) {
      const result = loadTemplate(template);
      if (!result.ok) continue;
      for (const item of result.project.items) {
        expect(known.has(item.presetId), `unknown preset ${item.presetId} in ${template.id}`).toBe(
          true,
        );
      }
    }
  });
});
