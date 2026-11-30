import type { LengthUnit, OpenSchemDocument } from './document.js';

export interface IngestProgress {
  stage: 'preprocessing' | 'inference' | 'vectorizing' | 'building_graph' | 'complete';
  progress: number; // 0 to 1
  message: string;
}

export type IngestProgressCallback = (event: IngestProgress) => void;

export interface IngestOptions {
  documentName?: string;
  displayUnit?: LengthUnit;
  defaultCeilingHeightMm?: number;
  defaultWallThicknessMm?: number;
  snapToleranceMm?: number;
  orthogonalSnapDeg?: number;
  onProgress?: IngestProgressCallback;
}

export interface IngestResult {
  document: OpenSchemDocument;
  warnings: string[];
  pointCloud?: Float32Array;
}

export interface OpenSchemAdapter<TInput> {
  readonly id: string;
  readonly name: string;
  ingest(input: TInput, options?: IngestOptions): Promise<IngestResult>;
}
