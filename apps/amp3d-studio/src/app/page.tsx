'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { Box, Check, FolderOpen, Footprints, Redo2, Undo2, Upload } from 'lucide-react';
import type { LengthUnit } from '@openschem/schema';
import { useStudioStore } from '@/store/useStudioStore';
import { InspectorPanel } from '@/components/toolbar/InspectorPanel';
import { ExportMenu } from '@/components/toolbar/ExportMenu';
import { ImportModal } from '@/components/toolbar/ImportModal';
import { ProjectsDrawer } from '@/components/toolbar/ProjectsDrawer';
import { FixtureCatalogDrawer } from '@/components/toolbar/FixtureCatalogDrawer';
import { STUDIO_TOOLS, ToolRail, selectStudioTool } from '@/components/toolbar/ToolRail';

const DraftingStage = dynamic(
  () => import('@/components/canvas2d/DraftingStage').then((m) => m.DraftingStage),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#0b0f17] text-xs text-slate-500">
        Loading 2D CAD Stage…
      </div>
    ),
  }
);

const SceneCanvas = dynamic(
  () => import('@/components/viewport3d/SceneCanvas').then((m) => m.SceneCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-[#090d14] text-xs text-slate-500">
        Loading 3D Viewport…
      </div>
    ),
  }
);

export default function Amp3DStudioPage() {
  const buildingRef = useRef<THREE.Group | null>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [splitRatio, setSplitRatio] = useState(0.6); // 60% 2D / 40% 3D when in split view
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  const cameraMode = useStudioStore((s) => s.cameraMode);
  const viewLayout = useStudioStore((s) => s.viewLayout);
  const displayUnit = useStudioStore((s) => s.document.displayUnit);
  const projectName = useStudioStore((s) => s.document.name);
  const saveStatus = useStudioStore((s) => s.saveStatus);
  const isHydrated = useStudioStore((s) => s.isHydrated);
  const doc = useStudioStore((s) => s.document);
  const setCameraMode = useStudioStore((s) => s.setCameraMode);
  const setViewLayout = useStudioStore((s) => s.setViewLayout);
  const setDisplayUnit = useStudioStore((s) => s.setDisplayUnit);
  const setShowReference2D = useStudioStore((s) => s.setShowReference2D);
  const setReferenceOpacity = useStudioStore((s) => s.setReferenceOpacity);
  const setShowGhostPointCloud = useStudioStore((s) => s.setShowGhostPointCloud);
  const setImportModalOpen = useStudioStore((s) => s.setImportModalOpen);
  const setProjectsDrawerOpen = useStudioStore((s) => s.setProjectsDrawerOpen);
  const hydrateFromStorage = useStudioStore((s) => s.hydrateFromStorage);
  const persistCurrentDocument = useStudioStore((s) => s.persistCurrentDocument);

  // Hydrate saved projects & last active document from IndexedDB on mount
  useEffect(() => {
    void hydrateFromStorage();
  }, [hydrateFromStorage]);

  // Debounced auto-save whenever the active OpenSchemDocument changes
  useEffect(() => {
    if (!isHydrated) return;
    const timer = window.setTimeout(() => {
      void persistCurrentDocument();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [doc, isHydrated, persistCurrentDocument]);

  const canUndo = useSyncExternalStore(
    (cb) => useStudioStore.temporal.subscribe(cb),
    () => useStudioStore.temporal.getState().pastStates.length > 0,
    () => false
  );
  const canRedo = useSyncExternalStore(
    (cb) => useStudioStore.temporal.subscribe(cb),
    () => useStudioStore.temporal.getState().futureStates.length > 0,
    () => false
  );

  // Resizable split-screen drag handler
  useEffect(() => {
    if (!isDraggingSplit) return;
    const onMouseMove = (e: MouseEvent) => {
      const el = workspaceRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = (e.clientX - rect.left) / rect.width;
      setSplitRatio(Math.max(0.25, Math.min(0.75, ratio)));
    };
    const onMouseUp = () => setIsDraggingSplit(false);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isDraggingSplit]);

  // Global keyboard shortcuts (Undo/Redo, Delete, Tool hotkeys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!useStudioStore.getState().isHydrated) return;

      if (e.key === 'Escape') {
        useStudioStore.getState().setActiveTool('select');
        useStudioStore.getState().setSelection(null);
        return;
      }

      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        const temporal = useStudioStore.temporal.getState();
        if (e.shiftKey) temporal.redo();
        else temporal.undo();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        const state = useStudioStore.getState();
        if (state.selection?.kind === 'wall') {
          e.preventDefault();
          state.deleteWall(state.selection.id);
        } else if (state.selection?.kind === 'opening' && state.selection.parentWallId) {
          e.preventDefault();
          state.deleteOpening(state.selection.parentWallId, state.selection.id);
        } else if (state.selection?.kind === 'fixture') {
          e.preventDefault();
          state.deleteFixture(state.selection.id);
        }
        return;
      }

      if (!e.metaKey && !e.ctrlKey && !e.altKey) {
        const key = e.key.toUpperCase();
        const matched = STUDIO_TOOLS.find((t) => t.shortcut === key);
        if (matched) {
          const state = useStudioStore.getState();
          // Don't hijack WASD while in first-person walkthrough
          if (state.cameraMode === 'first_person' && (key === 'W' || key === 'S' || key === 'D')) {
            return;
          }
          e.preventDefault();
          selectStudioTool(matched);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      className={`flex h-screen w-screen flex-col bg-[#0b0f17] text-slate-100 ${
        isDraggingSplit ? 'cursor-col-resize select-none' : ''
      }`}
    >
      {/* Top Studio Header */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-3">
        {/* Left: Brand + Projects + History */}
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex shrink-0 items-center whitespace-nowrap font-semibold tracking-tight">
            <span className="text-sm text-slate-100">Amp3D Studio</span>
          </div>

          <button
            onClick={() => setProjectsDrawerOpen(true)}
            disabled={!isHydrated}
            className="flex max-w-[180px] items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-xs text-slate-300 hover:border-slate-700 hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            title="Open saved projects"
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate">{projectName}</span>
            {saveStatus === 'saved' && (
              <Check className="h-3 w-3 shrink-0 text-emerald-400" aria-label="Saved locally" />
            )}
          </button>

          <div className="h-5 w-px shrink-0 bg-slate-800" />

          {/* Undo / Redo */}
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              onClick={() => useStudioStore.temporal.getState().undo()}
              disabled={!canUndo}
              aria-label="Undo"
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-400"
              title="Undo (Ctrl/Cmd+Z)"
            >
              <Undo2 className="h-4 w-4" />
            </button>
            <button
              onClick={() => useStudioStore.temporal.getState().redo()}
              disabled={!canRedo}
              aria-label="Redo"
              className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-slate-400"
              title="Redo (Ctrl/Cmd+Shift+Z)"
            >
              <Redo2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Center: Primary View Switcher */}
        <div
          className="flex shrink-0 rounded-md border border-slate-700 bg-slate-900 p-0.5 text-xs"
          role="group"
          aria-label="Workspace layout"
        >
          {(['2d', '3d', 'split'] as const).map((layout) => (
            <button
              key={layout}
              onClick={() => setViewLayout(layout)}
              aria-pressed={viewLayout === layout}
              title={`Switch to ${layout.toUpperCase()} view`}
              className={`whitespace-nowrap rounded px-3 py-1 font-medium uppercase transition ${
                viewLayout === layout
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {layout}
            </button>
          ))}
        </div>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Unit Switcher */}
          <select
            value={displayUnit}
            aria-label="Display unit"
            title="Display unit"
            onChange={(e) => setDisplayUnit(e.target.value as LengthUnit)}
            className="whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 outline-none focus:border-sky-500"
          >
            <option value="ft">ft / in</option>
            <option value="in">in</option>
            <option value="m">m</option>
            <option value="cm">cm</option>
            <option value="mm">mm</option>
          </select>

          {/* 3D Camera Mode (relevant when 3D viewport is visible) */}
          {viewLayout !== '2d' && (
            <div
              className="flex shrink-0 rounded-md border border-slate-700 bg-slate-900 p-0.5 text-xs"
              role="group"
              aria-label="3D camera mode"
            >
              <button
                onClick={() => setCameraMode('dollhouse')}
                aria-pressed={cameraMode === 'dollhouse'}
                title="3D Dollhouse Orbit View"
                className={`flex items-center gap-1 whitespace-nowrap rounded px-2 py-1 ${
                  cameraMode === 'dollhouse'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Box className="h-3 w-3 shrink-0" />
                Dollhouse
              </button>
              <button
                onClick={() => setCameraMode('first_person')}
                aria-pressed={cameraMode === 'first_person'}
                title="3D First-Person Walkthrough (WASD)"
                className={`flex items-center gap-1 whitespace-nowrap rounded px-2 py-1 ${
                  cameraMode === 'first_person'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Footprints className="h-3 w-3 shrink-0" />
                Walk
              </button>
            </div>
          )}

          <button
            onClick={() => setImportModalOpen(true)}
            disabled={!isHydrated}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-md bg-sky-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5 shrink-0" />
            Import
          </button>

          <ExportMenu buildingRef={buildingRef} />
        </div>
      </header>

      {/* Main Studio Body: Dedicated Left Tool Rail + Catalog + Viewport(s) + Right Inspector */}
      <main
        className={`flex min-h-0 flex-1 ${
          !isHydrated ? 'pointer-events-none opacity-60' : ''
        }`}
      >
        <ToolRail />
        <FixtureCatalogDrawer />

        <div ref={workspaceRef} className="flex min-h-0 min-w-0 flex-1">
          {(viewLayout === 'split' || viewLayout === '2d') && (
            <div
              className="min-h-0 min-w-0"
              style={
                viewLayout === 'split'
                  ? { width: `${splitRatio * 100}%`, flexShrink: 0 }
                  : { flex: 1 }
              }
            >
              <DraftingStage />
            </div>
          )}

          {viewLayout === 'split' && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize 2D and 3D panes"
              title="Drag to resize • Double-click to reset"
              onMouseDown={() => setIsDraggingSplit(true)}
              onDoubleClick={() => setSplitRatio(0.5)}
              className={`group relative w-1.5 shrink-0 cursor-col-resize bg-slate-800 transition-colors hover:bg-sky-500/80 ${
                isDraggingSplit ? 'bg-sky-500' : ''
              }`}
            >
              <div className="pointer-events-none absolute left-1/2 top-1/2 h-8 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-slate-500 group-hover:bg-white" />
            </div>
          )}

          {(viewLayout === 'split' || viewLayout === '3d') && (
            <div className="min-h-0 min-w-0 flex-1">
              <SceneCanvas buildingRef={buildingRef} />
            </div>
          )}
        </div>

        <InspectorPanel />
      </main>

      <ImportModal />
      <ProjectsDrawer />
    </div>
  );
}
