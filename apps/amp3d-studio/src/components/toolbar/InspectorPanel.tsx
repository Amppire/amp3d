'use client';

import { useState, useEffect } from 'react';
import { Eye, EyeOff, Lock, PanelRightClose, PanelRightOpen, RotateCw, Trash2, Unlock } from 'lucide-react';
import type { LengthUnit, OpenSchemOpening } from '@openschem/schema';
import { formatArea, formatLength, parseLengthInput } from '@openschem/schema';
import { useStudioStore } from '@/store/useStudioStore';
import {
  getRoomAreaSqMm,
  getTotalAreaSqMm,
  getWallAngleDeg,
  getWallLengthMm,
} from '@/store/selectors';

interface LengthFieldProps {
  label: string;
  valueMm: number;
  unit: LengthUnit;
  minMm?: number;
  maxMm?: number;
  onCommit: (mm: number) => void;
}

function LengthField({ label, valueMm, unit, minMm = 0, maxMm, onCommit }: LengthFieldProps) {
  const formatted = formatLength(valueMm, unit);
  const [draft, setDraft] = useState(formatted);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    setDraft(formatLength(valueMm, unit));
    setInvalid(false);
  }, [valueMm, unit]);

  const commit = () => {
    const parsed = parseLengthInput(draft, unit);
    if (parsed === null || parsed < minMm || (maxMm !== undefined && parsed > maxMm)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    if (Math.abs(parsed - valueMm) > 0.5) {
      onCommit(parsed);
    } else {
      setDraft(formatLength(valueMm, unit));
    }
  };

  return (
    <div>
      <label className="mb-1 block text-[11px] text-slate-400">{label}</label>
      <input
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          if (invalid) setInvalid(false);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit();
            (e.target as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            setDraft(formatLength(valueMm, unit));
            setInvalid(false);
            (e.target as HTMLInputElement).blur();
          }
        }}
        onBlur={() => {
          const parsed = parseLengthInput(draft, unit);
          if (parsed === null || parsed < minMm || (maxMm !== undefined && parsed > maxMm)) {
            setDraft(formatLength(valueMm, unit));
            setInvalid(false);
          } else {
            commit();
          }
        }}
        aria-invalid={invalid}
        className={`w-full rounded border bg-slate-900 px-2 py-1 font-mono text-slate-100 outline-none focus:ring-1 ${
          invalid
            ? 'border-red-500 focus:ring-red-500'
            : 'border-slate-700 focus:border-sky-500 focus:ring-sky-500'
        }`}
      />
      {invalid && (
        <span className="mt-0.5 block text-[10px] text-red-400">
          Enter a valid length (e.g. {formatted})
        </span>
      )}
    </div>
  );
}

const OPENING_TYPES: Array<{ value: OpenSchemOpening['type']; label: string }> = [
  { value: 'door', label: 'Door' },
  { value: 'double_door', label: 'Double Door' },
  { value: 'sliding_door', label: 'Sliding Door' },
  { value: 'window', label: 'Window' },
  { value: 'archway', label: 'Archway' },
];

const SWING_OPTIONS: Array<{
  value: NonNullable<OpenSchemOpening['swingDirection']>;
  label: string;
}> = [
  { value: 'in-left', label: 'Inward Left' },
  { value: 'in-right', label: 'Inward Right' },
  { value: 'out-left', label: 'Outward Left' },
  { value: 'out-right', label: 'Outward Right' },
];

export function InspectorPanel() {
  const [collapsed, setCollapsed] = useState(false);

  const doc = useStudioStore((s) => s.document);
  const selection = useStudioStore((s) => s.selection);
  const showReference2D = useStudioStore((s) => s.showReference2D);
  const showGhostPointCloud = useStudioStore((s) => s.showGhostPointCloud);
  const ghostPointCloud = useStudioStore((s) => s.ghostPointCloud);
  const setWallLength = useStudioStore((s) => s.setWallLength);
  const updateWall = useStudioStore((s) => s.updateWall);
  const deleteWall = useStudioStore((s) => s.deleteWall);
  const toggleNodeLock = useStudioStore((s) => s.toggleNodeLock);
  const updateOpening = useStudioStore((s) => s.updateOpening);
  const deleteOpening = useStudioStore((s) => s.deleteOpening);
  const renameRoom = useStudioStore((s) => s.renameRoom);
  const updateFixture = useStudioStore((s) => s.updateFixture);
  const deleteFixture = useStudioStore((s) => s.deleteFixture);
  const setShowReference2D = useStudioStore((s) => s.setShowReference2D);
  const setShowGhostPointCloud = useStudioStore((s) => s.setShowGhostPointCloud);

  const selectedWall =
    selection?.kind === 'wall' ? doc.walls[selection.id] : undefined;
  const selectedNode =
    selection?.kind === 'node' ? doc.nodes[selection.id] : undefined;
  const selectedRoom =
    selection?.kind === 'room' ? doc.rooms[selection.id] : undefined;
  const selectedFixture =
    selection?.kind === 'fixture' ? doc.fixtures?.[selection.id] : undefined;
  const selectedOpeningWall =
    selection?.kind === 'opening' && selection.parentWallId
      ? doc.walls[selection.parentWallId]
      : undefined;
  const selectedOpening = selectedOpeningWall?.openings.find(
    (o) => o.id === selection?.id
  );

  const totalArea = getTotalAreaSqMm(doc);
  const hasRefImage = doc.reference?.type === 'image' && Boolean(doc.reference.dataUrl);
  const hasPointCloud = Boolean(ghostPointCloud && ghostPointCloud.length >= 6);

  if (collapsed) {
    return (
      <aside className="flex h-full w-10 shrink-0 flex-col items-center border-l border-slate-800 bg-slate-950/90 py-2">
        <button
          onClick={() => setCollapsed(false)}
          aria-label="Expand inspector"
          title="Expand Inspector"
          className="rounded p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
        >
          <PanelRightOpen className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-l border-slate-800 bg-slate-950/90 p-3 text-xs text-slate-300">
      <div className="mb-3 border-b border-slate-800 pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="truncate font-semibold text-slate-100" title={doc.name}>
            {doc.name}
          </div>
          <button
            onClick={() => setCollapsed(true)}
            aria-label="Collapse inspector"
            title="Collapse Inspector"
            className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <PanelRightClose className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-slate-400">
          <span>{Object.keys(doc.walls).length} walls</span>
          <span>{Object.keys(doc.rooms).length} rooms</span>
          <span>{formatArea(totalArea, doc.displayUnit)}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {!selection && (
          <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
            <p>Select a wall, corner node, opening, or room to inspect exact dimensions.</p>
            <p className="mt-2 text-[10px] text-slate-600">
              Press Enter to commit edits • Backspace/Del to delete
            </p>
          </div>
        )}

        {selectedWall && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sky-400">Wall {selectedWall.id}</span>
              <button
                onClick={() => deleteWall(selectedWall.id)}
                aria-label="Delete wall"
                className="rounded p-1 text-red-400 hover:bg-red-500/15"
                title="Delete wall (Del)"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <LengthField
              label={`Length (Angle: ${getWallAngleDeg(doc, selectedWall).toFixed(1)}°)`}
              valueMm={getWallLengthMm(doc, selectedWall)}
              unit={doc.displayUnit}
              minMm={50}
              onCommit={(mm) => setWallLength(selectedWall.id, mm)}
            />

            <LengthField
              label="Thickness"
              valueMm={selectedWall.thicknessMm}
              unit={doc.displayUnit}
              minMm={20}
              maxMm={2000}
              onCommit={(mm) => updateWall(selectedWall.id, { thicknessMm: mm })}
            />

            <LengthField
              label="Height"
              valueMm={selectedWall.heightMm}
              unit={doc.displayUnit}
              minMm={200}
              maxMm={20000}
              onCommit={(mm) => updateWall(selectedWall.id, { heightMm: mm })}
            />
          </div>
        )}

        {selectedNode && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sky-400">Node {selectedNode.id}</span>
              <button
                onClick={() => toggleNodeLock(selectedNode.id)}
                className={`flex items-center gap-1 rounded px-2 py-1 text-[11px] ${
                  selectedNode.locked
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {selectedNode.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
                {selectedNode.locked ? 'Locked' : 'Unlocked'}
              </button>
            </div>
            <div className="font-mono text-[11px] text-slate-400">
              X: {formatLength(selectedNode.x, doc.displayUnit)}
              <br />
              Y: {formatLength(selectedNode.y, doc.displayUnit)}
            </div>
          </div>
        )}

        {selectedOpening && selectedOpeningWall && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold capitalize text-amber-400">
                {selectedOpening.type.replace('_', ' ')}
              </span>
              <button
                onClick={() => deleteOpening(selectedOpeningWall.id, selectedOpening.id)}
                aria-label="Delete opening"
                className="rounded p-1 text-red-400 hover:bg-red-500/15"
                title="Delete opening (Del)"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Type</label>
              <select
                value={selectedOpening.type}
                onChange={(e) =>
                  updateOpening(selectedOpeningWall.id, selectedOpening.id, {
                    type: e.target.value as OpenSchemOpening['type'],
                  })
                }
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500"
              >
                {OPENING_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <LengthField
              label="Width"
              valueMm={selectedOpening.widthMm}
              unit={doc.displayUnit}
              minMm={300}
              onCommit={(mm) =>
                updateOpening(selectedOpeningWall.id, selectedOpening.id, { widthMm: mm })
              }
            />

            <LengthField
              label="Height"
              valueMm={selectedOpening.heightMm}
              unit={doc.displayUnit}
              minMm={300}
              onCommit={(mm) =>
                updateOpening(selectedOpeningWall.id, selectedOpening.id, { heightMm: mm })
              }
            />

            <LengthField
              label="Sill Height"
              valueMm={selectedOpening.sillHeightMm}
              unit={doc.displayUnit}
              minMm={0}
              onCommit={(mm) =>
                updateOpening(selectedOpeningWall.id, selectedOpening.id, { sillHeightMm: mm })
              }
            />

            <LengthField
              label="Offset Along Wall"
              valueMm={selectedOpening.offsetMm}
              unit={doc.displayUnit}
              minMm={0}
              onCommit={(mm) =>
                updateOpening(selectedOpeningWall.id, selectedOpening.id, { offsetMm: mm })
              }
            />

            {(selectedOpening.type === 'door' ||
              selectedOpening.type === 'double_door' ||
              selectedOpening.type === 'sliding_door') && (
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Swing Direction</label>
                <select
                  value={selectedOpening.swingDirection ?? 'in-left'}
                  onChange={(e) =>
                    updateOpening(selectedOpeningWall.id, selectedOpening.id, {
                      swingDirection: e.target.value as OpenSchemOpening['swingDirection'],
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100 outline-none focus:border-sky-500"
                >
                  {SWING_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {selectedRoom && (
          <div className="space-y-3">
            <div className="font-semibold text-sky-400">Room</div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Name</label>
              <input
                value={selectedRoom.name}
                onChange={(e) => renameRoom(selectedRoom.id, e.target.value)}
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100 outline-none focus:border-sky-500"
              />
            </div>
            <div className="text-slate-300">
              Area:{' '}
              <span className="font-mono">
                {formatArea(getRoomAreaSqMm(doc, selectedRoom), doc.displayUnit)}
              </span>
            </div>
          </div>
        )}

        {selectedFixture && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sky-400">Fixture</span>
              <button
                onClick={() => deleteFixture(selectedFixture.id)}
                className="rounded p-1 text-red-400 hover:bg-red-500/15"
                title="Delete fixture (Backspace/Del)"
                aria-label="Delete fixture"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Name</label>
              <input
                value={selectedFixture.name}
                onChange={(e) => updateFixture(selectedFixture.id, { name: e.target.value })}
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100 outline-none focus:border-sky-500"
              />
            </div>

            <LengthField
              label="Width"
              valueMm={selectedFixture.widthMm}
              unit={doc.displayUnit}
              minMm={100}
              onCommit={(mm) => updateFixture(selectedFixture.id, { widthMm: mm })}
            />
            <LengthField
              label="Depth"
              valueMm={selectedFixture.depthMm}
              unit={doc.displayUnit}
              minMm={100}
              onCommit={(mm) => updateFixture(selectedFixture.id, { depthMm: mm })}
            />
            <LengthField
              label="Height"
              valueMm={selectedFixture.heightMm}
              unit={doc.displayUnit}
              minMm={100}
              onCommit={(mm) => updateFixture(selectedFixture.id, { heightMm: mm })}
            />
            <LengthField
              label="Elevation"
              valueMm={selectedFixture.elevationMm}
              unit={doc.displayUnit}
              minMm={0}
              onCommit={(mm) => updateFixture(selectedFixture.id, { elevationMm: mm })}
            />

            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Rotation (deg)</label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  value={Math.round(selectedFixture.rotationDeg)}
                  onChange={(e) =>
                    updateFixture(selectedFixture.id, {
                      rotationDeg: ((Number(e.target.value) % 360) + 360) % 360,
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100 outline-none focus:border-sky-500"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateFixture(selectedFixture.id, {
                      rotationDeg: (selectedFixture.rotationDeg + 90) % 360,
                    })
                  }
                  className="flex shrink-0 items-center gap-1 rounded border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                  title="Rotate 90° clockwise"
                >
                  <RotateCw className="h-3 w-3" />
                  90°
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Reference / Overlay Layer Toggles */}
      {(hasRefImage || hasPointCloud) && (
        <div className="mt-3 space-y-1.5 border-t border-slate-800 pt-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Reference Layers
          </div>
          {hasRefImage && (
            <button
              onClick={() => setShowReference2D(!showReference2D)}
              aria-pressed={showReference2D}
              className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] text-slate-300 hover:bg-slate-800"
            >
              <span>2D Reference Blueprint</span>
              {showReference2D ? (
                <Eye className="h-3.5 w-3.5 text-sky-400" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-slate-500" />
              )}
            </button>
          )}
          {hasPointCloud && (
            <button
              onClick={() => setShowGhostPointCloud(!showGhostPointCloud)}
              aria-pressed={showGhostPointCloud}
              className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-[11px] text-slate-300 hover:bg-slate-800"
            >
              <span>3D Ghost Point Cloud</span>
              {showGhostPointCloud ? (
                <Eye className="h-3.5 w-3.5 text-sky-400" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-slate-500" />
              )}
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
