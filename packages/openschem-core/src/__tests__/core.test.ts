import { describe, expect, it } from 'vitest';
import { buildGraphFromSegments } from '../graph-builder.js';
import { orthogonalizeDocument } from '../orthogonalize.js';
import { applyTwoPointScale } from '../scale-solver.js';
import { extractRoomPolygons } from '../polygonize.js';

describe('openschem-core geometry solvers', () => {
  it('clusters nearby endpoints and splits T-junctions', () => {
    // 4m x 3m outer box + an interior divider forming a T-junction
    const doc = buildGraphFromSegments(
      [
        { x1: 0, y1: 0, x2: 4000, y2: 0 },
        { x1: 4010, y1: 5, x2: 4000, y2: 3000 },
        { x1: 4000, y1: 3000, x2: 0, y2: 3000 },
        { x1: 0, y1: 3000, x2: 5, y2: -5 },
        // Interior vertical divider from top (2000, 10) to bottom (2000, 2990)
        { x1: 2000, y1: 10, x2: 2000, y2: 2990 },
      ],
      { snapToleranceMm: 75 }
    );

    // 4 corners + 2 T-junction nodes = 6 nodes, 7 walls
    expect(Object.keys(doc.nodes)).toHaveLength(6);
    expect(Object.keys(doc.walls)).toHaveLength(7);

    const rooms = extractRoomPolygons(doc);
    expect(Object.keys(rooms)).toHaveLength(2);
  });

  it('orthogonalizes near-axis walls and merges collinear degree-2 walls', () => {
    const doc = buildGraphFromSegments([
      { x1: 0, y1: 0, x2: 2000, y2: 20 }, // ~0.57 deg
      { x1: 2000, y1: 20, x2: 4000, y2: 0 }, // collinear continuation
    ]);
    const ortho = orthogonalizeDocument(doc, 3.0);
    expect(Object.keys(ortho.walls)).toHaveLength(1);
    expect(Object.keys(ortho.nodes)).toHaveLength(2);
  });

  it('scales node coordinates uniformly with two-point calibration', () => {
    const doc = buildGraphFromSegments([{ x1: 0, y1: 0, x2: 100, y2: 0 }]);
    const scaled = applyTwoPointScale(doc, { x: 0, y: 0 }, { x: 100, y: 0 }, 5000);
    const wall = Object.values(scaled.walls)[0]!;
    const start = scaled.nodes[wall.startNodeId]!;
    const end = scaled.nodes[wall.endNodeId]!;
    expect(Math.hypot(end.x - start.x, end.y - start.y)).toBeCloseTo(5000, 3);
    expect(wall.thicknessMm).toBe(150);
  });
});
