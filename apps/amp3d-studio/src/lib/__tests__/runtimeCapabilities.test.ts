import { describe, expect, it, vi } from 'vitest';
import { detectRuntimeCapabilities } from '../runtimeCapabilities';

describe('detectRuntimeCapabilities', () => {
  it('falls back to wasm and fallback_opencv when WebGPU and local ONNX weights are absent', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 404 }));

    try {
      const caps = await detectRuntimeCapabilities();
      expect(caps.accelerator).toBe('wasm');
      expect(caps.planModelStatus).toBe('fallback_opencv');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('reports local plan model status when HEAD /models/cubicasa5k.onnx succeeds', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 200 }));

    try {
      const caps = await detectRuntimeCapabilities();
      expect(caps.planModelStatus).toBe('local');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
