import { describe, expect, it } from 'vitest';
import { backprojectDepthToPointCloud, extractFloorAndWallSegments } from '../index.js';

describe('openschem-adapter-photo', () => {
  it('back-projects depth map into XYZRGB Float32Array and extracts floor/wall planes', () => {
    const w = 64;
    const h = 48;
    const rgb = new Uint8ClampedArray(w * h * 4).fill(200);
    const depth = new Float32Array(w * h).fill(100);

    const pc = backprojectDepthToPointCloud({ width: w, height: h, data: rgb }, { width: w, height: h, data: depth }, 65, 2);
    expect(pc.length % 6).toBe(0);
    expect(pc.length).toBeGreaterThan(0);

    // Synthetic floor + 1 vertical wall point cloud
    const pts: number[] = [];
    for (let x = -2000; x <= 2000; x += 200) {
      for (let z = 1000; z <= 4000; z += 200) {
        pts.push(x, 0, z, 0.5, 0.5, 0.5); // floor
      }
    }
    for (let x = -2000; x <= 2000; x += 200) {
      for (let y = 300; y <= 2400; y += 200) {
        pts.push(x, y, 4000, 0.8, 0.8, 0.8); // back wall at z=4000
      }
    }
    const segs = extractFloorAndWallSegments(new Float32Array(pts), 200);
    expect(segs.length).toBeGreaterThanOrEqual(1);
  });
});
