'use client';

import { useState } from 'react';
import {
  Check,
  Copy,
  FilePlus2,
  FolderOpen,
  LayoutTemplate,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { formatArea } from '@openschem/schema';
import { useStudioStore } from '@/store/useStudioStore';
import { getTotalAreaSqMm } from '@/store/selectors';

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function ProjectsDrawer() {
  const open = useStudioStore((s) => s.projectsDrawerOpen);
  const setOpen = useStudioStore((s) => s.setProjectsDrawerOpen);
  const projects = useStudioStore((s) => s.projects);
  const activeDocId = useStudioStore((s) => s.document.id);
  const createNewProject = useStudioStore((s) => s.createNewProject);
  const openProject = useStudioStore((s) => s.openProject);
  const duplicateProject = useStudioStore((s) => s.duplicateProject);
  const renameProject = useStudioStore((s) => s.renameProject);
  const deleteProjectById = useStudioStore((s) => s.deleteProjectById);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  if (!open) return null;

  const commitRename = async (id: string) => {
    if (editName.trim()) {
      await renameProject(id, editName.trim());
    }
    setEditingId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
        onClick={() => setOpen(false)}
      />

      {/* Drawer panel */}
      <aside className="relative z-10 flex h-full w-80 max-w-[90vw] flex-col border-r border-slate-800 bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <FolderOpen className="h-4 w-4 text-sky-400" />
            <span>Saved Projects</span>
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
              {projects.length}
            </span>
          </div>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close projects drawer"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Create Actions */}
        <div className="grid grid-cols-2 gap-2 border-b border-slate-800 p-3">
          <button
            onClick={() => void createNewProject('blank')}
            className="flex items-center justify-center gap-1.5 rounded-md bg-sky-600 px-2.5 py-2 text-xs font-medium text-white hover:bg-sky-500"
          >
            <FilePlus2 className="h-3.5 w-3.5" />
            Blank Space
          </button>
          <button
            onClick={() => void createNewProject('starter')}
            className="flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            Starter Plan
          </button>
        </div>

        {/* Project List */}
        <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {projects.map((proj) => {
            const isActive = proj.id === activeDocId;
            const isEditing = editingId === proj.id;
            const wallCount = Object.keys(proj.document.walls).length;
            const roomCount = Object.keys(proj.document.rooms).length;
            const areaLabel = formatArea(
              getTotalAreaSqMm(proj.document),
              proj.document.displayUnit
            );

            return (
              <div
                key={proj.id}
                className={`group rounded-lg border p-2.5 transition ${
                  isActive
                    ? 'border-sky-500/60 bg-sky-500/10'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700 hover:bg-slate-900'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  {isEditing ? (
                    <div className="flex flex-1 items-center gap-1">
                      <input
                        autoFocus
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void commitRename(proj.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        className="w-full rounded border border-sky-500 bg-slate-950 px-2 py-0.5 text-xs text-slate-100 outline-none"
                      />
                      <button
                        onClick={() => void commitRename(proj.id)}
                        className="rounded bg-sky-600 p-1 text-white hover:bg-sky-500"
                        title="Save name"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => void openProject(proj.id)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-medium text-slate-100">
                          {proj.name}
                        </span>
                        {isActive && (
                          <span className="shrink-0 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400">
                        <span>{wallCount} walls</span>
                        <span>•</span>
                        <span>{roomCount} rooms</span>
                        <span>•</span>
                        <span>{areaLabel}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        Updated {formatRelativeTime(proj.updatedAt)}
                      </div>
                    </button>
                  )}

                  {!isEditing && (
                    <div className="flex shrink-0 items-center gap-0.5 opacity-80 group-hover:opacity-100">
                      <button
                        onClick={() => {
                          setEditingId(proj.id);
                          setEditName(proj.name);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                        title="Rename project"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => void duplicateProject(proj.id)}
                        className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                        title="Duplicate project"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      <button
                        onClick={() => void deleteProjectById(proj.id)}
                        className="rounded p-1 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                        title="Delete project"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-slate-800 px-4 py-2.5 text-[11px] text-slate-500">
          Stored locally in browser IndexedDB • Auto-saves on every edit
        </div>
      </aside>
    </div>
  );
}
