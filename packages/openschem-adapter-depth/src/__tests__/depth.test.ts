import { describe, expect, it } from 'vitest';
import { DepthAdapter } from '../index.js';

describe('openschem-adapter-depth', () => {
  it('extracts metric walls from a 1200mm horizontal slice of RGB-D data', async () => {
    const width = 160;
    const height = 80;
    const depthMm = new Uint16Array(width * height).fill(3000);

    // Identity pose, translation at (0, 1.2m, 0) so camera center rays lie at y=1200mm
    const poseMatrix4x4 = [
      1, 0, 0, 0,
      0, 1, 0, 1.2,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ];

    const adapter = new DepthAdapter();
    const res = await adapter.ingest({
      frames: [
        {
          width,
          height,
          depthMm,
          intrinsics: [400, 400, 80, 40],
          poseMatrix4x4,
        },
      ],
    });

    expect(res.pointCloud).toBeDefined();
    expect(Object.keys(res.document.walls).length).toBeGreaterThanOrEqual(1);
  });
});
