import * as ort from 'onnxruntime-web';

export interface SegmentationMasks {
  width: number;
  height: number;
  walls: Uint8Array;
  doors: Uint8Array;
  windows: Uint8Array;
}

const MODEL_CACHE_NAME = 'openschem-models-v1';

async function fetchWithCache(url: string): Promise<ArrayBuffer> {
  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) {
        return await cached.arrayBuffer();
      }
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to fetch model ${url}: ${response.status}`);
      }
      await cache.put(url, response.clone());
      return await response.arrayBuffer();
    } catch {
      // Fallback to direct fetch if Cache API is unavailable
    }
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch model ${url}: ${response.status}`);
  }
  return await response.arrayBuffer();
}

/**
 * Resizes RGBA ImageData so longest edge <= maxSize and produces normalized NCHW Float32Array.
 */
export function preprocessImageForSegmentation(
  imageData: { width: number; height: number; data: Uint8ClampedArray },
  maxSize = 1024
): { tensor: Float32Array; width: number; height: number; scale: number } {
  const { width: srcW, height: srcH, data } = imageData;
  const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
  const dstW = Math.max(1, Math.round(srcW * scale));
  const dstH = Math.max(1, Math.round(srcH * scale));

  const tensor = new Float32Array(3 * dstW * dstH);
  const planeSize = dstW * dstH;

  for (let y = 0; y < dstH; y++) {
    const sy = Math.min(srcH - 1, Math.floor(y / scale));
    for (let x = 0; x < dstW; x++) {
      const sx = Math.min(srcW - 1, Math.floor(x / scale));
      const srcIdx = (sy * srcW + sx) * 4;
      const dstIdx = y * dstW + x;
      tensor[dstIdx] = (data[srcIdx]! / 255 - 0.485) / 0.229;
      tensor[planeSize + dstIdx] = (data[srcIdx + 1]! / 255 - 0.456) / 0.224;
      tensor[2 * planeSize + dstIdx] = (data[srcIdx + 2]! / 255 - 0.406) / 0.225;
    }
  }

  return { tensor, width: dstW, height: dstH, scale };
}

/**
 * Runs CubiCasa5K ONNX semantic segmentation via WebGPU (with WASM fallback).
 * Returns `null` if no model URL is provided or weights cannot be loaded, allowing
 * deterministic OpenCV adaptive thresholding fallback.
 */
export async function segmentFloorPlan(
  imageData: { width: number; height: number; data: Uint8ClampedArray },
  modelUrl?: string
): Promise<SegmentationMasks | null> {
  if (!modelUrl) return null;

  try {
    const modelBytes = await fetchWithCache(modelUrl);
    const session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['webgpu', 'wasm'],
    });

    const { tensor, width, height } = preprocessImageForSegmentation(imageData, 1024);
    const inputName = session.inputNames[0] ?? 'input';
    const inputTensor = new ort.Tensor('float32', tensor, [1, 3, height, width]);
    const results = await session.run({ [inputName]: inputTensor });
    const outputName = session.outputNames[0] ?? 'output';
    const output = results[outputName];
    if (!output) return null;

    const outData = output.data as Float32Array;
    const planeSize = width * height;
    const walls = new Uint8Array(planeSize);
    const doors = new Uint8Array(planeSize);
    const windows = new Uint8Array(planeSize);

    // Expect [1, C, H, W] where channels 0=bg, 1=walls, 2=doors, 3=windows (or 3-channel)
    const channels = Math.floor(outData.length / planeSize);
    const wallCh = channels >= 4 ? 1 : 0;
    const doorCh = channels >= 4 ? 2 : 1;
    const winCh = channels >= 4 ? 3 : 2;

    for (let i = 0; i < planeSize; i++) {
      walls[i] = (outData[wallCh * planeSize + i] ?? 0) > 0.5 ? 255 : 0;
      doors[i] = (outData[doorCh * planeSize + i] ?? 0) > 0.5 ? 255 : 0;
      windows[i] = (outData[winCh * planeSize + i] ?? 0) > 0.5 ? 255 : 0;
    }

    return { width, height, walls, doors, windows };
  } catch {
    return null;
  }
}
