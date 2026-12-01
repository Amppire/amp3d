import type { RawSegment } from '@openschem/core';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

/**
 * Runs 500-iteration RANSAC to detect the horizontal floor plane and up to 4 dominant
 * vertical wall planes from a Float32Array XYZRGB point cloud, projecting walls onto 2D.
 */
export function extractFloorAndWallSegments(
  pointCloud: Float32Array,
  iterations = 500
): RawSegment[] {
  const numPoints = Math.floor(pointCloud.length / 6);
  if (numPoints < 30) return [];

  const getPt = (idx: number): Vec3 => ({
    x: pointCloud[idx * 6]!,
    y: pointCloud[idx * 6 + 1]!,
    z: pointCloud[idx * 6 + 2]!,
  });

  // Deterministic PRNG for reproducible RANSAC
  let seed = 42;
  const randInt = (max: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed % max;
  };

  // 1. Fit horizontal floor plane (normal ~ (0, 1, 0))
  let floorNormal: Vec3 = { x: 0, y: 1, z: 0 };
  let floorD = 0;
  let bestFloorInliers = -1;

  for (let it = 0; it < iterations; it++) {
    const p1 = getPt(randInt(numPoints));
    const p2 = getPt(randInt(numPoints));
    const p3 = getPt(randInt(numPoints));
    const n = normalize(
      cross(
        { x: p2.x - p1.x, y: p2.y - p1.y, z: p2.z - p1.z },
        { x: p3.x - p1.x, y: p3.y - p1.y, z: p3.z - p1.z }
      )
    );
    if (Math.abs(n.y) < 0.85) continue;
    const oriented = n.y < 0 ? { x: -n.x, y: -n.y, z: -n.z } : n;
    const d = -dot(oriented, p1);
    let inliers = 0;
    for (let i = 0; i < numPoints; i += 4) {
      const p = getPt(i);
      if (Math.abs(dot(oriented, p) + d) < 80) inliers++;
    }
    if (inliers > bestFloorInliers) {
      bestFloorInliers = inliers;
      floorNormal = oriented;
      floorD = d;
    }
  }

  // 2. Collect non-floor candidate points above floor
  const wallCandidates: number[] = [];
  for (let i = 0; i < numPoints; i++) {
    const p = getPt(i);
    const hAboveFloor = dot(floorNormal, p) + floorD;
    if (hAboveFloor > 200 && hAboveFloor < 2800) {
      wallCandidates.push(i);
    }
  }

  if (wallCandidates.length < 20) return [];

  // 3. Sequentially extract up to 4 dominant vertical wall planes
  const remaining = new Set<number>(wallCandidates);
  const segments: RawSegment[] = [];

  for (let w = 0; w < 4; w++) {
    const pool = Array.from(remaining);
    if (pool.length < 20) break;

    let bestNormal: Vec3 | null = null;
    let bestD = 0;
    let bestInliers: number[] = [];

    for (let it = 0; it < iterations; it++) {
      const p1 = getPt(pool[randInt(pool.length)]!);
      const p2 = getPt(pool[randInt(pool.length)]!);
      const p3 = getPt(pool[randInt(pool.length)]!);
      const n = normalize(
        cross(
          { x: p2.x - p1.x, y: p2.y - p1.y, z: p2.z - p1.z },
          { x: p3.x - p1.x, y: p3.y - p1.y, z: p3.z - p1.z }
        )
      );
      // Must be vertical: orthogonal to floorNormal
      if (Math.abs(dot(n, floorNormal)) > 0.2) continue;

      const d = -dot(n, p1);
      const inliers: number[] = [];
      for (const idx of pool) {
        const p = getPt(idx);
        if (Math.abs(dot(n, p) + d) < 100) {
          inliers.push(idx);
        }
      }
      if (inliers.length > bestInliers.length) {
        bestInliers = inliers;
        bestNormal = n;
        bestD = d;
      }
    }

    if (!bestNormal || bestInliers.length < 15) break;

    // Intersect plane with floor XZ: project inliers onto wall tangent axis in XZ
    const tangent = normalize(cross(floorNormal, bestNormal));
    let minT = Infinity;
    let maxT = -Infinity;
    let sumX = 0;
    let sumZ = 0;
    for (const idx of bestInliers) {
      const p = getPt(idx);
      sumX += p.x;
      sumZ += p.z;
      const t = p.x * tangent.x + p.z * tangent.z;
      if (t < minT) minT = t;
      if (t > maxT) maxT = t;
      remaining.delete(idx);
    }

    const meanX = sumX / bestInliers.length;
    const meanZ = sumZ / bestInliers.length;
    const meanT = meanX * tangent.x + meanZ * tangent.z;
    const span = maxT - minT;
    if (span >= 400) {
      // Suppress unused bestD warning while keeping plane equation explicit
      void bestD;
      segments.push({
        x1: meanX + (minT - meanT) * tangent.x,
        y1: meanZ + (minT - meanT) * tangent.z,
        x2: meanX + (maxT - meanT) * tangent.x,
        y2: meanZ + (maxT - meanT) * tangent.z,
      });
    }
  }

  return segments;
}
