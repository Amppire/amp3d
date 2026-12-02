'use client';

import { Layer, Group, Rect, Text } from 'react-konva';
import type { OpenSchemDocument } from '@openschem/schema';
import { formatLength } from '@openschem/schema';
import { getWallLengthMm } from '@/store/selectors';

interface DimensionLayerProps {
  doc: OpenSchemDocument;
  viewportScale: number;
  onEditWallDimension: (wallId: string, screenX: number, screenY: number) => void;
}

export function DimensionLayer({
  doc,
  viewportScale,
  onEditWallDimension,
}: DimensionLayerProps) {
  const invScale = 1 / viewportScale;

  return (
    <Layer>
      {Object.values(doc.walls).map((wall) => {
        const a = doc.nodes[wall.startNodeId];
        const b = doc.nodes[wall.endNodeId];
        if (!a || !b) return null;

        const lenMm = getWallLengthMm(doc, wall);
        if (lenMm < 50) return null;

        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const label = formatLength(lenMm, doc.displayUnit);
        const pillW = Math.max(64, label.length * 7.5) * invScale;
        const pillH = 20 * invScale;

        return (
          <Group
            key={`dim_${wall.id}`}
            x={mx}
            y={my}
            onClick={(e) => {
              e.cancelBubble = true;
              const stage = e.target.getStage();
              const pos = stage?.getPointerPosition();
              if (pos) {
                onEditWallDimension(wall.id, pos.x, pos.y);
              }
            }}
          >
            <Rect
              x={-pillW / 2}
              y={-pillH / 2}
              width={pillW}
              height={pillH}
              cornerRadius={4 * invScale}
              fill="rgba(15, 23, 42, 0.9)"
              stroke="#334155"
              strokeWidth={1 * invScale}
            />
            <Text
              x={-pillW / 2}
              y={-pillH / 2 + 4 * invScale}
              width={pillW}
              align="center"
              text={label}
              fontSize={11 * invScale}
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              fill="#e2e8f0"
            />
          </Group>
        );
      })}
    </Layer>
  );
}
