'use client';

import { Group, Layer, Line, Rect, Text } from 'react-konva';
import type { OpenSchemDocument } from '@openschem/schema';
import type { SelectionState, StudioTool } from '@/store/useStudioStore';

interface FixtureLayerProps {
  doc: OpenSchemDocument;
  viewportScale: number;
  selection: SelectionState | null;
  activeTool: StudioTool;
  onSelect: (sel: SelectionState | null) => void;
  onMoveFixture: (fixtureId: string, x: number, y: number) => void;
}

export function FixtureLayer({
  doc,
  viewportScale,
  selection,
  activeTool,
  onSelect,
  onMoveFixture,
}: FixtureLayerProps) {
  const fixtures = Object.values(doc.fixtures ?? {});
  if (fixtures.length === 0) return null;

  const invScale = 1 / viewportScale;
  const gridMm = doc.displayUnit === 'ft' || doc.displayUnit === 'in' ? 152.4 : 100;

  return (
    <Layer>
      {fixtures.map((fix) => {
        const isSelected = selection?.kind === 'fixture' && selection.id === fix.id;
        const fill = fix.color ?? '#475569';

        return (
          <Group
            key={fix.id}
            x={fix.x}
            y={fix.y}
            rotation={fix.rotationDeg}
            draggable={activeTool === 'select'}
            onClick={(e) => {
              e.cancelBubble = true;
              onSelect({ kind: 'fixture', id: fix.id });
            }}
            onDragEnd={(e) => {
              const pos = e.target.position();
              const snappedX = Math.round(pos.x / gridMm) * gridMm;
              const snappedY = Math.round(pos.y / gridMm) * gridMm;
              e.target.position({ x: snappedX, y: snappedY });
              onMoveFixture(fix.id, snappedX, snappedY);
            }}
          >
            {/* Main footprint */}
            <Rect
              x={-fix.widthMm / 2}
              y={-fix.depthMm / 2}
              width={fix.widthMm}
              height={fix.depthMm}
              cornerRadius={40}
              fill={fill}
              opacity={isSelected ? 0.85 : 0.6}
              stroke={isSelected ? '#38bdf8' : '#94a3b8'}
              strokeWidth={(isSelected ? 2.5 : 1.2) * invScale}
            />
            {/* Front orientation indicator along +Y edge */}
            <Line
              points={[-fix.widthMm * 0.25, fix.depthMm / 2 - 60, fix.widthMm * 0.25, fix.depthMm / 2 - 60]}
              stroke={isSelected ? '#e0f2fe' : '#cbd5e1'}
              strokeWidth={1.5 * invScale}
              listening={false}
            />
            {/* Label */}
            <Text
              x={-fix.widthMm / 2}
              y={-7 * invScale}
              width={fix.widthMm}
              align="center"
              text={fix.name}
              fontSize={10 * invScale}
              fill="#f8fafc"
              listening={false}
            />
          </Group>
        );
      })}
    </Layer>
  );
}
