'use client';

import { Armchair, Plus, X } from 'lucide-react';
import { formatLength } from '@openschem/schema';
import { FIXTURE_CATALOG, type FixturePreset } from '@/lib/fixtureCatalog';
import { useStudioStore } from '@/store/useStudioStore';

export function FixtureCatalogDrawer() {
  const open = useStudioStore((s) => s.fixtureCatalogOpen);
  const setOpen = useStudioStore((s) => s.setFixtureCatalogOpen);
  const displayUnit = useStudioStore((s) => s.document.displayUnit);
  const doc = useStudioStore((s) => s.document);
  const addFixture = useStudioStore((s) => s.addFixture);

  if (!open) return null;

  const placePreset = (preset: FixturePreset) => {
    // Place near the centroid of existing nodes (or origin if blank)
    const nodes = Object.values(doc.nodes);
    let cx = 0;
    let cy = 0;
    if (nodes.length > 0) {
      cx = nodes.reduce((s, n) => s + n.x, 0) / nodes.length;
      cy = nodes.reduce((s, n) => s + n.y, 0) / nodes.length;
    }
    // Slight stagger if multiple fixtures exist
    const offset = (Object.keys(doc.fixtures ?? {}).length % 5) * 200;

    addFixture({
      name: preset.name,
      category: preset.category,
      x: Math.round(cx + offset),
      y: Math.round(cy + offset),
      widthMm: preset.widthMm,
      depthMm: preset.depthMm,
      heightMm: preset.heightMm,
      elevationMm: preset.elevationMm ?? 0,
      rotationDeg: 0,
      color: preset.color,
    });
  };

  return (
    <aside
      aria-label="Fixture catalog"
      className="flex h-full w-60 shrink-0 flex-col border-r border-slate-800 bg-slate-950/95 text-xs text-slate-300"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5">
        <div className="flex items-center gap-1.5 font-semibold text-slate-100">
          <Armchair className="h-3.5 w-3.5 text-sky-400" />
          <span>Fixtures &amp; Furniture</span>
        </div>
        <button
          onClick={() => setOpen(false)}
          aria-label="Close fixture catalog"
          className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {FIXTURE_CATALOG.map((preset) => (
          <button
            key={preset.id}
            onClick={() => placePreset(preset)}
            className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-left transition hover:border-sky-500/60 hover:bg-slate-900"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/20"
                  style={{ backgroundColor: preset.color }}
                />
                <span className="truncate font-medium text-slate-100">{preset.name}</span>
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                {formatLength(preset.widthMm, displayUnit)} × {formatLength(preset.depthMm, displayUnit)}
              </div>
            </div>
            <Plus className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          </button>
        ))}
      </div>

      <div className="border-t border-slate-800 px-3 py-2 text-[10px] text-slate-500">
        Click any item to place • Drag in 2D • Resize or rotate in Inspector
      </div>
    </aside>
  );
}
