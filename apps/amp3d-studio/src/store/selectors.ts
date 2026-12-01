import type {
  OpenSchemDocument,
  OpenSchemRoom,
  OpenSchemWall,
} from '@openschem/schema';
import { computePolygonSignedArea } from '@openschem/core';

export function getWallLengthMm(doc: OpenSchemDocument, wall: OpenSchemWall): number {
  const a = doc.nodes[wall.startNodeId];
  const b = doc.nodes[wall.endNodeId];
  if (!a || !b) return 0;
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function getWallAngleDeg(doc: OpenSchemDocument, wall: OpenSchemWall): number {
  const a = doc.nodes[wall.startNodeId];
  const b = doc.nodes[wall.endNodeId];
  if (!a || !b) return 0;
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function getRoomAreaSqMm(doc: OpenSchemDocument, room: OpenSchemRoom): number {
  const pts = room.nodeIds
    .map((id) => doc.nodes[id])
    .filter((n): n is NonNullable<typeof n> => Boolean(n));
  if (pts.length < 3) return 0;
  return Math.abs(computePolygonSignedArea(pts));
}

export function getTotalAreaSqMm(doc: OpenSchemDocument): number {
  return Object.values(doc.rooms).reduce((sum, r) => sum + getRoomAreaSqMm(doc, r), 0);
}
