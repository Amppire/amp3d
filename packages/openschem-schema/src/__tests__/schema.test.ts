import { describe, expect, it } from 'vitest';
import { createEmptyDocument, OpenSchemDocumentSchema } from '../document.js';

describe('OpenSchemDocumentSchema', () => {
  it('creates and validates an empty document with defaults', () => {
    const doc = createEmptyDocument({ name: 'Studio Apt' });
    expect(doc.version).toBe('1.0.0');
    expect(doc.name).toBe('Studio Apt');
    expect(doc.displayUnit).toBe('ft');
    expect(doc.defaultCeilingHeightMm).toBe(2743);
    expect(doc.defaultWallThicknessMm).toBe(150);
    expect(doc.fixtures).toEqual({});
    expect(OpenSchemDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it('validates parametric fixtures inside OpenSchemDocument', () => {
    const doc = createEmptyDocument({
      fixtures: {
        f1: {
          id: 'f1',
          name: '3-Seat Sofa',
          category: 'sofa',
          x: 1000,
          y: 1500,
          widthMm: 2200,
          depthMm: 950,
          heightMm: 850,
          elevationMm: 0,
          rotationDeg: 90,
        },
      },
    });
    expect(doc.fixtures.f1?.widthMm).toBe(2200);
    expect(OpenSchemDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it('rejects negative opening widths or invalid version', () => {
    const bad = {
      version: '2.0.0',
      id: 'd1',
      nodes: {},
      walls: {},
    };
    expect(OpenSchemDocumentSchema.safeParse(bad).success).toBe(false);
  });
});
