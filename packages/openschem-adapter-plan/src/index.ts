import type { IngestOptions, IngestResult, OpenSchemAdapter } from '@openschem/schema';
import {
  buildGraphFromSegments,
  extractRoomPolygons,
  orthogonalizeDocument,
} from '@openschem/core';
import { segmentFloorPlan } from './segmenter.js';
import { thresholdFloorPlanImage, vectorizeWallMask } from './vectorizer.js';
import {
  attachOpeningsToWalls,
  estimatePixelsPerMmFromDoors,
  extractBoundingBoxes,
} from './opening-detector.js';

export interface PlanAdapterInput {
  imageData: { width: number; height: number; data: Uint8ClampedArray };
  dataUrl?: string;
  modelUrl?: string;
}

export class PlanAdapter implements OpenSchemAdapter<PlanAdapterInput> {
  readonly id = 'openschem-adapter-plan';
  readonly name = '2D Floor Plan & Schematic Adapter';

  async ingest(input: PlanAdapterInput, options: IngestOptions = {}): Promise<IngestResult> {
    const warnings: string[] = [];
    const { imageData, dataUrl, modelUrl } = input;

    options.onProgress?.({
      stage: 'preprocessing',
      progress: 0.1,
      message: 'Preparing floor plan image...',
    });

    options.onProgress?.({
      stage: 'inference',
      progress: 0.3,
      message: 'Segmenting walls, doors, and windows...',
    });

    const masks = await segmentFloorPlan(imageData, modelUrl);
    let wallMask: Uint8Array;
    let maskW = imageData.width;
    let maskH = imageData.height;
    let doorBoxes: ReturnType<typeof extractBoundingBoxes> = [];
    let windowBoxes: ReturnType<typeof extractBoundingBoxes> = [];

    if (masks) {
      wallMask = masks.walls;
      maskW = masks.width;
      maskH = masks.height;
      doorBoxes = extractBoundingBoxes(masks.doors, maskW, maskH);
      windowBoxes = extractBoundingBoxes(masks.windows, maskW, maskH);
    } else {
      warnings.push(
        'CubiCasa5K ONNX weights not loaded; used deterministic adaptive thresholding fallback.'
      );
      wallMask = thresholdFloorPlanImage(imageData);
    }

    const pixelsPerMm = estimatePixelsPerMmFromDoors(doorBoxes);

    options.onProgress?.({
      stage: 'vectorizing',
      progress: 0.6,
      message: 'Vectorizing wall centerlines...',
    });

    const segments = await vectorizeWallMask(wallMask, maskW, maskH, pixelsPerMm);

    options.onProgress?.({
      stage: 'building_graph',
      progress: 0.85,
      message: 'Building parametric OpenSchem graph...',
    });

    let doc = buildGraphFromSegments(segments, {
      documentName: options.documentName ?? 'Imported Floor Plan',
      snapToleranceMm: options.snapToleranceMm ?? 75,
      defaultWallThicknessMm: options.defaultWallThicknessMm ?? 150,
      defaultCeilingHeightMm: options.defaultCeilingHeightMm ?? 2743,
    });

    if (options.displayUnit) {
      doc.displayUnit = options.displayUnit;
    }

    doc = orthogonalizeDocument(doc, options.orthogonalSnapDeg ?? 3.0);
    doc = attachOpeningsToWalls(doc, doorBoxes, windowBoxes, pixelsPerMm);
    doc.rooms = extractRoomPolygons(doc);

    if (dataUrl) {
      doc.reference = {
        type: 'image',
        dataUrl,
        pixelsPerMm,
        originOffsetMm: [0, 0],
      };
    }

    options.onProgress?.({
      stage: 'complete',
      progress: 1.0,
      message: 'Floor plan import complete.',
    });

    return { document: doc, warnings };
  }
}

export * from './segmenter.js';
export * from './vectorizer.js';
export * from './opening-detector.js';
