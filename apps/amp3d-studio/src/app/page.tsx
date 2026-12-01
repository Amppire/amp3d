'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  Box,
  DoorOpen,
  Footprints,
  MousePointer2,
  PenLine,
  Redo2,
  Ruler,
  Scale,
  SquareSplitHorizontal,
  Undo2,
  Upload,
} from 'lucide-react';
import type { LengthUnit } from '@openschem/schema';
import { useStudioStore, type StudioTool } from '@/store/useStudioStore';
import { InspectorPanel } from '@/components/toolbar/InspectorPanel';
import { ExportMenu } from '@/components/toolbar/ExportMenu';
import { ImportModal } from '@/components/toolbar/ImportModal';

const DraftingStage = dynamic(
  () => import('@/components/canvas2d/DraftingStage').then((m) => m.DraftingStage),
  { ssr: false }
);

const SceneCanvas = dynamic(
  () => import('@/components/viewport3d/SceneCanvas').then((m) => m.SceneCanvas),
  { ssr: false }
);

export default function Amp3DStudioPage() {
  const buildingRef = useRef<THREE.Group | null>(null);

  const activeTool = useStudioStore((s) => s.activeTool);
  const cameraMode = useStudioStore((s) => s.cameraMode);
  const viewLayout = useStudioStore((s) => s.viewLayout);
  const displayUnit = useStudioStore((s) => s.document.displayUnit);
  const setActiveTool = useStudioStore((s) => s.setActiveTool);
  const setCameraMode = useStudioStore((s) => s.setCameraMode);
  const setViewLayout = useStudioStore((s) => s.setViewLayout);
  const setDisplayUnit = useStudioStore((s) => s.setDisplayUnit);
  const setImportModalOpen = useStudioStore((s) => s.setImportModalOpen);

  // Undo / Redo keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const temporal = useStudioStore.temporal.getState();
        if (e.shiftKey) temporal.redo();
        else temporal.undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const tools: Array<{ id: StudioTool; label: string; icon: typeof MousePointer2 }> = [
    { id: 'select', label: 'Select', icon: MousePointer2 },
    { id: 'draw_wall', label: 'Wall', icon: PenLine },
    { id: 'add_door', label: 'Door', icon: DoorOpen },
    { id: 'add_window', label: 'Window', icon: SquareSplitHorizontal },
    { id: 'calibrate_scale', label: 'Scale', icon: Scale },
    { id: 'laser_measure', label: 'Measure 3D', icon: Ruler },
  ];

  return (
    <div className="flex h-screen w-screen flex-col bg-[#0b0f17] text-slate-100">
      {/* Top Studio Toolbar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-950 px-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="rounded bg-sky-500/20 px-1.5 py-0.5 font-mono text-xs text-sky-400">
              OpenSchem
            </span>
            <span className="text-sm">Amp3D Studio</span>
          </div>

          <div className="h-5 w-px bg-slate-800" />

          {/* Undo / Redo */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => useStudioStore.temporal.getState().undo()}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              onClick={() => useStudioStore.temporal.getState().redo()}
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>

          <div className="h-5 w-px bg-slate-800" />

          {/* Drafting Tools */}
          <div className="flex items-center gap-1">
            {tools.map((t) => {
              const Icon = t.icon;
              const active = activeTool === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTool(t.id)}
                  className={`flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                    active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {/* Unit Switcher */}
          <select
            value={displayUnit}
            onChange={(e) => setDisplayUnit(e.target.value as LengthUnit)}
            className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 outline-none"
          >
            <option value="ft">ft / in</option>
            <option value="in">in</option>
            <option value="m">m</option>
            <option value="cm">cm</option>
            <option value="mm">mm</option>
          </select>

          {/* 3D Camera Mode */}
          <div className="flex rounded-md border border-slate-700 bg-slate-900 p-0.5 text-xs">
            <button
              onClick={() => setCameraMode('dollhouse')}
              className={`flex items-center gap-1 rounded px-2 py-1 ${
                cameraMode === 'dollhouse' ? 'bg-slate-700 text-white' : 'text-slate-400'
              }`}
            >
              <Box className="h-3 w-3" />
              Dollhouse
            </button>
            <button
              onClick={() => setCameraMode('first_person')}
              className={`flex items-center gap-1 rounded px-2 py-1 ${
                cameraMode === 'first_person' ? 'bg-slate-700 text-white' : 'text-slate-400'
              }`}
            >
              <Footprints className="h-3 w-3" />
              Walk
            </button>
          </div>

          {/* Layout Toggle */}
          <div className="flex rounded-md border border-slate-700 bg-slate-900 p-0.5 text-xs">
            {(['split', '2d', '3d'] as const).map((layout) => (
              <button
                key={layout}
                onClick={() => setViewLayout(layout)}
                className={`rounded px-2 py-1 uppercase ${
                  viewLayout === layout ? 'bg-slate-700 text-white' : 'text-slate-400'
                }`}
              >
                {layout}
              </button>
            ))}
          </div>

          <button
            onClick={() => setImportModalOpen(true)}
            className="flex items-center gap-1.5 rounded-md bg-sky-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            <Upload className="h-3.5 w-3.5" />
            Import
          </button>

          <ExportMenu buildingRef={buildingRef} />
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex min-h-0 flex-1">
        {(viewLayout === 'split' || viewLayout === '2d') && (
          <div
            className={`min-h-0 min-w-0 ${
              viewLayout === 'split' ? 'w-1/2 border-r border-slate-800' : 'w-full'
            }`}
          >
            <DraftingStage />
          </div>
        )}

        {(viewLayout === 'split' || viewLayout === '3d') && (
          <div className={`min-h-0 min-w-0 ${viewLayout === 'split' ? 'w-1/2' : 'w-full'}`}>
            <SceneCanvas buildingRef={buildingRef} />
          </div>
        )}

        <InspectorPanel />
      </main>

      <ImportModal />
    </div>
  );
}
