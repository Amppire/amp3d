import type { OpenSchemDocument, OpenSchemOpening } from '@openschem/schema';
import { pointToSegmentProjection } from '@openschem/core';

export interface BoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Extracts connected-component bounding boxes from a binary mask (0 or 255).
 */
export function extractBoundingBoxes(
  mask: Uint8Array,
  width: number,
  height: number,
  minPixels = 16
): BoundingBox[] {
  const visited = new Uint8Array(width * height);
  const boxes: BoundingBox[] = [];
  const queue = new Int32Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (mask[start] === 0 || visited[start]) continue;

      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      visited[start] = 1;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;

      while (head < tail) {
        const idx = queue[head++]!;
        const cx = idx % width;
        const cy = (idx - cx) / width;
        count++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [
          cx > 0 ? idx - 1 : -1,
          cx < width - 1 ? idx + 1 : -1,
          cy > 0 ? idx - width : -1,
          cy < height - 1 ? idx + width : -1,
        ];
        for (const n of neighbors) {
          if (n >= 0 && !visited[n] && mask[n]! > 0) {
            visited[n] = 1;
            queue[tail++] = n;
          }
        }
      }

      if (count >= minPixels) {
        boxes.push({ minX, minY, maxX, maxY });
      }
    }
  }

  return boxes;
}

/**
 * Estimates initial pixelsPerMm assuming median detected door width = 914 mm (36 in).
 */
export function estimatePixelsPerMmFromDoors(doorBoxes: BoundingBox[]): number {
  if (doorBoxes.length === 0) return 0.1;
  const spans = doorBoxes
    .map((b) => Math.max(b.maxX - b.minX, b.maxY - b.minY))
    .filter((s) => s > 5)
    .sort((a, b) => a - b);
  if (spans.length === 0) return 0.1;
  const medianPx = spans[Math.floor(spans.length / 2)]!;
  return medianPx / 914;
}

/**
 * Projects door and window bounding boxes onto the nearest wall centerline within `maxDistMm` (200 mm).
 */
export function attachOpeningsToWalls(
  doc: OpenSchemDocument,
  doorBoxes: BoundingBox[],
  windowBoxes: BoundingBox[],
  pixelsPerMm: number,
  maxDistMm = 200
): OpenSchemDocument {
  const walls = { ...doc.walls };
  let openingIdx = 1;

  const projectBoxes = (boxes: BoundingBox[], kind: 'door' | 'window') => {
    for (const box of boxes) {
      const cxMm = ((box.minX + box.maxX) / 2) / pixelsPerMm;
      const cyMm = ((box.minY + box.maxY) / 2) / pixelsPerMm;
      const spanMm = Math.max(box.maxX - box.minX, box.maxY - box.minY) / pixelsPerMm;

      let bestWallId: string | null = null;
      let bestDist = maxDistMm;
      let bestOffsetMm = 0;

      for (const wall of Object.values(walls)) {
        const a = doc.nodes[wall.startNodeId];
        const b = doc.nodes[wall.endNodeId];
        if (!a || !b) continue;
        const proj = pointToSegmentProjection(cxMm, cyMm, a.x, a.y, b.x, b.y);
        if (proj.distance <= bestDist) {
          const wallLen = Math.hypot(b.x - a.x, b.y - a.y);
          const halfWidth = Math.min(spanMm / 2, wallLen * 0.4);
          bestDist = proj.distance;
          bestWallId = wall.id;
          bestOffsetMm = Math.max(0, Math.min(wallLen - spanMm, proj.t * wallLen - halfWidth));
        }
      }

      if (bestWallId) {
        const target = walls[bestWallId]!;
        const opening: OpenSchemOpening = {
          id: `op_${openingIdx++}`,
          type: kind,
          offsetMm: bestOffsetMm,
          widthMm: Math.max(400, spanMm),
          heightMm: kind === 'door' ? 2134 : 1200,
          sillHeightMm: kind === 'door' ? 0 : 900,
          ...(kind === 'door' ? { swingDirection: 'in-left' as const } : {}),
        };
        walls[bestWallId] = {
          ...target,
          openings: [...target.openings, opening],
        };
      }
    }
  };

  projectBoxes(doorBoxes, 'door');
  projectBoxes(windowBoxes, 'window');

  return { ...doc, walls };
}
