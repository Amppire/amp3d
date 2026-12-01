import type {
  OpenSchemDocument,
  OpenSchemNode,
  OpenSchemWall,
} from '@openschem/schema';
import { createEmptyDocument } from '@openschem/schema';

export interface RawSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  thicknessMm?: number;
  heightMm?: number;
}

export interface GraphBuilderOptions {
  snapToleranceMm?: number;
  defaultWallThicknessMm?: number;
  defaultCeilingHeightMm?: number;
  documentName?: string;
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

/**
 * Projects point P onto segment AB, returning parameter t in [0, 1] and perpendicular distance.
 */
export function pointToSegmentProjection(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { t: number; projX: number; projY: number; distance: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) {
    return { t: 0, projX: ax, projY: ay, distance: dist(px, py, ax, ay) };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const projX = ax + t * dx;
  const projY = ay + t * dy;
  return { t, projX, projY, distance: dist(px, py, projX, projY) };
}

/**
 * Builds an OpenSchemDocument from raw 2D line segments:
 * 1. Clusters endpoints within `snapToleranceMm` (default 75 mm) into shared nodes.
 * 2. Splits T-junctions where a node terminates within `snapToleranceMm` of another wall's interior.
 * 3. Deduplicates zero-length and parallel duplicate edges.
 */
export function buildGraphFromSegments(
  segments: RawSegment[],
  options: GraphBuilderOptions = {}
): OpenSchemDocument {
  const snapTol = options.snapToleranceMm ?? 75;
  const defaultThickness = options.defaultWallThicknessMm ?? 150;
  const defaultHeight = options.defaultCeilingHeightMm ?? 2743;

  // Step 1: Agglomerative endpoint clustering
  interface Cluster {
    id: string;
    sumX: number;
    sumY: number;
    count: number;
    x: number;
    y: number;
  }

  const clusters: Cluster[] = [];
  let nodeCounter = 1;

  function getOrCreateCluster(x: number, y: number): string {
    let best: Cluster | null = null;
    let bestDist = snapTol;
    for (const c of clusters) {
      const d = dist(x, y, c.x, c.y);
      if (d <= bestDist) {
        bestDist = d;
        best = c;
      }
    }
    if (best) {
      best.sumX += x;
      best.sumY += y;
      best.count += 1;
      best.x = best.sumX / best.count;
      best.y = best.sumY / best.count;
      return best.id;
    }
    const id = `n_${nodeCounter++}`;
    clusters.push({ id, sumX: x, sumY: y, count: 1, x, y });
    return id;
  }

  const nodes: Record<string, OpenSchemNode> = {};
  const rawEdges: Array<{
    startNodeId: string;
    endNodeId: string;
    thicknessMm: number;
    heightMm: number;
  }> = [];

  for (const seg of segments) {
    if (dist(seg.x1, seg.y1, seg.x2, seg.y2) < 1) continue;
    const startNodeId = getOrCreateCluster(seg.x1, seg.y1);
    const endNodeId = getOrCreateCluster(seg.x2, seg.y2);
    if (startNodeId === endNodeId) continue;
    rawEdges.push({
      startNodeId,
      endNodeId,
      thicknessMm: seg.thicknessMm ?? defaultThickness,
      heightMm: seg.heightMm ?? defaultHeight,
    });
  }

  for (const c of clusters) {
    nodes[c.id] = { id: c.id, x: c.x, y: c.y, locked: false };
  }

  // Step 2: T-junction splitting
  let changed = true;
  let guard = 0;
  while (changed && guard < 100) {
    changed = false;
    guard++;
    const nodeIds = Object.keys(nodes);
    for (let i = 0; i < rawEdges.length; i++) {
      const edge = rawEdges[i]!;
      const a = nodes[edge.startNodeId]!;
      const b = nodes[edge.endNodeId]!;
      const segLen = dist(a.x, a.y, b.x, b.y);
      if (segLen < 1) continue;

      for (const nid of nodeIds) {
        if (nid === edge.startNodeId || nid === edge.endNodeId) continue;
        const p = nodes[nid]!;
        const proj = pointToSegmentProjection(p.x, p.y, a.x, a.y, b.x, b.y);
        // Ensure it's strictly interior (away from endpoints by > snapTol/2 or t in (0.02, 0.98))
        const distFromA = dist(proj.projX, proj.projY, a.x, a.y);
        const distFromB = dist(proj.projX, proj.projY, b.x, b.y);
        if (proj.distance <= snapTol && distFromA > snapTol * 0.5 && distFromB > snapTol * 0.5) {
          // Snap node onto centerline if close and split the edge
          p.x = proj.projX;
          p.y = proj.projY;
          rawEdges.splice(
            i,
            1,
            {
              startNodeId: edge.startNodeId,
              endNodeId: nid,
              thicknessMm: edge.thicknessMm,
              heightMm: edge.heightMm,
            },
            {
              startNodeId: nid,
              endNodeId: edge.endNodeId,
              thicknessMm: edge.thicknessMm,
              heightMm: edge.heightMm,
            }
          );
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
  }

  // Step 3: Deduplicate edges
  const walls: Record<string, OpenSchemWall> = {};
  const seenPairs = new Set<string>();
  let wallCounter = 1;

  for (const edge of rawEdges) {
    if (edge.startNodeId === edge.endNodeId) continue;
    const key =
      edge.startNodeId < edge.endNodeId
        ? `${edge.startNodeId}::${edge.endNodeId}`
        : `${edge.endNodeId}::${edge.startNodeId}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);

    const id = `w_${wallCounter++}`;
    walls[id] = {
      id,
      startNodeId: edge.startNodeId,
      endNodeId: edge.endNodeId,
      thicknessMm: edge.thicknessMm,
      heightMm: edge.heightMm,
      openings: [],
    };
  }

  return createEmptyDocument({
    name: options.documentName ?? 'Imported Space',
    defaultWallThicknessMm: defaultThickness,
    defaultCeilingHeightMm: defaultHeight,
    nodes,
    walls,
  });
}
