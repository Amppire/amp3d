import type { LengthUnit } from './document.js';

export const MM_PER_UNIT: Record<LengthUnit, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  ft: 304.8,
};

export function mmToUnit(mm: number, unit: LengthUnit): number {
  return mm / MM_PER_UNIT[unit];
}

export function unitToMm(value: number, unit: LengthUnit): number {
  return value * MM_PER_UNIT[unit];
}

export function convertLength(value: number, from: LengthUnit, to: LengthUnit): number {
  if (from === to) return value;
  return mmToUnit(unitToMm(value, from), to);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

/**
 * Formats a canonical millimeter length into human-readable architectural notation.
 * For `ft`, produces feet & fractional inches (e.g. `12' 4 1/2"`).
 */
export function formatLength(mm: number, unit: LengthUnit, precision = 16): string {
  const sign = mm < 0 ? '-' : '';
  const absMm = Math.abs(mm);

  switch (unit) {
    case 'mm':
      return `${sign}${Math.round(absMm)} mm`;
    case 'cm':
      return `${sign}${(absMm / 10).toFixed(1).replace(/\.0$/, '')} cm`;
    case 'm':
      return `${sign}${(absMm / 1000).toFixed(2)} m`;
    case 'in': {
      const totalInches = absMm / MM_PER_UNIT.in;
      const wholeInches = Math.floor(totalInches);
      const frac = totalInches - wholeInches;
      const denom = Math.max(1, precision);
      let num = Math.round(frac * denom);
      let finalWhole = wholeInches;
      if (num === denom) {
        finalWhole += 1;
        num = 0;
      }
      if (num === 0) return `${sign}${finalWhole}"`;
      const d = gcd(num, denom);
      return `${sign}${finalWhole} ${num / d}/${denom / d}"`;
    }
    case 'ft': {
      const totalInches = absMm / MM_PER_UNIT.in;
      const denom = Math.max(1, precision);
      const roundedSixteenths = Math.round(totalInches * denom);
      const feet = Math.floor(roundedSixteenths / (12 * denom));
      const remSixteenths = roundedSixteenths - feet * 12 * denom;
      const wholeInches = Math.floor(remSixteenths / denom);
      const num = remSixteenths - wholeInches * denom;

      if (num === 0) {
        return `${sign}${feet}' ${wholeInches}"`;
      }
      const d = gcd(num, denom);
      return `${sign}${feet}' ${wholeInches} ${num / d}/${denom / d}"`;
    }
  }
}

/**
 * Parses a user-entered length string into canonical millimeters.
 * Supports:
 * - Feet/inches: `12' 4 1/2"`, `14'6"`, `10'`, `6 1/4"`, `36"`
 * - Metric/unit suffix: `5000 mm`, `450cm`, `3.5 m`, `12.5 ft`, `24 in`
 * - Bare numbers: interpreted in `defaultUnit`
 */
export function parseLengthInput(input: string, defaultUnit: LengthUnit = 'mm'): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Feet and optional inches, e.g. `12' 4 1/2"`, `14'6"`, `10'`
  const feetInchesRegex =
    /^(-?\d+(?:\.\d+)?)\s*'(?:\s*(\d+(?:\.\d+)?)(?:\s+(\d+)\s*\/\s*(\d+))?\s*"?)?$/;
  const fiMatch = trimmed.match(feetInchesRegex);
  if (fiMatch) {
    const feet = parseFloat(fiMatch[1]!);
    const sign = feet < 0 ? -1 : 1;
    const absFeet = Math.abs(feet);
    let inches = fiMatch[2] ? parseFloat(fiMatch[2]) : 0;
    if (fiMatch[3] && fiMatch[4]) {
      const denom = parseFloat(fiMatch[4]);
      if (denom === 0) return null;
      inches += parseFloat(fiMatch[3]) / denom;
    }
    return sign * (absFeet * 12 + inches) * MM_PER_UNIT.in;
  }

  // Inches only with optional fraction, e.g. `4 1/2"`, `36"`
  const inchesOnlyRegex = /^(-?\d+(?:\.\d+)?)(?:\s+(\d+)\s*\/\s*(\d+))?\s*"$/;
  const inMatch = trimmed.match(inchesOnlyRegex);
  if (inMatch) {
    const whole = parseFloat(inMatch[1]!);
    const sign = whole < 0 ? -1 : 1;
    let inches = Math.abs(whole);
    if (inMatch[2] && inMatch[3]) {
      const denom = parseFloat(inMatch[3]);
      if (denom === 0) return null;
      inches += parseFloat(inMatch[2]) / denom;
    }
    return sign * inches * MM_PER_UNIT.in;
  }

  // Explicit unit suffix, e.g. `5000 mm`, `3.5m`, `12 ft`
  const unitRegex = /^(-?\d+(?:\.\d+)?)\s*(mm|cm|m|in|ft)$/i;
  const uMatch = trimmed.match(unitRegex);
  if (uMatch) {
    const value = parseFloat(uMatch[1]!);
    const unit = uMatch[2]!.toLowerCase() as LengthUnit;
    return unitToMm(value, unit);
  }

  // Bare number
  const bareNum = Number(trimmed);
  if (Number.isFinite(bareNum)) {
    return unitToMm(bareNum, defaultUnit);
  }

  return null;
}

/**
 * Formats an area in square millimeters into `sq ft` (for ft/in) or `m²` (for metric).
 */
export function formatArea(areaSqMm: number, unit: LengthUnit): string {
  if (unit === 'ft' || unit === 'in') {
    const sqFt = areaSqMm / (MM_PER_UNIT.ft * MM_PER_UNIT.ft);
    return `${sqFt.toFixed(1)} sq ft`;
  }
  const sqM = areaSqMm / (1000 * 1000);
  return `${sqM.toFixed(2)} m²`;
}
