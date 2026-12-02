import type { LengthUnit, OpenSchemDocument } from '@openschem/schema';
import { pointToSegmentProjection } from '@openschem/core';

export interface SnapGuide {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface SnapResult {
  x: number;
  y: number;
  snappedNodeId?: string;
  snappedWallId?: string;
  guides: SnapGuide[];
}

/**
 * Priority snapping engine for 2D CAD drafting:
 * 1. Existing node within 15px screen radius
 * 2. Existing wall centerline within 12px screen radius (T-junction)
 * 3. Orthogonal alignment guides (0° / 90°) relative to existing nodes
 * 4. Grid increments (100 mm metric or 6 in = 152.4 mm imperial)
 */
export function computeSnap(
  worldX: number,
  worldY: number,
  doc: OpenSchemDocument,
  viewportScale: number,
  excludeNodeId?: string
): SnapResult {
  const nodeRadiusMm = 15 / viewportScale;
  const wallRadiusMm = 12 / viewportScale;
  const alignRadiusMm = 10 / viewportScale;
  const guides: SnapGuide[] = [];

  // 1. Snap to existing node
  let bestNodeId: string | undefined;
  let bestNodeDist = nodeRadiusMm;
  for (const node of Object.values(doc.nodes)) {
    if (node.id === excludeNodeId) continue;
    const d = Math.hypot(node.x - worldX, node.y - worldY);
    if (d <= bestNodeDist) {
      bestNodeDist = d;
      bestNodeId = node.id;
    }
  }
  if (bestNodeId) {
    const n = doc.nodes[bestNodeId]!;
    return { x: n.x, y: n.y, snappedNodeId: bestNodeId, guides };
  }

  // 2. Snap to existing wall centerline
  let bestWallId: string | undefined;
  let bestWallDist = wallRadiusMm;
  let bestProjX = worldX;
  let bestProjY = worldY;
  for (const wall of Object.values(doc.walls)) {
    if (wall.startNodeId === excludeNodeId || wall.endNodeId === excludeNodeId) continue;
    const a = doc.nodes[wall.startNodeId];
    const b = doc.nodes[wall.endNodeId];
    if (!a || !b) continue;
    const proj = pointToSegmentProjection(worldX, worldY, a.x, a.y, b.x, b.y);
    if (proj.distance <= bestWallDist) {
      bestWallDist = proj.distance;
      bestWallId = wall.id;
      bestProjX = proj.projX;
      bestProjY = proj.projY;
    }
  }
  if (bestWallId) {
    return { x: bestProjX, y: bestProjY, snappedWallId: bestWallId, guides };
  }

  // 3. Orthogonal alignment guides (0° / 90°)
  let snappedX = worldX;
  let snappedY = worldY;
  let alignedX = false;
  let alignedY = false;

  for (const node of Object.values(doc.nodes)) {
    if (node.id === excludeNodeId) continue;
    if (!alignedX && Math.abs(node.x - worldX) <= alignRadiusMm) {
      snappedX = node.x;
      alignedX = true;
      guides.push({ x1: node.x, y1: node.y, x2: node.x, y2: worldY });
    }
    if (!alignedY && Math.abs(node.y - worldY) <= alignRadiusMm) {
      snappedY = node.y;
      alignedY = true;
      guides.push({ x1: node.x, y1: node.y, x2: worldX, y2: node.y });
    }
  }

  // 4. Grid snap for any unaligned axis
  const unit: LengthUnit = doc.displayUnit;
  const gridMm = unit === 'ft' || unit === 'in' ? 152.4 : 100;
  if (!alignedX) snappedX = Math.round(snappedX / gridMm) * gridMm;
  if (!alignedY) snappedY = Math.round(snappedY / gridMm) * gridMm;

  return { x: snappedX, y: snappedY, guides };
}
