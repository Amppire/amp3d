import { pipeline, RawImage } from '@huggingface/transformers';

export interface DepthMapResult {
  width: number;
  height: number;
  data: Float32Array;
}

type DepthPipelineFn = (image: RawImage) => Promise<{
  depth: { width: number; height: number; data: Uint8Array | Float32Array };
}>;

let cachedPipeline: DepthPipelineFn | null = null;

async function getDepthEstimator(): Promise<DepthPipelineFn> {
  if (cachedPipeline) return cachedPipeline;

  const hasWebGPU =
    typeof navigator !== 'undefined' &&
    'gpu' in navigator &&
    Boolean((navigator as unknown as { gpu?: unknown }).gpu);

  const pipe = await (pipeline as unknown as (
    task: string,
    model: string,
    opts: Record<string, unknown>
  ) => Promise<DepthPipelineFn>)(
    'depth-estimation',
    'onnx-community/depth-anything-v2-small',
    hasWebGPU ? { device: 'webgpu', dtype: 'fp16' } : { device: 'wasm', dtype: 'q8' }
  );

  cachedPipeline = pipe;
  return pipe;
}

/**
 * Estimates a relative depth map from an RGBA image using Depth Anything V2 Small (Apache-2.0)
 * running 100% client-side via WebGPU (with WASM fallback).
 */
export async function estimatePhotoDepth(imageData: {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}): Promise<DepthMapResult> {
  const estimator = await getDepthEstimator();
  const raw = new RawImage(imageData.data, imageData.width, imageData.height, 4);
  const result = await estimator(raw);
  const { width, height, data } = result.depth;
  const floatData = new Float32Array(data.length);
  for (let i = 0; i < data.length; i++) {
    floatData[i] = data[i]!;
  }
  return { width, height, data: floatData };
}
