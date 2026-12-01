import { describe, expect, it } from 'vitest';
import {
  convertLength,
  formatArea,
  formatLength,
  mmToUnit,
  parseLengthInput,
  unitToMm,
} from '../units.js';

describe('unit conversions & architectural formatting', () => {
  it('converts metric and imperial units accurately', () => {
    expect(unitToMm(1, 'ft')).toBeCloseTo(304.8, 5);
    expect(unitToMm(1, 'in')).toBeCloseTo(25.4, 5);
    expect(mmToUnit(5000, 'm')).toBeCloseTo(5, 5);
    expect(convertLength(100, 'cm', 'm')).toBeCloseTo(1, 5);
  });

  it('formats feet and fractional inches cleanly', () => {
    // 12' 4 1/2" = (144 + 4.5) * 25.4 = 3771.9 mm
    const mm = (12 * 12 + 4.5) * 25.4;
    expect(formatLength(mm, 'ft')).toBe(`12' 4 1/2"`);
    expect(formatLength(3048, 'ft')).toBe(`10' 0"`);
    expect(formatLength(4420, 'mm')).toBe('4420 mm');
    expect(formatLength(4420, 'm')).toBe('4.42 m');
  });

  it('parses feet/inches, fractions, explicit units, and bare numbers', () => {
    expect(parseLengthInput(`12' 4 1/2"`)).toBeCloseTo((144 + 4.5) * 25.4, 3);
    expect(parseLengthInput(`14'6"`)).toBeCloseTo((14 * 12 + 6) * 25.4, 3);
    expect(parseLengthInput(`5000 mm`)).toBe(5000);
    expect(parseLengthInput(`5.2m`)).toBe(5200);
    expect(parseLengthInput(`350`, 'cm')).toBe(3500);
    expect(parseLengthInput(`invalid`)).toBeNull();
  });

  it('formats area in sq ft or m²', () => {
    // 10ft x 10ft = 100 sq ft
    const areaMm2 = 3048 * 3048;
    expect(formatArea(areaMm2, 'ft')).toBe('100.0 sq ft');
    expect(formatArea(10_000_000, 'm')).toBe('10.00 m²');
  });
});
