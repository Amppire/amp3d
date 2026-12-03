'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Layer, Line, Stage } from 'react-konva';
import type Konva from 'konva';
import { formatLength, parseLengthInput } from '@openschem/schema';
import { pointToSegmentProjection } from '@openschem/core';
import { useStudioStore } from '@/store/useStudioStore';
import { getWallLengthMm } from '@/store/selectors';
import { ReferenceLayer } from './ReferenceLayer';
import { WallLayer } from './WallLayer';
import { DimensionLayer } from './DimensionLayer';
import { ScaleCalibrator } from './ScaleCalibrator';
import { computeSnap, type SnapGuide } from './snapEngine';

export function DraftingStage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);

  const [size, setSize] = useState({ width: 640, height: 480 });
  const [viewportScale, setViewportScale] = useState(0.06); // ~60px per 1000mm
  const [panOffset, setPanOffset] = useState({ x: 320, y: 240 });
  const [isPanning, setIsPanning] = useState(false);
  const lastPointer = useRef({ x: 0, y: 0 });

  // Wall drawing state
  const [drawStart, setDrawStart] = useState<{
    x: number;
    y: number;
    nodeId?: string;
    wallId?: string;
  } | null>(null);
  const [drawCurrent, setDrawCurrent] = useState<{ x: number; y: number } | null>(null);
  const [guides, setGuides] = useState<SnapGuide[]>([]);

  // Scale calibration state
  const [calibPoints, setCalibPoints] = useState<Array<{ x: number; y: number }>>([]);
  const [calibInput, setCalibInput] = useState('');

  // Inline dimension editing state
  const [editingDim, setEditingDim] = useState<{
    wallId: string;
    x: number;
    y: number;
    value: string;
  } | null>(null);

  const doc = useStudioStore((s) => s.document);
  const activeTool = useStudioStore((s) => s.activeTool);
  const selection = useStudioStore((s) => s.selection);
  const showReference2D = useStudioStore((s) => s.showReference2D);
  const referenceOpacity = useStudioStore((s) => s.referenceOpacity);
  const setSelection = useStudioStore((s) => s.setSelection);
  const moveNode = useStudioStore((s) => s.moveNode);
  const addWall = useStudioStore((s) => s.addWall);
  const splitWall = useStudioStore((s) => s.splitWall);
  const addOpening = useStudioStore((s) => s.addOpening);
  const setWallLength = useStudioStore((s) => s.setWallLength);
  const calibrateScale = useStudioStore((s) => s.calibrateScale);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrawStart(null);
        setDrawCurrent(null);
        setGuides([]);
        setEditingDim(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (activeTool !== 'calibrate_scale') {
      setCalibPoints([]);
      setCalibInput('');
    }
    if (activeTool !== 'draw_wall') {
      setDrawStart(null);
      setDrawCurrent(null);
      setGuides([]);
    }
  }, [activeTool]);

  const fitToView = useCallback(() => {
    const nodes = Object.values(doc.nodes);
    if (nodes.length === 0) {
      setViewportScale(0.06);
      setPanOffset({ x: size.width / 2, y: size.height / 2 });
      return;
    }
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const spanX = Math.max(1000, maxX - minX);
    const spanY = Math.max(1000, maxY - minY);
    const pad = 0.78;
    const nextScale = Math.max(
      0.005,
      Math.min(1.0, Math.min((size.width * pad) / spanX, (size.height * pad) / spanY))
    );
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setViewportScale(nextScale);
    setPanOffset({
      x: size.width / 2 - cx * nextScale,
      y: size.height / 2 - cy * nextScale,
    });
  }, [doc.nodes, size.width, size.height]);

  const screenToWorld = useCallback(
    (sx: number, sy: number) => ({
      x: (sx - panOffset.x) / viewportScale,
      y: (sy - panOffset.y) / viewportScale,
    }),
    [panOffset, viewportScale]
  );

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const stage = stageRef.current;
    if (!stage) return;
    const pointer = stage.getPointerPosition();
    if (!pointer) return;

    const scaleBy = 1.1;
    const oldScale = viewportScale;
    const newScale = Math.max(
      0.005,
      Math.min(1.5, e.evt.deltaY < 0 ? oldScale * scaleBy : oldScale / scaleBy)
    );

    const worldPoint = {
      x: (pointer.x - panOffset.x) / oldScale,
      y: (pointer.y - panOffset.y) / oldScale,
    };

    setViewportScale(newScale);
    setPanOffset({
      x: pointer.x - worldPoint.x * newScale,
      y: pointer.y - worldPoint.y * newScale,
    });
  };

  const handleMouseDown = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (e.evt.button === 1 || e.evt.button === 2 || e.evt.shiftKey) {
      setIsPanning(true);
      lastPointer.current = { x: e.evt.clientX, y: e.evt.clientY };
      return;
    }

    const stage = stageRef.current;
    const pointer = stage?.getPointerPosition();
    if (!pointer) return;
    const world = screenToWorld(pointer.x, pointer.y);

    if (activeTool === 'calibrate_scale') {
      if (calibPoints.length < 2) {
        setCalibPoints((prev) => [...prev, world]);
      }
      return;
    }

    if (activeTool === 'draw_wall') {
      const snapped = computeSnap(world.x, world.y, doc, viewportScale);
      if (!drawStart) {
        setDrawStart({
          x: snapped.x,
          y: snapped.y,
          nodeId: snapped.snappedNodeId,
          wallId: snapped.snappedWallId,
        });
        setDrawCurrent({ x: snapped.x, y: snapped.y });
      } else {
        let startNodeId = drawStart.nodeId;
        let splitSourceWallId: string | undefined;
        if (!startNodeId && drawStart.wallId) {
          startNodeId = splitWall(drawStart.wallId, drawStart.x, drawStart.y);
          splitSourceWallId = drawStart.wallId;
        }
        let endNodeId = snapped.snappedNodeId;
        if (!endNodeId && snapped.snappedWallId) {
          let targetWallId: string | undefined = snapped.snappedWallId;
          if (targetWallId === splitSourceWallId) {
            // Original wall was split into _a and _b; find which half contains snapped point
            const latestDoc = useStudioStore.getState().document;
            const candidates = [`${targetWallId}_a`, `${targetWallId}_b`];
            targetWallId = candidates.find((cid) => {
              const w = latestDoc.walls[cid];
              if (!w) return false;
              const na = latestDoc.nodes[w.startNodeId];
              const nb = latestDoc.nodes[w.endNodeId];
              if (!na || !nb) return false;
              const proj = pointToSegmentProjection(snapped.x, snapped.y, na.x, na.y, nb.x, nb.y);
              return proj.distance < 15 / viewportScale;
            });
          }
          if (targetWallId) {
            endNodeId = splitWall(targetWallId, snapped.x, snapped.y);
          }
        }
        addWall(drawStart.x, drawStart.y, snapped.x, snapped.y, startNodeId, endNodeId);
        setDrawStart(null);
        setDrawCurrent(null);
        setGuides([]);
      }
      return;
    }

    if (e.target === stage) {
      setSelection(null);
      setEditingDim(null);
    }
  };

  const handleMouseMove = (e: Konva.KonvaEventObject<MouseEvent>) => {
    if (isPanning) {
      const dx = e.evt.clientX - lastPointer.current.x;
      const dy = e.evt.clientY - lastPointer.current.y;
      lastPointer.current = { x: e.evt.clientX, y: e.evt.clientY };
      setPanOffset((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
      return;
    }

    if (activeTool === 'draw_wall' && drawStart) {
      const pointer = stageRef.current?.getPointerPosition();
      if (!pointer) return;
      const world = screenToWorld(pointer.x, pointer.y);
      const snapped = computeSnap(world.x, world.y, doc, viewportScale);
      setDrawCurrent({ x: snapped.x, y: snapped.y });
      setGuides(snapped.guides);
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);
  };

  const handleWallClickForOpening = (wallId: string, worldX: number, worldY: number) => {
    const wall = doc.walls[wallId];
    if (!wall) return;
    const a = doc.nodes[wall.startNodeId];
    const b = doc.nodes[wall.endNodeId];
    if (!a || !b) return;
    const wallLen = Math.hypot(b.x - a.x, b.y - a.y);
    const proj = pointToSegmentProjection(worldX, worldY, a.x, a.y, b.x, b.y);
    const isDoor = activeTool === 'add_door';
    const widthMm = isDoor ? 914 : 1200;
    const offsetMm = Math.max(0, Math.min(wallLen - widthMm, proj.t * wallLen - widthMm / 2));

    addOpening(wallId, {
      type: isDoor ? 'door' : 'window',
      offsetMm,
      widthMm,
      heightMm: isDoor ? 2134 : 1200,
      sillHeightMm: isDoor ? 0 : 900,
      ...(isDoor ? { swingDirection: 'in-left' as const } : {}),
    });
    setActiveTool('select');
  };

  const handleEditWallDimension = (wallId: string, screenX: number, screenY: number) => {
    const wall = doc.walls[wallId];
    if (!wall) return;
    const len = getWallLengthMm(doc, wall);
    setEditingDim({
      wallId,
      x: screenX,
      y: screenY,
      value: formatLength(len, doc.displayUnit),
    });
  };

  const commitDimensionEdit = () => {
    if (!editingDim) return;
    const parsed = parseLengthInput(editingDim.value, doc.displayUnit);
    if (parsed && parsed > 10) {
      setWallLength(editingDim.wallId, parsed);
    }
    setEditingDim(null);
  };

  const commitScaleCalibration = () => {
    if (calibPoints.length !== 2) return;
    const mm = parseLengthInput(calibInput, doc.displayUnit);
    if (mm && mm > 10) {
      calibrateScale(calibPoints[0]!, calibPoints[1]!, mm);
      setCalibPoints([]);
      setCalibInput('');
    }
  };

  const invScale = 1 / viewportScale;

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden bg-[#0b0f17]"
      onContextMenu={(e) => e.preventDefault()}
    >
      <Stage
        ref={stageRef}
        width={size.width}
        height={size.height}
        x={panOffset.x}
        y={panOffset.y}
        scaleX={viewportScale}
        scaleY={viewportScale}
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
      >
        <ReferenceLayer
          reference={doc.reference}
          visible={showReference2D}
          opacity={referenceOpacity}
        />
        <WallLayer
          doc={doc}
          viewportScale={viewportScale}
          selection={selection}
          activeTool={activeTool}
          onSelect={setSelection}
          onMoveNode={moveNode}
          onWallClickForOpening={handleWallClickForOpening}
        />
        <DimensionLayer
          doc={doc}
          viewportScale={viewportScale}
          onEditWallDimension={handleEditWallDimension}
        />
        <ScaleCalibrator points={calibPoints} viewportScale={viewportScale} />

        {/* Snap guides & live wall draw preview */}
        <Layer listening={false}>
          {guides.map((g, idx) => (
            <Line
              key={idx}
              points={[g.x1, g.y1, g.x2, g.y2]}
              stroke="#38bdf8"
              strokeWidth={1 * invScale}
              dash={[6 * invScale, 4 * invScale]}
            />
          ))}
          {drawStart && drawCurrent && (
            <Line
              points={[drawStart.x, drawStart.y, drawCurrent.x, drawCurrent.y]}
              stroke="#38bdf8"
              strokeWidth={4 * invScale}
              dash={[10 * invScale, 6 * invScale]}
            />
          )}
        </Layer>
      </Stage>

      {/* Inline floating dimension editor */}
      {editingDim && (
        <div
          className="absolute z-20 flex items-center gap-1 rounded-md border border-sky-500/60 bg-slate-900/95 p-1 shadow-xl"
          style={{ left: Math.max(8, editingDim.x - 70), top: Math.max(8, editingDim.y - 20) }}
        >
          <input
            autoFocus
            value={editingDim.value}
            onChange={(e) => setEditingDim({ ...editingDim, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitDimensionEdit();
              if (e.key === 'Escape') setEditingDim(null);
            }}
            className="w-28 rounded bg-slate-800 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:ring-1 focus:ring-sky-500"
          />
          <button
            onClick={commitDimensionEdit}
            className="rounded bg-sky-600 px-2 py-1 text-xs font-medium text-white hover:bg-sky-500"
          >
            Set
          </button>
        </div>
      )}

      {/* Scale Calibrator prompt */}
      {activeTool === 'calibrate_scale' && (
        <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-amber-500/50 bg-slate-900/95 px-3 py-2 text-xs shadow-xl">
          {calibPoints.length < 2 ? (
            <span className="text-amber-300">
              Click {2 - calibPoints.length} reference point{calibPoints.length === 1 ? '' : 's'} on the 2D plan...
            </span>
          ) : (
            <>
              <span className="text-slate-300">Real-world distance:</span>
              <input
                autoFocus
                placeholder={`e.g. 5000 mm or 16' 5"`}
                value={calibInput}
                onChange={(e) => setCalibInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitScaleCalibration();
                }}
                className="w-36 rounded bg-slate-800 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:ring-1 focus:ring-amber-500"
              />
              <button
                onClick={commitScaleCalibration}
                className="rounded bg-amber-600 px-2.5 py-1 font-medium text-white hover:bg-amber-500"
              >
                Apply Scale
              </button>
            </>
          )}
        </div>
      )}

      {/* 2D HUD */}
      <div className="absolute left-3 top-3 flex items-center gap-2">
        <div className="pointer-events-none rounded bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-400 backdrop-blur">
          2D CAD • Scroll: Zoom • Right/Middle-Drag: Pan • Click badge to edit
        </div>
        <button
          onClick={fitToView}
          className="rounded border border-slate-700 bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-slate-300 backdrop-blur hover:bg-slate-800 hover:text-white"
          title="Fit floor plan to viewport"
        >
          Fit View
        </button>
      </div>
    </div>
  );
}
