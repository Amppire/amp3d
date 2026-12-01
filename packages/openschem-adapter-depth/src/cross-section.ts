import type { RawSegment } from '@openschem/core';

/**
 * Slices world-space XYZRGB points within a horizontal band `yMm in [minY, maxY]`
 * (default 1100..1300 mm above floor), rasterizes onto a 10 mm/px occupancy grid,
 * and extracts line segments along dominant wall runs.
 */
export function extractWallsFromHorizontalSlice(
  pointCloud: Float32Array,
  floorYmm = 0,
  sliceMinMm = 1100,
  sliceMaxMm = 1300,
  cellMm = 10
): RawSegment[] {
  const numPts = Math.floor(pointCloud.length / 6);
  const slicePts: Array<{ x: number; z: number }> = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < numPts; i++) {
    const x = pointCloud[i * 6]!;
    const y = pointCloud[i * 6 + 1]! - floorYmm;
    const z = pointCloud[i * 6 + 2]!;
    if (y >= sliceMinMm && y <= sliceMaxMm) {
      slicePts.push({ x, z });
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }

  if (slicePts.length < 10) return [];

  const gridW = Math.max(1, Math.ceil((maxX - minX) / cellMm) + 2);
  const gridH = Math.max(1, Math.ceil((maxZ - minZ) / cellMm) + 2);
  const grid = new Uint8Array(gridW * gridH);

  for (const p of slicePts) {
    const gx = Math.floor((p.x - minX) / cellMm) + 1;
    const gz = Math.floor((p.z - minZ) / cellMm) + 1;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = gx + dx;
        const nz = gz + dz;
        if (nx >= 0 && nx < gridW && nz >= 0 && nz < gridH) {
          grid[nz * gridW + nx] = 1;
        }
      }
    }
  }

  const segments: RawSegment[] = [];
  const minRunCells = 20; // >= 200 mm

  // Horizontal runs (along X)
  for (let gz = 0; gz < gridH; gz++) {
    let startX = -1;
    for (let gx = 0; gx <= gridW; gx++) {
      const on = gx < gridW && grid[gz * gridW + gx]! > 0;
      if (on && startX === -1) {
        startX = gx;
      } else if (!on && startX !== -1) {
        if (gx - 1 - startX >= minRunCells) {
          segments.push({
            x1: minX + (startX - 1) * cellMm,
            y1: minZ + (gz - 1) * cellMm,
            x2: minX + (gx - 2) * cellMm,
            y2: minZ + (gz - 1) * cellMm,
          });
        }
        startX = -1;
      }
    }
  }

  // Vertical runs (along Z)
  for (let gx = 0; gx < gridW; gx++) {
    let startZ = -1;
    for (let gz = 0; gz <= gridH; gz++) {
      const on = gz < gridH && grid[gz * gridW + gx]! > 0;
      if (on && startZ === -1) {
        startZ = gz;
      } else if (!on && startZ !== -1) {
        if (gz - 1 - startZ >= minRunCells) {
          segments.push({
            x1: minX + (gx - 1) * cellMm,
            y1: minZ + (startZ - 1) * cellMm,
            x2: minX + (gx - 1) * cellMm,
            y2: minZ + (gz - 2) * cellMm,
          });
        }
        startZ = -1;
      }
    }
  }

  return segments;
}
