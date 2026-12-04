'use client';

import { Arc, Circle, Group, Layer, Line, Rect, Text } from 'react-konva';
import type { OpenSchemDocument } from '@openschem/schema';
import { formatArea } from '@openschem/schema';
import { getRoomAreaSqMm } from '@/store/selectors';
import { useStudioStore, type SelectionState, type StudioTool } from '@/store/useStudioStore';
import { computeSnap } from './snapEngine';

interface WallLayerProps {
  doc: OpenSchemDocument;
  viewportScale: number;
  selection: SelectionState | null;
  activeTool: StudioTool;
  onSelect: (sel: SelectionState | null) => void;
  onMoveNode: (nodeId: string, x: number, y: number) => void;
  onWallClickForOpening: (wallId: string, worldX: number, worldY: number) => void;
}

export function WallLayer({
  doc,
  viewportScale,
  selection,
  activeTool,
  onSelect,
  onMoveNode,
  onWallClickForOpening,
}: WallLayerProps) {
  const invScale = 1 / viewportScale;

  return (
    <Layer>
      {/* Room floor polygons & labels */}
      {Object.values(doc.rooms).map((room) => {
        const pts = room.nodeIds
          .map((id) => doc.nodes[id])
          .filter((n): n is NonNullable<typeof n> => Boolean(n));
        if (pts.length < 3) return null;
        const flat = pts.flatMap((p) => [p.x, p.y]);
        const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
        const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        const areaSqMm = getRoomAreaSqMm(doc, room);
        const isSelected = selection?.kind === 'room' && selection.id === room.id;

        return (
          <Group
            key={room.id}
            onClick={(e) => {
              e.cancelBubble = true;
              onSelect({ kind: 'room', id: room.id });
            }}
          >
            <Line
              points={flat}
              closed
              fill={isSelected ? 'rgba(56, 189, 248, 0.18)' : 'rgba(30, 41, 59, 0.45)'}
              stroke="rgba(56, 189, 248, 0.15)"
              strokeWidth={1 * invScale}
            />
            <Text
              x={cx - 800}
              y={cy - 180}
              width={1600}
              align="center"
              text={`${room.name}\n${formatArea(areaSqMm, doc.displayUnit)}`}
              fontSize={13 * invScale}
              fill="#94a3b8"
              listening={false}
            />
          </Group>
        );
      })}

      {/* Walls & openings */}
      {Object.values(doc.walls).map((wall) => {
        const a = doc.nodes[wall.startNodeId];
        const b = doc.nodes[wall.endNodeId];
        if (!a || !b) return null;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) return null;

        const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
        const isSelected = selection?.kind === 'wall' && selection.id === wall.id;

        return (
          <Group
            key={wall.id}
            x={a.x}
            y={a.y}
            rotation={angleDeg}
            onClick={(e) => {
              e.cancelBubble = true;
              if (activeTool === 'add_door' || activeTool === 'add_window') {
                const stage = e.target.getStage();
                const pointer = stage?.getPointerPosition();
                if (stage && pointer) {
                  const tr = stage.getAbsoluteTransform().copy().invert();
                  const worldPt = tr.point(pointer);
                  onWallClickForOpening(wall.id, worldPt.x, worldPt.y);
                }
                return;
              }
              onSelect({ kind: 'wall', id: wall.id });
            }}
          >
            {/* Main wall body */}
            <Rect
              x={0}
              y={-wall.thicknessMm / 2}
              width={len}
              height={wall.thicknessMm}
              fill={isSelected ? '#38bdf8' : '#cbd5e1'}
              stroke={isSelected ? '#0284c7' : '#475569'}
              strokeWidth={1.5 * invScale}
            />

            {/* Openings along wall */}
            {wall.openings.map((op) => {
              const isOpSelected = selection?.kind === 'opening' && selection.id === op.id;
              const isDoor = op.type === 'door' || op.type === 'double_door' || op.type === 'sliding_door';
              return (
                <Group
                  key={op.id}
                  x={op.offsetMm}
                  y={0}
                  onClick={(e) => {
                    e.cancelBubble = true;
                    onSelect({ kind: 'opening', id: op.id, parentWallId: wall.id });
                  }}
                >
                  {/* Opening cutout gap */}
                  <Rect
                    x={0}
                    y={-wall.thicknessMm / 2 - 2}
                    width={op.widthMm}
                    height={wall.thicknessMm + 4}
                    fill="#0b0f17"
                    stroke={isOpSelected ? '#f59e0b' : '#64748b'}
                    strokeWidth={1 * invScale}
                  />
                  {isDoor ? (
                    (() => {
                      const swing = op.swingDirection ?? 'in-left';
                      const isRight = swing === 'in-right' || swing === 'out-right';
                      const isOut = swing === 'out-left' || swing === 'out-right';
                      const hingeX = isRight ? op.widthMm : 0;
                      const hingeY = isOut ? wall.thicknessMm / 2 : -wall.thicknessMm / 2;
                      const leafEndY = isOut ? hingeY + op.widthMm : hingeY - op.widthMm;
                      const arcRot = isOut ? (isRight ? 90 : 0) : isRight ? 180 : -90;
                      return (
                        <>
                          {/* Door leaf */}
                          <Line
                            points={[hingeX, hingeY, hingeX, leafEndY]}
                            stroke={isOpSelected ? '#f59e0b' : '#38bdf8'}
                            strokeWidth={2 * invScale}
                          />
                          {/* Door swing arc */}
                          <Arc
                            x={hingeX}
                            y={hingeY}
                            innerRadius={op.widthMm}
                            outerRadius={op.widthMm}
                            angle={90}
                            rotation={arcRot}
                            stroke={isOpSelected ? '#f59e0b' : 'rgba(56, 189, 248, 0.6)'}
                            strokeWidth={1 * invScale}
                            dash={[6 * invScale, 4 * invScale]}
                          />
                        </>
                      );
                    })()
                  ) : (
                    /* Window glazing centerline */
                    <Line
                      points={[0, 0, op.widthMm, 0]}
                      stroke={isOpSelected ? '#f59e0b' : '#22d3ee'}
                      strokeWidth={2.5 * invScale}
                    />
                  )}
                </Group>
              );
            })}
          </Group>
        );
      })}

      {/* Draggable corner nodes */}
      {Object.values(doc.nodes).map((node) => {
        const isSelected = selection?.kind === 'node' && selection.id === node.id;
        return (
          <Circle
            key={node.id}
            x={node.x}
            y={node.y}
            radius={6 * invScale}
            fill={node.locked ? '#f59e0b' : isSelected ? '#38bdf8' : '#f8fafc'}
            stroke="#0f172a"
            strokeWidth={2 * invScale}
            draggable={!node.locked && activeTool === 'select'}
            onClick={(e) => {
              e.cancelBubble = true;
              onSelect({ kind: 'node', id: node.id });
            }}
            onDragStart={() => {
              useStudioStore.temporal.getState().pause();
            }}
            onDragMove={(e) => {
              const pos = e.target.position();
              const snapped = computeSnap(pos.x, pos.y, doc, viewportScale, node.id);
              e.target.position({ x: snapped.x, y: snapped.y });
              onMoveNode(node.id, snapped.x, snapped.y);
            }}
            onDragEnd={(e) => {
              const pos = e.target.position();
              useStudioStore.temporal.getState().resume();
              onMoveNode(node.id, pos.x, pos.y);
            }}
          />
        );
      })}
    </Layer>
  );
}
