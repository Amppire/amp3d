import type { OpenSchemDocument, OpenSchemNode, OpenSchemWall } from '@openschem/schema';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

/**
 * Snaps near-orthogonal/45° walls within `orthogonalSnapDeg` (default 3.0°) to exact
 * multiples of 45°, and merges adjacent collinear walls sharing a degree-2 node.
 */
export function orthogonalizeDocument(
  doc: OpenSchemDocument,
  orthogonalSnapDeg = 3.0
): OpenSchemDocument {
  const nodes: Record<string, OpenSchemNode> = {};
  for (const [id, n] of Object.entries(doc.nodes)) {
    nodes[id] = { ...n };
  }
  const walls: Record<string, OpenSchemWall> = {};
  for (const [id, w] of Object.entries(doc.walls)) {
    walls[id] = { ...w, openings: w.openings.map((o) => ({ ...o })) };
  }

  // 1. Angle snapping
  for (const wall of Object.values(walls)) {
    const start = nodes[wall.startNodeId];
    const end = nodes[wall.endNodeId];
    if (!start || !end) continue;
    if (start.locked && end.locked) continue;

    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) continue;

    const angleDeg = Math.atan2(dy, dx) * RAD_TO_DEG;
    const snappedDeg = Math.round(angleDeg / 45) * 45;
    if (Math.abs(angleDeg - snappedDeg) <= orthogonalSnapDeg) {
      const rad = snappedDeg * DEG_TO_RAD;
      if (!end.locked) {
        end.x = start.x + len * Math.cos(rad);
        end.y = start.y + len * Math.sin(rad);
      } else {
        start.x = end.x - len * Math.cos(rad);
        start.y = end.y - len * Math.sin(rad);
      }
    }
  }

  // 2. Merge adjacent collinear walls sharing a degree-2 node
  let merged = true;
  let guard = 0;
  while (merged && guard < 100) {
    merged = false;
    guard++;

    // Build adjacency: nodeId -> wallIds
    const adj = new Map<string, string[]>();
    for (const w of Object.values(walls)) {
      if (!adj.has(w.startNodeId)) adj.set(w.startNodeId, []);
      if (!adj.has(w.endNodeId)) adj.set(w.endNodeId, []);
      adj.get(w.startNodeId)!.push(w.id);
      adj.get(w.endNodeId)!.push(w.id);
    }

    for (const [nodeId, connectedIds] of adj.entries()) {
      const node = nodes[nodeId];
      if (!node || node.locked || connectedIds.length !== 2) continue;

      const w1 = walls[connectedIds[0]!]!;
      const w2 = walls[connectedIds[1]!]!;
      if (
        Math.abs(w1.thicknessMm - w2.thicknessMm) > 1e-3 ||
        Math.abs(w1.heightMm - w2.heightMm) > 1e-3
      ) {
        continue;
      }

      // Orient w1 so it ends at nodeId, and w2 so it starts at nodeId
      const other1Id = w1.startNodeId === nodeId ? w1.endNodeId : w1.startNodeId;
      const other2Id = w2.startNodeId === nodeId ? w2.endNodeId : w2.startNodeId;
      if (other1Id === other2Id) continue;

      const p1 = nodes[other1Id]!;
      const pm = node;
      const p2 = nodes[other2Id]!;

      const v1x = pm.x - p1.x;
      const v1y = pm.y - p1.y;
      const v2x = p2.x - pm.x;
      const v2y = p2.y - pm.y;
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 < 1e-3 || l2 < 1e-3) continue;

      const dot = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (dot > Math.cos(1.0 * DEG_TO_RAD)) {
        // Collinear! Merge w1 and w2 into w1 from other1Id -> other2Id
        const w1Reversed = w1.startNodeId === nodeId;
        const w2Reversed = w2.endNodeId === nodeId;

        const w1Openings = w1.openings.map((o) => ({
          ...o,
          offsetMm: w1Reversed ? Math.max(0, l1 - o.offsetMm - o.widthMm) : o.offsetMm,
        }));
        const w2Openings = w2.openings.map((o) => ({
          ...o,
          offsetMm: l1 + (w2Reversed ? Math.max(0, l2 - o.offsetMm - o.widthMm) : o.offsetMm),
        }));

        walls[w1.id] = {
          ...w1,
          startNodeId: other1Id,
          endNodeId: other2Id,
          openings: [...w1Openings, ...w2Openings],
        };
        delete walls[w2.id];
        delete nodes[nodeId];
        merged = true;
        break;
      }
    }
  }

  return {
    ...doc,
    nodes,
    walls,
  };
}
