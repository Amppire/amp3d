'use client';

import { useEffect, useRef, useState } from 'react';
import { Camera, Cpu, FileCode2, Layers, Sparkles, Upload, Wifi, WifiOff, X } from 'lucide-react';
import { OpenSchemDocumentSchema, type IngestProgress } from '@openschem/schema';
import { useStudioStore } from '@/store/useStudioStore';
import { savePointCloud } from '@/lib/pointCloudStore';
import {
  detectRuntimeCapabilities,
  type RuntimeCapabilities,
} from '@/lib/runtimeCapabilities';
import type { IngestWorkerRequest, IngestWorkerResponse } from '@/workers/ingest.worker';

type ImportMode = 'plan' | 'photo' | 'depth' | 'json';

const SAMPLE_BY_MODE: Record<
  ImportMode,
  { url: string; filename: string; mime: string; label: string }
> = {
  plan: {
    url: '/samples/sample-floorplan.png',
    filename: 'sample-floorplan.png',
    mime: 'image/png',
    label: 'Load Sample 2D Floor Plan',
  },
  photo: {
    url: '/samples/sample-room-photo.png',
    filename: 'sample-room-photo.png',
    mime: 'image/png',
    label: 'Load Sample Room Photo',
  },
  depth: {
    url: '/samples/sample-rgbd.json',
    filename: 'sample-rgbd.json',
    mime: 'application/json',
    label: 'Load Sample RGB-D Capture',
  },
  json: {
    url: '/samples/sample-loft.openschem.json',
    filename: 'sample-loft.openschem.json',
    mime: 'application/json',
    label: 'Load Sample 3-Room Loft',
  },
};

async function fileToImageData(file: File): Promise<{
  imageData: { width: number; height: number; data: Uint8ClampedArray };
  dataUrl: string;
}> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Failed to decode image'));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.drawImage(img, 0, 0);
  const raw = ctx.getImageData(0, 0, canvas.width, canvas.height);

  return {
    imageData: { width: raw.width, height: raw.height, data: raw.data },
    dataUrl,
  };
}

export function ImportModal() {
  const open = useStudioStore((s) => s.importModalOpen);
  const setOpen = useStudioStore((s) => s.setImportModalOpen);
  const setDocument = useStudioStore((s) => s.setDocument);
  const displayUnit = useStudioStore((s) => s.document.displayUnit);

  const [mode, setMode] = useState<ImportMode>('plan');
  const [progress, setProgress] = useState<IngestProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [caps, setCaps] = useState<RuntimeCapabilities | null>(null);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    if (open) {
      void detectRuntimeCapabilities().then(setCaps);
    }
    if (open && !workerRef.current) {
      workerRef.current = new Worker(
        new URL('../../workers/ingest.worker.ts', import.meta.url),
        { type: 'module' }
      );
    }
    if (!open && workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
      setProgress(null);
    }
    if (!open) {
      setError(null);
      setWarnings([]);
      setIsDragging(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  if (!open) return null;

  const handleFile = async (file: File) => {
    setError(null);
    setWarnings([]);

    try {
      if (mode === 'json' || file.name.endsWith('.openschem.json')) {
        const text = await file.text();
        const parsed = OpenSchemDocumentSchema.parse(JSON.parse(text));
        setDocument(parsed, null);
        setOpen(false);
        return;
      }

      const worker =
        workerRef.current ??
        new Worker(new URL('../../workers/ingest.worker.ts', import.meta.url), {
          type: 'module',
        });
      workerRef.current = worker;

      worker.onerror = (ev) => {
        setError(ev.message || 'Worker failed during import');
        setProgress(null);
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      };

      worker.onmessage = async (ev: MessageEvent<IngestWorkerResponse>) => {
        const msg = ev.data;
        if (msg.type === 'progress') {
          setProgress(msg.progress);
        } else if (msg.type === 'result') {
          if (msg.pointCloud && msg.document.reference?.pointCloudBinaryKey) {
            await savePointCloud(msg.document.reference.pointCloudBinaryKey, msg.pointCloud);
          }
          setDocument(msg.document, msg.pointCloud ?? null);
          setProgress(null);
          worker.terminate();
          if (workerRef.current === worker) workerRef.current = null;
          if (msg.warnings.length > 0) {
            setWarnings(msg.warnings);
          } else {
            setOpen(false);
          }
        } else if (msg.type === 'error') {
          setError(msg.message);
          setProgress(null);
          worker.terminate();
          if (workerRef.current === worker) workerRef.current = null;
        }
      };

      if (mode === 'depth') {
        const text = await file.text();
        const rawBundle = JSON.parse(text) as {
          floorYmm?: number;
          frames: Array<{
            width: number;
            height: number;
            depthMm: number[] | Uint16Array;
            rgb?: number[] | Uint8ClampedArray;
            intrinsics: [number, number, number, number];
            poseMatrix4x4: number[];
            poseTranslationInMeters?: boolean;
          }>;
        };
        const bundle = {
          ...rawBundle,
          frames: rawBundle.frames.map(({ depthMm, rgb, ...rest }) => ({
            ...rest,
            depthMm: depthMm instanceof Uint16Array ? depthMm : new Uint16Array(depthMm),
            ...(rgb
              ? {
                  rgb: rgb instanceof Uint8ClampedArray ? rgb : new Uint8ClampedArray(rgb),
                }
              : {}),
          })),
        };
        const req: IngestWorkerRequest = {
          type: 'depth',
          bundle,
          options: { documentName: file.name, displayUnit },
        };
        worker.postMessage(req);
        return;
      }

      const { imageData, dataUrl } = await fileToImageData(file);
      if (mode === 'plan') {
        const req: IngestWorkerRequest = {
          type: 'plan',
          imageData,
          dataUrl,
          modelUrl: '/models/cubicasa5k.onnx',
          options: { documentName: file.name, displayUnit },
        };
        worker.postMessage(req);
      } else if (mode === 'photo') {
        const req: IngestWorkerRequest = {
          type: 'photo',
          imageData,
          options: { documentName: file.name, displayUnit },
        };
        worker.postMessage(req);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import failed');
      setProgress(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !progress) {
          setOpen(false);
        }
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="import-modal-title" className="text-base font-semibold text-slate-100">
            Import Space into OpenSchem
          </h2>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close import dialog"
            title="Close (Esc)"
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Adapter Mode Selector */}
        <div className="mb-4 grid grid-cols-4 gap-2 text-xs">
          {[
            { id: 'plan', label: '2D Plan', icon: Layers },
            { id: 'photo', label: 'Room Photo', icon: Camera },
            { id: 'depth', label: 'RGB-D JSON', icon: Upload },
            { id: 'json', label: '.openschem', icon: FileCode2 },
          ].map((item) => {
            const Icon = item.icon;
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setMode(item.id as ImportMode)}
                aria-pressed={active}
                className={`flex flex-col items-center gap-1.5 rounded-lg border p-2.5 transition ${
                  active
                    ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                    : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-slate-600'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dropzone */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(true);
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleFile(file);
          }}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 text-center transition ${
            isDragging
              ? 'border-sky-400 bg-sky-500/10'
              : 'border-slate-700 bg-slate-950/50 hover:border-sky-500/70'
          }`}
        >
          <Upload className="mb-2 h-7 w-7 text-sky-400" />
          <span className="text-sm font-medium text-slate-200">
            {isDragging ? 'Drop file to import' : 'Click to choose a file or drop here'}
          </span>
          <span className="mt-1 text-xs text-slate-400">
            {mode === 'plan' && 'PNG / JPG / WebP blueprint (100% client-side OpenCV + WebGPU ONNX)'}
            {mode === 'photo' && 'Single room JPG / PNG (Depth Anything V2 Small WebGPU + RANSAC)'}
            {mode === 'depth' && 'ARKit / ARCore RGB-D JSON bundle'}
            {mode === 'json' && 'Canonical .openschem.json scene graph'}
          </span>
          <input
            type="file"
            className="hidden"
            accept={
              mode === 'plan' || mode === 'photo'
                ? 'image/*'
                : '.json,.openschem.json,application/json'
            }
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleFile(file);
            }}
          />
        </label>

        {/* One-Click Sample Fixture Loader */}
        <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2">
          <span className="text-xs text-slate-400">Want to try this pipeline right away?</span>
          <button
            type="button"
            disabled={Boolean(progress)}
            onClick={async () => {
              const sample = SAMPLE_BY_MODE[mode];
              try {
                setError(null);
                const res = await fetch(sample.url);
                if (!res.ok) throw new Error(`Failed to fetch ${sample.filename}`);
                const blob = await res.blob();
                const file = new File([blob], sample.filename, { type: sample.mime });
                await handleFile(file);
              } catch (err) {
                setError(err instanceof Error ? err.message : 'Failed to load sample');
              }
            }}
            className="flex items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-40"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {SAMPLE_BY_MODE[mode].label}
          </button>
        </div>

        {/* Client-Side Runtime & Offline Model Status */}
        {caps && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-950/40 px-3 py-1.5 text-[11px] text-slate-400">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-sky-300">
                <Cpu className="h-3 w-3" />
                {caps.accelerator === 'webgpu' ? 'WebGPU' : 'WASM CPU'}
              </span>
              <span className="text-slate-600">•</span>
              <span>
                Plan AI:{' '}
                {caps.planModelStatus === 'cached'
                  ? 'ONNX Cached'
                  : caps.planModelStatus === 'local'
                    ? 'ONNX Ready'
                    : 'OpenCV Fallback'}
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1 ${
                caps.online ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {caps.online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
              {caps.online ? 'Zero-API Local' : 'Offline Ready'}
            </span>
          </div>
        )}

        {progress && (
          <div className="mt-4 space-y-1.5">
            <div className="flex justify-between text-xs text-slate-300">
              <span>{progress.message}</span>
              <span>{Math.round(progress.progress * 100)}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-sky-500 transition-all"
                style={{ width: `${progress.progress * 100}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            {error}
          </div>
        )}

        {warnings.length > 0 && (
          <div className="mt-3 space-y-2 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
            <div className="font-medium text-amber-200">Imported with warnings:</div>
            {warnings.map((w, i) => (
              <div key={i}>• {w}</div>
            ))}
            <button
              onClick={() => setOpen(false)}
              className="mt-1 rounded bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-500"
            >
              Continue to Studio
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
