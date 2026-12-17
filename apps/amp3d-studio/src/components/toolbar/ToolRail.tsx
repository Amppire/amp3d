'use client';

import {
  Armchair,
  DoorOpen,
  MousePointer2,
  PenLine,
  Ruler,
  Scale,
  SquareSplitHorizontal,
} from 'lucide-react';
import { useStudioStore, type StudioTool } from '@/store/useStudioStore';

export interface StudioToolDef {
  id: StudioTool;
  label: string;
  shortLabel: string;
  shortcut: string;
  scope: '2d' | '3d' | 'both';
  icon: typeof MousePointer2;
}

export const STUDIO_TOOLS: StudioToolDef[] = [
  { id: 'select', label: 'Select', shortLabel: 'Select', shortcut: 'V', scope: 'both', icon: MousePointer2 },
  { id: 'draw_wall', label: 'Draw Wall', shortLabel: 'Wall', shortcut: 'W', scope: '2d', icon: PenLine },
  { id: 'add_door', label: 'Add Door', shortLabel: 'Door', shortcut: 'D', scope: '2d', icon: DoorOpen },
  { id: 'add_window', label: 'Add Window', shortLabel: 'Window', shortcut: 'N', scope: '2d', icon: SquareSplitHorizontal },
  { id: 'calibrate_scale', label: 'Calibrate Scale', shortLabel: 'Scale', shortcut: 'S', scope: '2d', icon: Scale },
  { id: 'laser_measure', label: 'Measure 3D', shortLabel: 'Measure', shortcut: 'M', scope: '3d', icon: Ruler },
];

export function selectStudioTool(tool: StudioToolDef) {
  const state = useStudioStore.getState();
  state.setActiveTool(tool.id);
  if (tool.scope === '2d' && state.viewLayout === '3d') {
    state.setViewLayout('2d');
  } else if (tool.scope === '3d' && state.viewLayout === '2d') {
    state.setViewLayout('3d');
  }
}

export function ToolRail() {
  const activeTool = useStudioStore((s) => s.activeTool);
  const fixtureCatalogOpen = useStudioStore((s) => s.fixtureCatalogOpen);
  const setFixtureCatalogOpen = useStudioStore((s) => s.setFixtureCatalogOpen);

  const primaryTools = STUDIO_TOOLS.filter((t) => t.scope === 'both');
  const draftingTools = STUDIO_TOOLS.filter((t) => t.scope === '2d');
  const measure3DTools = STUDIO_TOOLS.filter((t) => t.scope === '3d');

  const renderButton = (t: StudioToolDef) => {
    const Icon = t.icon;
    const active = activeTool === t.id;
    return (
      <button
        key={t.id}
        onClick={() => selectStudioTool(t)}
        aria-label={`${t.label} (${t.shortcut})`}
        aria-pressed={active}
        title={`${t.label} (${t.shortcut})`}
        className={`group relative flex w-12 flex-col items-center justify-center gap-0.5 rounded-lg py-2 transition ${
          active
            ? 'bg-sky-600/90 text-white shadow-sm'
            : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-100'
        }`}
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span className="text-[10px] font-medium leading-none">{t.shortLabel}</span>
      </button>
    );
  };

  return (
    <aside
      role="toolbar"
      aria-label="Studio tools"
      aria-orientation="vertical"
      className="flex h-full w-16 shrink-0 flex-col items-center gap-1.5 border-r border-slate-800 bg-slate-950/95 px-1.5 py-2.5"
    >
      {primaryTools.map(renderButton)}

      <div className="my-1 flex w-full items-center gap-1 px-1">
        <div className="h-px flex-1 bg-slate-800" />
        <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-600">
          2D
        </span>
        <div className="h-px flex-1 bg-slate-800" />
      </div>

      {draftingTools.map(renderButton)}

      <div className="my-1 flex w-full items-center gap-1 px-1">
        <div className="h-px flex-1 bg-slate-800" />
        <span className="text-[9px] font-semibold uppercase tracking-wider text-slate-600">
          3D
        </span>
        <div className="h-px flex-1 bg-slate-800" />
      </div>

      {measure3DTools.map(renderButton)}

      <div className="my-1 h-px w-full bg-slate-800" />

      <button
        onClick={() => setFixtureCatalogOpen(!fixtureCatalogOpen)}
        aria-label="Fixtures & Furniture Catalog"
        aria-pressed={fixtureCatalogOpen}
        title="Fixtures & Furniture Catalog"
        className={`flex w-12 flex-col items-center justify-center gap-0.5 rounded-lg py-2 transition ${
          fixtureCatalogOpen
            ? 'bg-sky-600/90 text-white shadow-sm'
            : 'text-slate-400 hover:bg-slate-800/80 hover:text-slate-100'
        }`}
      >
        <Armchair className="h-4 w-4 shrink-0" />
        <span className="text-[10px] font-medium leading-none">Items</span>
      </button>
    </aside>
  );
}
