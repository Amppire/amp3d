import type { OpenSchemDocument, OpenSchemNode, OpenSchemWall } from '@openschem/schema';

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Uniformly scales all node coordinates and opening offsets/widths in an OpenSchemDocument
 * using a two-point reference calibration: `scale = targetDistanceMm / ||p2 - p1||`.
 * Preserves wall thickness and ceiling height.
 */
export function applyTwoPointScale(
  doc: OpenSchemDocument,
  p1: Point2D,
  p2: Point2D,
  targetDistanceMm: number
): OpenSchemDocument {
  const currentDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (currentDist <= 1e-6 || targetDistanceMm <= 0) {
    throw new Error('Invalid calibration points or target distance');
  }

  const scale = targetDistanceMm / currentDist;
  const nodes: Record<string, OpenSchemNode> = {};
  for (const [id, n] of Object.entries(doc.nodes)) {
    nodes[id] = {
      ...n,
      x: n.x * scale,
      y: n.y * scale,
    };
  }

  const walls: Record<string, OpenSchemWall> = {};
  for (const [id, w] of Object.entries(doc.walls)) {
    walls[id] = {
      ...w,
      openings: w.openings.map((o) => ({
        ...o,
        offsetMm: o.offsetMm * scale,
        widthMm: o.widthMm * scale,
      })),
    };
  }

  const reference = doc.reference
    ? {
        ...doc.reference,
        pixelsPerMm: doc.reference.pixelsPerMm ? doc.reference.pixelsPerMm / scale : undefined,
        originOffsetMm: [
          doc.reference.originOffsetMm[0] * scale,
          doc.reference.originOffsetMm[1] * scale,
        ] as [number, number],
      }
    : undefined;

  return {
    ...doc,
    nodes,
    walls,
    ...(reference ? { reference } : {}),
  };
}
