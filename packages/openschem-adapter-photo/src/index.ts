import type { IngestOptions, IngestResult, OpenSchemAdapter } from '@openschem/schema';
import {
  buildGraphFromSegments,
  extractRoomPolygons,
  orthogonalizeDocument,
} from '@openschem/core';
import { estimatePhotoDepth } from './depth-estimator.js';
import { backprojectDepthToPointCloud } from './backproject.js';
import { extractFloorAndWallSegments } from './ransac-planes.js';

export interface PhotoAdapterInput {
  imageData: { width: number; height: number; data: Uint8ClampedArray };
  horizontalFovDeg?: number;
  pointCloudBinaryKey?: string;
}

export class PhotoAdapter implements OpenSchemAdapter<PhotoAdapterInput> {
  readonly id = 'openschem-adapter-photo';
  readonly name = 'Single Room Photo Adapter (Depth Anything V2 Small)';

  async ingest(input: PhotoAdapterInput, options: IngestOptions = {}): Promise<IngestResult> {
    const warnings: string[] = [];

    options.onProgress?.({
      stage: 'inference',
      progress: 0.25,
      message: 'Running Depth Anything V2 Small (WebGPU)...',
    });

    const depthMap = await estimatePhotoDepth(input.imageData);

    options.onProgress?.({
      stage: 'vectorizing',
      progress: 0.6,
      message: 'Back-projecting 3D ghost point cloud & fitting RANSAC planes...',
    });

    const pointCloud = backprojectDepthToPointCloud(
      input.imageData,
      depthMap,
      input.horizontalFovDeg ?? 65,
      4
    );

    const segments = extractFloorAndWallSegments(pointCloud, 500);
    if (segments.length === 0) {
      warnings.push(
        'No dominant vertical wall planes met RANSAC threshold; trace walls over the 3D ghost point cloud.'
      );
    }

    options.onProgress?.({
      stage: 'building_graph',
      progress: 0.85,
      message: 'Building parametric OpenSchem graph...',
    });

    let doc = buildGraphFromSegments(segments, {
      documentName: options.documentName ?? 'Photo Space',
      snapToleranceMm: options.snapToleranceMm ?? 120,
      defaultWallThicknessMm: options.defaultWallThicknessMm ?? 150,
      defaultCeilingHeightMm: options.defaultCeilingHeightMm ?? 2743,
    });

    if (options.displayUnit) {
      doc.displayUnit = options.displayUnit;
    }

    doc = orthogonalizeDocument(doc, options.orthogonalSnapDeg ?? 5.0);
    doc.rooms = extractRoomPolygons(doc);
    doc.reference = {
      type: 'point_cloud',
      pointCloudBinaryKey: input.pointCloudBinaryKey ?? `pc_${doc.id}`,
      originOffsetMm: [0, 0],
    };

    options.onProgress?.({
      stage: 'complete',
      progress: 1.0,
      message: 'Photo depth import complete.',
    });

    return { document: doc, warnings, pointCloud };
  }
}

export * from './depth-estimator.js';
export * from './backproject.js';
export * from './ransac-planes.js';
