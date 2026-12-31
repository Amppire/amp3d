export interface RuntimeCapabilities {
  accelerator: 'webgpu' | 'wasm';
  online: boolean;
  planModelStatus: 'cached' | 'local' | 'fallback_opencv';
}

const MODEL_CACHE_NAME = 'openschem-models-v1';
const PLAN_MODEL_URL = '/models/cubicasa5k.onnx';

/**
 * Inspects client-side browser capabilities (WebGPU vs WASM fallback, online status,
 * and whether quantized local CubiCasa5K ONNX weights are cached or available).
 */
export async function detectRuntimeCapabilities(): Promise<RuntimeCapabilities> {
  let accelerator: 'webgpu' | 'wasm' = 'wasm';
  if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
    try {
      const gpu = (navigator as unknown as { gpu?: { requestAdapter?: () => Promise<unknown> } })
        .gpu;
      if (gpu?.requestAdapter) {
        const adapter = await gpu.requestAdapter();
        if (adapter) accelerator = 'webgpu';
      }
    } catch {
      accelerator = 'wasm';
    }
  }

  const online =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;
  let planModelStatus: RuntimeCapabilities['planModelStatus'] = 'fallback_opencv';

  if (typeof caches !== 'undefined') {
    try {
      const cache = await caches.open(MODEL_CACHE_NAME);
      const hit = await cache.match(PLAN_MODEL_URL);
      if (hit) {
        planModelStatus = 'cached';
      }
    } catch {
      // Cache API unavailable
    }
  }

  if (planModelStatus === 'fallback_opencv' && online && typeof fetch === 'function') {
    try {
      const res = await fetch(PLAN_MODEL_URL, { method: 'HEAD' });
      if (res.ok) {
        planModelStatus = 'local';
      }
    } catch {
      // Offline or model file not present
    }
  }

  return { accelerator, online, planModelStatus };
}
