/**
 * Display-unit conversion. Storage is ALWAYS metres; these helpers exist only
 * for the UI boundary.
 */
import type { DisplayUnit } from '@shared/types';

const FT = 0.3048;
const IN = 0.0254;

/** Decimal places shown per unit (ft-in handled separately). */
const PRECISION: Record<Exclude<DisplayUnit, 'ft-in'>, number> = { m: 2, cm: 1, mm: 0 };

const FACTOR: Record<Exclude<DisplayUnit, 'ft-in'>, number> = { m: 1, cm: 100, mm: 1000 };

export function unitSuffix(unit: DisplayUnit): string {
  return unit === 'ft-in' ? '' : unit;
}

/** Metres → numeric value in the display unit (ft-in returns decimal feet). */
export function metresToUnit(metres: number, unit: DisplayUnit): number {
  if (unit === 'ft-in') return metres / FT;
  const f = FACTOR[unit];
  const p = PRECISION[unit];
  return roundTo(metres * f, p);
}

/** Numeric value in the display unit → metres (ft-in takes decimal feet). */
export function unitToMetres(value: number, unit: DisplayUnit): number {
  if (unit === 'ft-in') return value * FT;
  return value / FACTOR[unit];
}

export function roundTo(v: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}

/** Metres → display string, correctly rounded ("2.40 m", "240.0 cm", `7' 10 1/2"`). */
export function formatLength(metres: number, unit: DisplayUnit): string {
  if (!Number.isFinite(metres)) return '–';
  if (unit === 'ft-in') return formatFtIn(metres);
  const p = PRECISION[unit];
  return `${(metres * FACTOR[unit]).toFixed(p)} ${unit}`;
}

/** Feet-and-inches with inches to the nearest 1/8". */
export function formatFtIn(metres: number): string {
  const sign = metres < 0 ? '-' : '';
  const totalIn = Math.abs(metres) / IN;
  // Round to nearest eighth of an inch first so 11.999" becomes 1'.
  let eighths = Math.round(totalIn * 8);
  const feet = Math.floor(eighths / (12 * 8));
  eighths -= feet * 12 * 8;
  const wholeIn = Math.floor(eighths / 8);
  eighths -= wholeIn * 8;
  let frac = '';
  if (eighths > 0) {
    let n = eighths;
    let d = 8;
    while (n % 2 === 0) {
      n /= 2;
      d /= 2;
    }
    frac = ` ${n}/${d}`;
  }
  if (feet === 0) return `${sign}${wholeIn}${frac}"`;
  return `${sign}${feet}' ${wholeIn}${frac}"`;
}

/**
 * Parse user input in the given display unit → metres, or null when invalid.
 * ft-in accepts: `5' 10"`, `5'10 1/2"`, `70"`, `5.5'`, or a bare number (feet).
 */
export function parseLength(input: string, unit: DisplayUnit): number | null {
  const s = input.trim();
  if (s === '') return null;
  if (unit !== 'ft-in') {
    const v = Number(s.replace(',', '.'));
    return Number.isFinite(v) ? unitToMetres(v, unit) : null;
  }
  return parseFtIn(s);
}

export function parseFtIn(input: string): number | null {
  const s = input.trim();
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1) : s;
  // feet + optional inches: 5' 10 1/2"
  const ftIn = /^(\d+(?:\.\d+)?)\s*'\s*(?:(\d+(?:\.\d+)?)\s*(?:(\d+)\s*\/\s*(\d+))?\s*"?)?$/.exec(
    body,
  );
  if (ftIn) {
    const feet = parseFloat(ftIn[1]!);
    let inches = ftIn[2] ? parseFloat(ftIn[2]) : 0;
    if (ftIn[3] && ftIn[4] && Number(ftIn[4]) !== 0) inches += Number(ftIn[3]) / Number(ftIn[4]);
    const m = feet * FT + inches * IN;
    return neg ? -m : m;
  }
  // inches only: 70" or 10 1/2"
  const inOnly = /^(\d+(?:\.\d+)?)\s*(?:(\d+)\s*\/\s*(\d+))?\s*"$/.exec(body);
  if (inOnly) {
    let inches = parseFloat(inOnly[1]!);
    if (inOnly[2] && inOnly[3] && Number(inOnly[3]) !== 0)
      inches += Number(inOnly[2]) / Number(inOnly[3]);
    return neg ? -inches * IN : inches * IN;
  }
  // bare number = feet
  const v = Number(body);
  if (Number.isFinite(v)) return neg ? -v * FT : v * FT;
  return null;
}
