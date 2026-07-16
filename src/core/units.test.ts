import { describe, expect, it } from 'vitest';
import { formatFtIn, formatLength, metresToUnit, parseLength, unitToMetres } from './units';

describe('metric conversion', () => {
  it('converts metres to display units and back', () => {
    expect(metresToUnit(2.4, 'cm')).toBe(240);
    expect(metresToUnit(2.4, 'mm')).toBe(2400);
    expect(metresToUnit(2.4, 'm')).toBe(2.4);
    expect(unitToMetres(240, 'cm')).toBeCloseTo(2.4, 12);
    expect(unitToMetres(2400, 'mm')).toBeCloseTo(2.4, 12);
  });

  it('rounds correctly at the display boundary', () => {
    expect(metresToUnit(1.23456, 'cm')).toBe(123.5);
    expect(metresToUnit(1.23449, 'mm')).toBe(1234);
    expect(formatLength(1.23456, 'm')).toBe('1.23 m');
    expect(formatLength(1.235, 'm')).toBe('1.24 m');
  });
});

describe('feet-and-inches', () => {
  it('formats to the nearest eighth inch', () => {
    expect(formatFtIn(0.3048)).toBe(`1' 0"`);
    expect(formatFtIn(2.4)).toBe(`7' 10 1/2"`); // 2.4m = 94.488" ≈ 94.5"
    expect(formatFtIn(0.0254)).toBe(`1"`);
    expect(formatFtIn(0)).toBe(`0"`);
  });

  it('carries 11.99" up to the next foot instead of printing 12"', () => {
    expect(formatFtIn(0.3047)).toBe(`1' 0"`);
  });

  it('parses common input shapes to metres', () => {
    expect(parseLength(`5' 10"`, 'ft-in')).toBeCloseTo(5 * 0.3048 + 10 * 0.0254, 12);
    expect(parseLength(`70"`, 'ft-in')).toBeCloseTo(70 * 0.0254, 12);
    expect(parseLength(`5.5'`, 'ft-in')).toBeCloseTo(5.5 * 0.3048, 12);
    expect(parseLength(`6`, 'ft-in')).toBeCloseTo(6 * 0.3048, 12);
    expect(parseLength(`5' 10 1/2"`, 'ft-in')).toBeCloseTo(5 * 0.3048 + 10.5 * 0.0254, 12);
    expect(parseLength(`240`, 'cm')).toBeCloseTo(2.4, 12);
    expect(parseLength(`2,4`, 'm')).toBeCloseTo(2.4, 12);
  });

  it('rejects garbage without NaN', () => {
    expect(parseLength('abc', 'm')).toBeNull();
    expect(parseLength('', 'cm')).toBeNull();
    expect(parseLength(`'"`, 'ft-in')).toBeNull();
  });

  it('round-trips format → parse within an eighth inch', () => {
    for (const metres of [0.05, 0.3, 0.9144, 1.8, 2.4, 3.7]) {
      const parsed = parseLength(formatFtIn(metres), 'ft-in');
      expect(parsed).not.toBeNull();
      expect(Math.abs(parsed! - metres)).toBeLessThanOrEqual(0.0254 / 8 / 2 + 1e-9);
    }
  });
});
