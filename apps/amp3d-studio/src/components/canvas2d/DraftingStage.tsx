'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Group, Layer, Line, Rect, Stage, Text } from 'react-konva';
import type Konva from 'konva';
import { Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { formatLength, parseLengthInput } from '@openschem/schema';
import { pointToSegmentProjection } from '@openschem/core';
import { useStudioStore } from '@/store/useStudioStore';
import { getWallLengthMm } from '@/store/selectors';
import { ReferenceLayer } from './ReferenceLayer';
import { WallLayer } from './WallLayer';
import { FixtureLayer } from './FixtureLayer';
import { DimensionLayer } from './DimensionLayer';
import { ScaleCalibrator } from './ScaleCalibrator';
import { computeSnap, type SnapGuide } from './snapEngine';

export function DraftingStage() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);

  const [size, setSize] = useState({ width: 640, height: 480 });
  const [hasMeasured, setHasMeasured] = useState(false);
  const [viewportScale, setViewportScale] = useState(0.06); // ~60px per 1000mm
  const [panOffset, setPanOffset] = useState({ x: 320, y: 240 });
  const [isPanning, setIsPanning] = useState(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const lastFittedDocId = useRef<string | null>(null);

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
  const [calibInvalid, setCalibInvalid] = useState(false);

  // Inline dimension editing state
  const [editingDim, setEditingDim] = useState<{
    wallId: string;
    x: number;
    y: number;
    value: string;
    invalid?: boolean;
  } | null>(null);

  const doc = useStudioStore((s) => s.document);
  const activeTool = useStudioStore((s) => s.activeTool);
  const selection = useStudioStore((s) => s.selection);
  const showReference2D = useStudioStore((s) => s.showReference2D);
  const referenceOpacity = useStudioStore((s) => s.referenceOpacity);
  const setSelection = useStudioStore((s) => s.setSelection);
  const moveNode = useStudioStore((s) => s.moveNode);
  const moveFixture = useStudioStore((s) => s.moveFixture);
  const addWall = useStudioStore((s) => s.addWall);
  const splitWall = useStudioStore((s) => s.splitWall);
  const addOpening = useStudioStore((s) => s.addOpening);
  const setWallLength = useStudioStore((s) => s.setWallLength);
  const calibrateScale = useStudioStore((s) => s.calibrateScale);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);

  const fitView = useCallback(
    (targetSize?: { width: number; height: number }) => {
      const w = targetSize?.width ?? size.width;
      const h = targetSize?.height ?? size.height;
      const nodes = Object.values(doc.nodes);
      if (nodes.length === 0 || w <= 0 || h <= 0) {
        setViewportScale(0.06);
        setPanOffset({ x: w / 2, y: h / 2 });
        return;
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of nodes) {
        if (n.x < minX) minX = n.x;
        if (n.x > maxX) maxX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.y > maxY) maxY = n.y;
      }

      const spanX = Math.max(1000, maxX - minX);
      const spanY = Math.max(1000, maxY - minY);
      const padX = Math.min(90, w * 0.14);
      const padY = Math.min(90, h * 0.16);
      const availW = Math.max(120, w - padX * 2);
      const availH = Math.max(120, h - padY * 2);

      const nextScale = Math.max(0.005, Math.min(0.4, Math.min(availW / spanX, availH / spanY)));
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;

      setViewportScale(nextScale);
      setPanOffset({
        x: w / 2 - cx * nextScale,
        y: h / 2 - cy * nextScale,
      });
    },
    [doc.nodes, size.height, size.width]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
        setHasMeasured(true);
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Auto-fit once measured and whenever a new document is loaded
  useEffect(() => {
    if (!hasMeasured) return;
    if (lastFittedDocId.current !== doc.id) {
      lastFittedDocId.current = doc.id;
      fitView(size);
    }
  }, [hasMeasured, doc.id, fitView, size]);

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
      setCalibInvalid(false);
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

  const zoomAtCenter = (factor: number) => {
    const cx = size.width / 2;
    const cy = size.height / 2;
    const oldScale = viewportScale;
    const newScale = Math.max(0.005, Math.min(1.5, oldScale * factor));
    const worldPoint = {
      x: (cx - panOffset.x) / oldScale,
      y: (cy - panOffset.y) / oldScale,
    };
    setViewportScale(newScale);
    setPanOffset({
      x: cx - worldPoint.x * newScale,
      y: cy - worldPoint.y * newScale,
    });
  };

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
      invalid: false,
    });
  };

  const commitDimensionEdit = () => {
    if (!editingDim) return;
    const parsed = parseLengthInput(editingDim.value, doc.displayUnit);
    if (parsed && parsed > 10) {
      setWallLength(editingDim.wallId, parsed);
      setEditingDim(null);
    } else {
      setEditingDim({ ...editingDim, invalid: true });
    }
  };

  const commitScaleCalibration = () => {
    if (calibPoints.length !== 2) return;
    const mm = parseLengthInput(calibInput, doc.displayUnit);
    if (mm && mm > 10) {
      calibrateScale(calibPoints[0]!, calibPoints[1]!, mm);
      setCalibPoints([]);
      setCalibInput('');
      setCalibInvalid(false);
    } else {
      setCalibInvalid(true);
    }
  };

  // Compute adaptive background architectural grid lines in world coordinates
  const gridLines = useMemo(() => {
    const isImperial = doc.displayUnit === 'ft' || doc.displayUnit === 'in';
    const baseStep = isImperial ? 304.8 : 500; // 1 ft or 500 mm
    let step = baseStep;
    while (step * viewportScale < 24) step *= 2;
    const majorEvery = isImperial ? 4 : 2;

    const minX = -panOffset.x / viewportScale;
    const maxX = (size.width - panOffset.x) / viewportScale;
    const minY = -panOffset.y / viewportScale;
    const maxY = (size.height - panOffset.y) / viewportScale;

    const startX = Math.floor(minX / step) * step;
    const startY = Math.floor(minY / step) * step;

    const lines: Array<{ points: number[]; major: boolean }> = [];
    let count = 0;
    for (let x = startX; x <= maxX && count < 180; x += step, count++) {
      const idx = Math.round(x / step);
      lines.push({ points: [x, minY, x, maxY], major: idx % majorEvery === 0 });
    }
    count = 0;
    for (let y = startY; y <= maxY && count < 180; y += step, count++) {
      const idx = Math.round(y / step);
      lines.push({ points: [minX, y, maxX, y], major: idx % majorEvery === 0 });
    }
    return lines;
  }, [doc.displayUnit, panOffset.x, panOffset.y, size.height, size.width, viewportScale]);

  const invScale = 1 / viewportScale;

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : activeTool === 'draw_wall' ||
        activeTool === 'calibrate_scale' ||
        activeTool === 'add_door' ||
        activeTool === 'add_window'
      ? 'cursor-crosshair'
      : 'cursor-default';

  const drawPreviewMetrics =
    drawStart && drawCurrent
      ? {
          lenMm: Math.hypot(drawCurrent.x - drawStart.x, drawCurrent.y - drawStart.y),
          angleDeg:
            (((Math.atan2(drawCurrent.y - drawStart.y, drawCurrent.x - drawStart.x) * 180) /
              Math.PI) %
              360 +
              360) %
            360,
          mx: (drawStart.x + drawCurrent.x) / 2,
          my: (drawStart.y + drawCurrent.y) / 2,
        }
      : null;

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full select-none overflow-hidden bg-[#0b0f17] ${cursorClass}`}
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
        onMouseLeave={handleMouseUp}
      >
        {/* Background architectural snap grid */}
        <Layer listening={false}>
          {gridLines.map((line, i) => (
            <Line
              key={i}
              points={line.points}
              stroke={line.major ? 'rgba(51, 65, 85, 0.42)' : 'rgba(30, 41, 59, 0.35)'}
              strokeWidth={(line.major ? 1 : 0.75) * invScale}
            />
          ))}
        </Layer>

        <ReferenceLayer reference={doc.reference} visible={showReference2D} />
        <WallLayer
          doc={doc}
          viewportScale={viewportScale}
          selection={selection}
          activeTool={activeTool}
          onSelect={setSelection}
          onMoveNode={moveNode}
          onWallClickForOpening={handleWallClickForOpening}
        />
        <FixtureLayer
          doc={doc}
          viewportScale={viewportScale}
          selection={selection}
          activeTool={activeTool}
          onSelect={setSelection}
          onMoveFixture={moveFixture}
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
            <>
              <Line
                points={[drawStart.x, drawStart.y, drawCurrent.x, drawCurrent.y]}
                stroke="#38bdf8"
                strokeWidth={4 * invScale}
                dash={[10 * invScale, 6 * invScale]}
              />
              {drawPreviewMetrics && drawPreviewMetrics.lenMm >= 50 && (
                <Group x={drawPreviewMetrics.mx} y={drawPreviewMetrics.my - 22 * invScale}>
                  <Rect
                    x={-60 * invScale}
                    y={-11 * invScale}
                    width={120 * invScale}
                    height={22 * invScale}
                    cornerRadius={4 * invScale}
                    fill="rgba(2, 132, 199, 0.92)"
                  />
                  <Text
                    x={-60 * invScale}
                    y={-6 * invScale}
                    width={120 * invScale}
                    align="center"
                    text={`${formatLength(drawPreviewMetrics.lenMm, doc.displayUnit)} • ${drawPreviewMetrics.angleDeg.toFixed(0)}°`}
                    fontSize={10 * invScale}
                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                    fill="#ffffff"
                  />
                </Group>
              )}
            </>
          )}
        </Layer>
      </Stage>

      {/* Inline floating dimension editor (clamped to container bounds) */}
      {editingDim && (
        <div
          className={`absolute z-20 flex items-center gap-1 rounded-md border bg-slate-900/95 p-1 shadow-xl ${
            editingDim.invalid ? 'border-red-500' : 'border-sky-500/60'
          }`}
          style={{
            left: Math.min(Math.max(8, editingDim.x - 70), Math.max(8, size.width - 175)),
            top: Math.min(Math.max(8, editingDim.y - 20), Math.max(8, size.height - 44)),
          }}
        >
          <input
            autoFocus
            value={editingDim.value}
            onChange={(e) => setEditingDim({ ...editingDim, value: e.target.value, invalid: false })}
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
                onChange={(e) => {
                  setCalibInput(e.target.value);
                  if (calibInvalid) setCalibInvalid(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitScaleCalibration();
                }}
                className={`w-36 rounded border bg-slate-800 px-2 py-1 font-mono text-xs text-slate-100 outline-none focus:ring-1 ${
                  calibInvalid
                    ? 'border-red-500 focus:ring-red-500'
                    : 'border-slate-700 focus:ring-amber-500'
                }`}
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

      {/* 2D Zoom & Fit Controls */}
      <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900/90 p-1 text-slate-300 shadow backdrop-blur">
        <button
          onClick={() => zoomAtCenter(1 / 1.2)}
          aria-label="Zoom out 2D plan"
          title="Zoom out"
          className="rounded p-1 hover:bg-slate-800 hover:text-white"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-10 text-center font-mono text-[10px] text-slate-400">
          {Math.round((viewportScale / 0.06) * 100)}%
        </span>
        <button
          onClick={() => zoomAtCenter(1.2)}
          aria-label="Zoom in 2D plan"
          title="Zoom in"
          className="rounded p-1 hover:bg-slate-800 hover:text-white"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <div className="mx-0.5 h-3.5 w-px bg-slate-800" />
        <button
          onClick={() => fitView()}
          aria-label="Fit 2D plan to view"
          title="Fit to view"
          className="flex items-center gap-1 rounded px-1.5 py-1 text-[11px] hover:bg-slate-800 hover:text-white"
        >
          <Maximize2 className="h-3 w-3" />
          <span>Fit</span>
        </button>
      </div>
    </div>
  );
}
