import type { OpenSchemDocument, OpenSchemRoom } from '@openschem/schema';

interface HalfEdge {
  id: number;
  from: string;
  to: string;
  angle: number;
  twin: number;
  visited: boolean;
}

/**
 * Signed polygon area via shoelace formula.
 * Positive for counter-clockwise in standard XY, negative for clockwise.
 */
export function computePolygonSignedArea(points: Array<{ x: number; y: number }>): number {
  let area = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

/**
 * Extracts closed minimal room polygons from an OpenSchemDocument using a planar
 * half-edge face traversal. Filters out the unbounded outer face and degenerate cycles.
 */
export function extractRoomPolygons(
  doc: OpenSchemDocument,
  minAreaSqMm = 10_000
): Record<string, OpenSchemRoom> {
  const halfEdges: HalfEdge[] = [];
  const outgoing = new Map<string, number[]>();

  for (const wall of Object.values(doc.walls)) {
    const a = doc.nodes[wall.startNodeId];
    const b = doc.nodes[wall.endNodeId];
    if (!a || !b || wall.startNodeId === wall.endNodeId) continue;

    const id1 = halfEdges.length;
    const id2 = id1 + 1;
    const angle1 = Math.atan2(b.y - a.y, b.x - a.x);
    const angle2 = Math.atan2(a.y - b.y, a.x - b.x);

    halfEdges.push({
      id: id1,
      from: wall.startNodeId,
      to: wall.endNodeId,
      angle: angle1,
      twin: id2,
      visited: false,
    });
    halfEdges.push({
      id: id2,
      from: wall.endNodeId,
      to: wall.startNodeId,
      angle: angle2,
      twin: id1,
      visited: false,
    });

    if (!outgoing.has(wall.startNodeId)) outgoing.set(wall.startNodeId, []);
    if (!outgoing.has(wall.endNodeId)) outgoing.set(wall.endNodeId, []);
    outgoing.get(wall.startNodeId)!.push(id1);
    outgoing.get(wall.endNodeId)!.push(id2);
  }

  // Sort outgoing half-edges at each vertex by ascending angle (CCW)
  for (const list of outgoing.values()) {
    list.sort((e1, e2) => halfEdges[e1]!.angle - halfEdges[e2]!.angle);
  }

  // Next half-edge for minimal CCW interior face:
  // Arriving at `v` via `e` (twin is outgoing from `v` with angle `twin.angle`),
  // pick the previous outgoing edge in CCW order (i.e. tightest left turn).
  function nextHalfEdge(edgeId: number): number {
    const e = halfEdges[edgeId]!;
    const twinId = e.twin;
    const list = outgoing.get(e.to);
    if (!list || list.length === 0) return -1;
    const idx = list.indexOf(twinId);
    if (idx === -1) return -1;
    const prevIdx = (idx - 1 + list.length) % list.length;
    return list[prevIdx]!;
  }

  // Preserve existing room metadata by canonical sorted nodeIds signature
  const existingBySig = new Map<string, OpenSchemRoom>();
  const reservedIds = new Set<string>();
  for (const room of Object.values(doc.rooms)) {
    const sig = [...room.nodeIds].sort().join('|');
    existingBySig.set(sig, room);
    reservedIds.add(room.id);
  }

  const rooms: Record<string, OpenSchemRoom> = {};
  let roomIdx = 1;

  for (let i = 0; i < halfEdges.length; i++) {
    const startEdge = halfEdges[i]!;
    if (startEdge.visited) continue;

    const cycleNodes: string[] = [];
    let currId = i;
    let valid = true;
    let steps = 0;

    while (steps < halfEdges.length + 2) {
      const curr = halfEdges[currId]!;
      if (curr.visited) {
        if (currId !== i) valid = false;
        break;
      }
      curr.visited = true;
      cycleNodes.push(curr.from);
      const nextId = nextHalfEdge(currId);
      if (nextId === -1) {
        valid = false;
        break;
      }
      currId = nextId;
      steps++;
    }

    if (!valid || cycleNodes.length < 3) continue;

    // Must be a simple cycle (no repeated vertices, no dead-end spurs)
    if (new Set(cycleNodes).size !== cycleNodes.length) continue;

    const pts = cycleNodes.map((nid) => doc.nodes[nid]!);
    const signedArea = computePolygonSignedArea(pts);

    // Interior minimal faces with tightest-left-turn walk have positive signed area (CCW);
    // the unbounded outer boundary has negative signed area (CW).
    if (signedArea <= minAreaSqMm) continue;

    const sig = [...cycleNodes].sort().join('|');
    const existing = existingBySig.get(sig);
    let id = existing?.id;
    if (!id || rooms[id]) {
      while (reservedIds.has(`room_${roomIdx}`) || rooms[`room_${roomIdx}`]) {
        roomIdx++;
      }
      id = `room_${roomIdx}`;
    }
    rooms[id] = {
      id,
      name: existing?.name ?? `Room ${roomIdx}`,
      nodeIds: cycleNodes,
      floorMaterial: existing?.floorMaterial ?? 'hardwood',
      ...(existing?.ceilingHeightMm ? { ceilingHeightMm: existing.ceilingHeightMm } : {}),
    };
    roomIdx++;
  }

  return rooms;
}
