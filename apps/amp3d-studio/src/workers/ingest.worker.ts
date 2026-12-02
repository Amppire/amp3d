/// <reference lib="webworker" />

import { PlanAdapter } from '@openschem/adapter-plan';
import { PhotoAdapter } from '@openschem/adapter-photo';
import { DepthAdapter, type RgbdBundleInput } from '@openschem/adapter-depth';
import type { IngestOptions, IngestProgress } from '@openschem/schema';

export type IngestWorkerRequest =
  | {
      type: 'plan';
      imageData: { width: number; height: number; data: Uint8ClampedArray };
      dataUrl?: string;
      modelUrl?: string;
      options?: Omit<IngestOptions, 'onProgress'>;
    }
  | {
      type: 'photo';
      imageData: { width: number; height: number; data: Uint8ClampedArray };
      horizontalFovDeg?: number;
      options?: Omit<IngestOptions, 'onProgress'>;
    }
  | {
      type: 'depth';
      bundle: RgbdBundleInput;
      options?: Omit<IngestOptions, 'onProgress'>;
    };

export type IngestWorkerResponse =
  | { type: 'progress'; progress: IngestProgress }
  | {
      type: 'result';
      document: Awaited<ReturnType<PlanAdapter['ingest']>>['document'];
      warnings: string[];
      pointCloud?: Float32Array;
    }
  | { type: 'error'; message: string };

self.onmessage = async (event: MessageEvent<IngestWorkerRequest>) => {
  const req = event.data;
  const onProgress = (progress: IngestProgress) => {
    self.postMessage({ type: 'progress', progress } satisfies IngestWorkerResponse);
  };

  try {
    if (req.type === 'plan') {
      const adapter = new PlanAdapter();
      const res = await adapter.ingest(
        { imageData: req.imageData, dataUrl: req.dataUrl, modelUrl: req.modelUrl },
        { ...req.options, onProgress }
      );
      self.postMessage({
        type: 'result',
        document: res.document,
        warnings: res.warnings,
      } satisfies IngestWorkerResponse);
    } else if (req.type === 'photo') {
      const adapter = new PhotoAdapter();
      const res = await adapter.ingest(
        { imageData: req.imageData, horizontalFovDeg: req.horizontalFovDeg },
        { ...req.options, onProgress }
      );
      const transfer = res.pointCloud ? [res.pointCloud.buffer as ArrayBuffer] : [];
      self.postMessage(
        {
          type: 'result',
          document: res.document,
          warnings: res.warnings,
          pointCloud: res.pointCloud,
        } satisfies IngestWorkerResponse,
        transfer
      );
    } else if (req.type === 'depth') {
      const adapter = new DepthAdapter();
      const res = await adapter.ingest(req.bundle, { ...req.options, onProgress });
      const transfer = res.pointCloud ? [res.pointCloud.buffer as ArrayBuffer] : [];
      self.postMessage(
        {
          type: 'result',
          document: res.document,
          warnings: res.warnings,
          pointCloud: res.pointCloud,
        } satisfies IngestWorkerResponse,
        transfer
      );
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      message: err instanceof Error ? err.message : 'Unknown worker error',
    } satisfies IngestWorkerResponse);
  }
};
