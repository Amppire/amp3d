import type { IngestOptions, IngestResult, OpenSchemAdapter } from '@openschem/schema';
import {
  buildGraphFromSegments,
  extractRoomPolygons,
  orthogonalizeDocument,
} from '@openschem/core';
import { parseRgbdBundle, type RgbdBundleInput } from './rgbd-parser.js';
import { extractWallsFromHorizontalSlice } from './cross-section.js';

export class DepthAdapter implements OpenSchemAdapter<RgbdBundleInput> {
  readonly id = 'openschem-adapter-depth';
  readonly name = 'Mobile RGB-D / LiDAR Adapter';

  async ingest(input: RgbdBundleInput, options: IngestOptions = {}): Promise<IngestResult> {
    const warnings: string[] = [];

    options.onProgress?.({
      stage: 'preprocessing',
      progress: 0.2,
      message: 'Unprojecting RGB-D depth buffers to metric world coordinates...',
    });

    const pointCloud = parseRgbdBundle(input, 2);

    options.onProgress?.({
      stage: 'vectorizing',
      progress: 0.6,
      message: 'Slicing horizontal band at z=1200mm...',
    });

    const segments = extractWallsFromHorizontalSlice(
      pointCloud,
      input.floorYmm ?? 0,
      1100,
      1300,
      10
    );

    if (segments.length === 0) {
      warnings.push('No wall runs detected in the 1100-1300 mm horizontal slice.');
    }

    options.onProgress?.({
      stage: 'building_graph',
      progress: 0.85,
      message: 'Building metric OpenSchem graph...',
    });

    let doc = buildGraphFromSegments(segments, {
      documentName: options.documentName ?? 'LiDAR Capture',
      snapToleranceMm: options.snapToleranceMm ?? 75,
      defaultWallThicknessMm: options.defaultWallThicknessMm ?? 150,
      defaultCeilingHeightMm: options.defaultCeilingHeightMm ?? 2743,
    });

    if (options.displayUnit) {
      doc.displayUnit = options.displayUnit;
    }

    doc = orthogonalizeDocument(doc, options.orthogonalSnapDeg ?? 3.0);
    doc.rooms = extractRoomPolygons(doc);
    doc.reference = {
      type: 'point_cloud',
      pointCloudBinaryKey: input.pointCloudBinaryKey ?? `pc_${doc.id}`,
      originOffsetMm: [0, 0],
    };

    options.onProgress?.({
      stage: 'complete',
      progress: 1.0,
      message: 'RGB-D import complete.',
    });

    return { document: doc, warnings, pointCloud };
  }
}

export * from './rgbd-parser.js';
export * from './cross-section.js';
