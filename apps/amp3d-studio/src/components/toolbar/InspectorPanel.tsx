'use client';

import { useState, useEffect } from 'react';
import { Lock, Trash2, Unlock } from 'lucide-react';
import { formatArea, formatLength, parseLengthInput } from '@openschem/schema';
import { useStudioStore } from '@/store/useStudioStore';
import {
  getRoomAreaSqMm,
  getTotalAreaSqMm,
  getWallAngleDeg,
  getWallLengthMm,
} from '@/store/selectors';

export function InspectorPanel() {
  const doc = useStudioStore((s) => s.document);
  const selection = useStudioStore((s) => s.selection);
  const setWallLength = useStudioStore((s) => s.setWallLength);
  const updateWall = useStudioStore((s) => s.updateWall);
  const deleteWall = useStudioStore((s) => s.deleteWall);
  const toggleNodeLock = useStudioStore((s) => s.toggleNodeLock);
  const updateOpening = useStudioStore((s) => s.updateOpening);
  const deleteOpening = useStudioStore((s) => s.deleteOpening);
  const renameRoom = useStudioStore((s) => s.renameRoom);
  const setRoomMaterial = useStudioStore((s) => s.setRoomMaterial);

  const [lengthInput, setLengthInput] = useState('');
  const [thicknessInput, setThicknessInput] = useState('');
  const [heightInput, setHeightInput] = useState('');

  const selectedWall =
    selection?.kind === 'wall' ? doc.walls[selection.id] : undefined;
  const selectedNode =
    selection?.kind === 'node' ? doc.nodes[selection.id] : undefined;
  const selectedRoom =
    selection?.kind === 'room' ? doc.rooms[selection.id] : undefined;
  const selectedOpeningWall =
    selection?.kind === 'opening' && selection.parentWallId
      ? doc.walls[selection.parentWallId]
      : undefined;
  const selectedOpening = selectedOpeningWall?.openings.find(
    (o) => o.id === selection?.id
  );

  useEffect(() => {
    if (selectedWall) {
      setLengthInput(formatLength(getWallLengthMm(doc, selectedWall), doc.displayUnit));
      setThicknessInput(formatLength(selectedWall.thicknessMm, doc.displayUnit));
      setHeightInput(formatLength(selectedWall.heightMm, doc.displayUnit));
    }
  }, [selectedWall, doc]);

  const totalArea = getTotalAreaSqMm(doc);

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-l border-slate-800 bg-slate-950/90 p-3 text-xs text-slate-300">
      <div className="mb-3 border-b border-slate-800 pb-2">
        <div className="font-semibold text-slate-100">{doc.name}</div>
        <div className="mt-1 flex justify-between text-[11px] text-slate-400">
          <span>{Object.keys(doc.walls).length} walls</span>
          <span>{Object.keys(doc.rooms).length} rooms</span>
          <span>{formatArea(totalArea, doc.displayUnit)}</span>
        </div>
      </div>

      {!selection && (
        <div className="flex flex-1 flex-col items-center justify-center text-center text-slate-500">
          <p>Select a wall, corner node, opening, or room to inspect exact dimensions.</p>
        </div>
      )}

      {selectedWall && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sky-400">Wall {selectedWall.id}</span>
            <button
              onClick={() => deleteWall(selectedWall.id)}
              className="rounded p-1 text-red-400 hover:bg-red-500/15"
              title="Delete wall"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">
              Length (Angle: {getWallAngleDeg(doc, selectedWall).toFixed(1)}°)
            </label>
            <div className="flex gap-1">
              <input
                value={lengthInput}
                onChange={(e) => setLengthInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const mm = parseLengthInput(lengthInput, doc.displayUnit);
                    if (mm) setWallLength(selectedWall.id, mm);
                  }
                }}
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
              />
              <button
                onClick={() => {
                  const mm = parseLengthInput(lengthInput, doc.displayUnit);
                  if (mm) setWallLength(selectedWall.id, mm);
                }}
                className="rounded bg-sky-600 px-2 py-1 text-white hover:bg-sky-500"
              >
                Set
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Thickness</label>
            <input
              value={thicknessInput}
              onChange={(e) => setThicknessInput(e.target.value)}
              onBlur={() => {
                const mm = parseLengthInput(thicknessInput, doc.displayUnit);
                if (mm && mm > 20) updateWall(selectedWall.id, { thicknessMm: mm });
              }}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Height</label>
            <input
              value={heightInput}
              onChange={(e) => setHeightInput(e.target.value)}
              onBlur={() => {
                const mm = parseLengthInput(heightInput, doc.displayUnit);
                if (mm && mm > 200) updateWall(selectedWall.id, { heightMm: mm });
              }}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
            />
          </div>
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
            <span className="font-semibold text-amber-400">
              {selectedOpening.type.replace('_', ' ')}
            </span>
            <button
              onClick={() => deleteOpening(selectedOpeningWall.id, selectedOpening.id)}
              className="rounded p-1 text-red-400 hover:bg-red-500/15"
              title="Delete opening"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-2">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Type</label>
              <select
                value={selectedOpening.type}
                onChange={(e) =>
                  updateOpening(selectedOpeningWall.id, selectedOpening.id, {
                    type: e.target.value as typeof selectedOpening.type,
                  })
                }
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100"
              >
                <option value="door">Door</option>
                <option value="double_door">Double Door</option>
                <option value="sliding_door">Sliding Door</option>
                <option value="window">Window</option>
                <option value="archway">Archway</option>
              </select>
            </div>
            {(selectedOpening.type === 'door' ||
              selectedOpening.type === 'double_door' ||
              selectedOpening.type === 'sliding_door') && (
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">Swing Direction</label>
                <select
                  value={selectedOpening.swingDirection ?? 'in-left'}
                  onChange={(e) =>
                    updateOpening(selectedOpeningWall.id, selectedOpening.id, {
                      swingDirection: e.target.value as NonNullable<
                        typeof selectedOpening.swingDirection
                      >,
                    })
                  }
                  className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100"
                >
                  <option value="in-left">Inward Left</option>
                  <option value="in-right">Inward Right</option>
                  <option value="out-left">Outward Left</option>
                  <option value="out-right">Outward Right</option>
                </select>
              </div>
            )}
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Width (mm)</label>
              <input
                type="number"
                value={Math.round(selectedOpening.widthMm)}
                onChange={(e) =>
                  updateOpening(selectedOpeningWall.id, selectedOpening.id, {
                    widthMm: Math.max(300, Number(e.target.value)),
                  })
                }
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Height (mm)</label>
              <input
                type="number"
                value={Math.round(selectedOpening.heightMm)}
                onChange={(e) =>
                  updateOpening(selectedOpeningWall.id, selectedOpening.id, {
                    heightMm: Math.max(300, Number(e.target.value)),
                  })
                }
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Offset along wall (mm)</label>
              <input
                type="number"
                value={Math.round(selectedOpening.offsetMm)}
                onChange={(e) =>
                  updateOpening(selectedOpeningWall.id, selectedOpening.id, {
                    offsetMm: Math.max(0, Number(e.target.value)),
                  })
                }
                className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-slate-100"
              />
            </div>
          </div>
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
              className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-400">Floor Material</label>
            <select
              value={selectedRoom.floorMaterial}
              onChange={(e) => setRoomMaterial(selectedRoom.id, e.target.value)}
              className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-slate-100"
            >
              <option value="hardwood">Hardwood</option>
              <option value="tile">Tile</option>
              <option value="concrete">Concrete</option>
              <option value="carpet">Carpet</option>
            </select>
          </div>
          <div className="text-slate-300">
            Area: <span className="font-mono">{formatArea(getRoomAreaSqMm(doc, selectedRoom), doc.displayUnit)}</span>
          </div>
        </div>
      )}
    </aside>
  );
}
