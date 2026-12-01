import { describe, expect, it } from 'vitest';
import { PlanAdapter } from '../index.js';

describe('PlanAdapter', () => {
  it('vectorizes a synthetic 2D floor plan rectangle using deterministic fallback', async () => {
    const width = 120;
    const height = 120;
    const data = new Uint8ClampedArray(width * height * 4);
    // White background
    data.fill(255);

    const drawBlackPixel = (x: number, y: number) => {
      const idx = (y * width + x) * 4;
      data[idx] = 0;
      data[idx + 1] = 0;
      data[idx + 2] = 0;
      data[idx + 3] = 255;
    };

    // Draw a 60x60 dark square outline
    for (let x = 20; x <= 80; x++) {
      drawBlackPixel(x, 20);
      drawBlackPixel(x, 80);
    }
    for (let y = 20; y <= 80; y++) {
      drawBlackPixel(20, y);
      drawBlackPixel(80, y);
    }

    const adapter = new PlanAdapter();
    const res = await adapter.ingest({ imageData: { width, height, data } });

    expect(res.warnings.length).toBeGreaterThan(0);
    expect(Object.keys(res.document.walls).length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(res.document.rooms).length).toBeGreaterThanOrEqual(1);
  });
});
