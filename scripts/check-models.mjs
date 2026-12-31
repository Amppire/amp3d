#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modelsDir = path.resolve(__dirname, '../apps/amp3d-studio/public/models');
const planModelPath = path.join(modelsDir, 'cubicasa5k.onnx');

console.log('OpenSchem / Amp3D Local Model Status');
console.log('------------------------------------');

if (fs.existsSync(planModelPath)) {
  const stats = fs.statSync(planModelPath);
  const mb = (stats.size / (1024 * 1024)).toFixed(2);
  console.log(`[OK] cubicasa5k.onnx found (${mb} MB) at ${planModelPath}`);
} else {
  console.log('[INFO] cubicasa5k.onnx not found in apps/amp3d-studio/public/models/');
  console.log('       @openschem/adapter-plan will use deterministic OpenCV/Zhang-Suen fallback.');
  console.log('       To enable neural floor-plan segmentation, place quantized cubicasa5k.onnx in:');
  console.log(`       ${modelsDir}`);
}

console.log(
  '[OK] Depth Anything V2 Small (onnx-community/depth-anything-v2-small, Apache-2.0) is cached automatically in browser IndexedDB on first Photo import.'
);
