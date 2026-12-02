'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { useStudioStore } from '@/store/useStudioStore';

interface ExportMenuProps {
  buildingRef: React.RefObject<THREE.Group | null>;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ExportMenu({ buildingRef }: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const doc = useStudioStore((s) => s.document);

  const exportJson = () => {
    const json = JSON.stringify(doc, null, 2);
    downloadBlob(new Blob([json], { type: 'application/json' }), `${doc.id}.openschem.json`);
    setOpen(false);
  };

  const exportGlb = () => {
    const group = buildingRef.current;
    if (!group) return;
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          downloadBlob(new Blob([result], { type: 'model/gltf-binary' }), `${doc.id}.glb`);
        } else {
          const json = JSON.stringify(result);
          downloadBlob(new Blob([json], { type: 'model/gltf+json' }), `${doc.id}.gltf`);
        }
      },
      (err) => {
        console.error('GLTF export error:', err);
      },
      { binary: true }
    );
    setOpen(false);
  };

  const exportDxf = () => {
    const lines: string[] = ['0', 'SECTION', '2', 'ENTITIES'];
    for (const wall of Object.values(doc.walls)) {
      const a = doc.nodes[wall.startNodeId];
      const b = doc.nodes[wall.endNodeId];
      if (!a || !b) continue;
      lines.push(
        '0',
        'LINE',
        '8',
        'WALLS',
        '10',
        a.x.toFixed(3),
        '20',
        (-a.y).toFixed(3),
        '30',
        '0',
        '11',
        b.x.toFixed(3),
        '21',
        (-b.y).toFixed(3),
        '31',
        '0'
      );
    }
    lines.push('0', 'ENDSEC', '0', 'EOF');
    downloadBlob(new Blob([lines.join('\n')], { type: 'application/dxf' }), `${doc.id}.dxf`);
    setOpen(false);
  };

  const exportSvg = () => {
    const nodes = Object.values(doc.nodes);
    if (nodes.length === 0) return;
    const xs = nodes.map((n) => n.x);
    const ys = nodes.map((n) => n.y);
    const minX = Math.min(...xs) - 500;
    const minY = Math.min(...ys) - 500;
    const w = Math.max(...xs) - minX + 500;
    const h = Math.max(...ys) - minY + 500;

    const wallLines = Object.values(doc.walls)
      .map((wall) => {
        const a = doc.nodes[wall.startNodeId];
        const b = doc.nodes[wall.endNodeId];
        if (!a || !b) return '';
        return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#0f172a" stroke-width="${wall.thicknessMm}" stroke-linecap="square" />`;
      })
      .join('\n');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${w} ${h}">\n${wallLines}\n</svg>`;
    downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `${doc.id}.svg`);
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
      >
        <Download className="h-3.5 w-3.5" />
        Export
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-48 rounded-lg border border-slate-700 bg-slate-900 p-1 shadow-xl">
          <button
            onClick={exportGlb}
            className="block w-full rounded px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
          >
            Export 3D Mesh (.glb)
          </button>
          <button
            onClick={exportJson}
            className="block w-full rounded px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
          >
            Export Scene (.openschem.json)
          </button>
          <button
            onClick={exportDxf}
            className="block w-full rounded px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
          >
            Export CAD (.dxf)
          </button>
          <button
            onClick={exportSvg}
            className="block w-full rounded px-3 py-1.5 text-left text-xs text-slate-200 hover:bg-slate-800"
          >
            Export Vector (.svg)
          </button>
        </div>
      )}
    </div>
  );
}
