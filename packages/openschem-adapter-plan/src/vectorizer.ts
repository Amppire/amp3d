import type { RawSegment } from '@openschem/core';

/**
 * Pure TypeScript Zhang-Suen thinning on a binary mask (0 or non-zero).
 * Produces 1-pixel wide centerlines for clean Hough line extraction.
 */
export function zhangSuenThinning(
  binaryMask: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const img = new Uint8Array(width * height);
  for (let i = 0; i < img.length; i++) {
    img[i] = binaryMask[i]! > 0 ? 1 : 0;
  }

  const toZero: number[] = [];
  let changed = true;
  let guard = 0;

  while (changed && guard < 100) {
    changed = false;
    guard++;

    for (let step = 0; step < 2; step++) {
      toZero.length = 0;
      for (let y = 1; y < height - 1; y++) {
        const row = y * width;
        for (let x = 1; x < width - 1; x++) {
          const idx = row + x;
          if (img[idx] === 0) continue;

          const p2 = img[idx - width]!;
          const p3 = img[idx - width + 1]!;
          const p4 = img[idx + 1]!;
          const p5 = img[idx + width + 1]!;
          const p6 = img[idx + width]!;
          const p7 = img[idx + width - 1]!;
          const p8 = img[idx - 1]!;
          const p9 = img[idx - width - 1]!;

          const neighbors = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9;
          if (neighbors < 2 || neighbors > 6) continue;

          let transitions = 0;
          if (p2 === 0 && p3 === 1) transitions++;
          if (p3 === 0 && p4 === 1) transitions++;
          if (p4 === 0 && p5 === 1) transitions++;
          if (p5 === 0 && p6 === 1) transitions++;
          if (p6 === 0 && p7 === 1) transitions++;
          if (p7 === 0 && p8 === 1) transitions++;
          if (p8 === 0 && p9 === 1) transitions++;
          if (p9 === 0 && p2 === 1) transitions++;
          if (transitions !== 1) continue;

          if (step === 0) {
            if (p2 * p4 * p6 !== 0) continue;
            if (p4 * p6 * p8 !== 0) continue;
          } else {
            if (p2 * p4 * p8 !== 0) continue;
            if (p2 * p6 * p8 !== 0) continue;
          }

          toZero.push(idx);
        }
      }

      if (toZero.length > 0) {
        changed = true;
        for (const idx of toZero) {
          img[idx] = 0;
        }
      }
    }
  }

  for (let i = 0; i < img.length; i++) {
    img[i] = img[i] ? 255 : 0;
  }
  return img;
}

/**
 * Deterministic grayscale + Otsu-style thresholding fallback when no ONNX wall mask is supplied.
 */
export function thresholdFloorPlanImage(imageData: {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}): Uint8Array {
  const { width, height, data } = imageData;
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const r = data[i * 4]!;
    const g = data[i * 4 + 1]!;
    const b = data[i * 4 + 2]!;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    // Dark lines on light blueprint background
    mask[i] = lum < 128 ? 255 : 0;
  }
  return mask;
}

/**
 * Vectorizes a binary wall mask into 2D line segments using OpenCV.js (`MORPH_CLOSE` +
 * `HoughLinesP`) when available, or a deterministic run-length horizontal/vertical
 * fallback for headless/test environments.
 */
export async function vectorizeWallMask(
  mask: Uint8Array,
  width: number,
  height: number,
  pixelsPerMm = 0.1
): Promise<RawSegment[]> {
  const thinned = zhangSuenThinning(mask, width, height);

  // Attempt OpenCV.js HoughLinesP
  try {
    const cvMod = (await import('@techstark/opencv-js')) as unknown as {
      default?: Record<string, unknown>;
    } & Record<string, unknown>;
    const cv = (cvMod.default ?? cvMod) as {
      Mat?: new (rows: number, cols: number, type: number) => {
        data: Uint8Array;
        rows: number;
        cols: number;
        data32S: Int32Array;
        delete(): void;
      };
      CV_8UC1?: number;
      MORPH_CLOSE?: number;
      Size?: new (w: number, h: number) => unknown;
      getStructuringElement?: (shape: number, ksize: unknown) => { delete(): void };
      MORPH_RECT?: number;
      morphologyEx?: (src: unknown, dst: unknown, op: number, kernel: unknown) => void;
      HoughLinesP?: (
        image: unknown,
        lines: unknown,
        rho: number,
        theta: number,
        threshold: number,
        minLineLength: number,
        maxLineGap: number
      ) => void;
    };

    if (cv?.Mat && cv.CV_8UC1 !== undefined && cv.HoughLinesP && cv.Size) {
      const src = new cv.Mat(height, width, cv.CV_8UC1);
      src.data.set(thinned);

      const closed = new cv.Mat(height, width, cv.CV_8UC1);
      if (cv.getStructuringElement && cv.MORPH_RECT !== undefined && cv.MORPH_CLOSE !== undefined && cv.morphologyEx) {
        const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(5, 5));
        cv.morphologyEx(src, closed, cv.MORPH_CLOSE, kernel);
        kernel.delete();
      } else {
        closed.data.set(thinned);
      }

      const lines = new cv.Mat(0, 0, cv.CV_8UC1);
      cv.HoughLinesP(closed, lines, 1, Math.PI / 180, 30, 20, 15);

      const segments: RawSegment[] = [];
      const data32S = lines.data32S;
      for (let i = 0; i < lines.rows; i++) {
        const x1 = data32S[i * 4]! / pixelsPerMm;
        const y1 = data32S[i * 4 + 1]! / pixelsPerMm;
        const x2 = data32S[i * 4 + 2]! / pixelsPerMm;
        const y2 = data32S[i * 4 + 3]! / pixelsPerMm;
        segments.push({ x1, y1, x2, y2 });
      }

      src.delete();
      closed.delete();
      lines.delete();
      if (segments.length > 0) return segments;
    }
  } catch {
    // Fallback below if OpenCV WASM is not ready in current runtime
  }

  // Deterministic orthogonal run-length fallback
  const segments: RawSegment[] = [];
  const minRun = 15;

  // Horizontal runs
  for (let y = 0; y < height; y++) {
    let startX = -1;
    for (let x = 0; x <= width; x++) {
      const on = x < width && thinned[y * width + x]! > 0;
      if (on && startX === -1) {
        startX = x;
      } else if (!on && startX !== -1) {
        if (x - 1 - startX >= minRun) {
          segments.push({
            x1: startX / pixelsPerMm,
            y1: y / pixelsPerMm,
            x2: (x - 1) / pixelsPerMm,
            y2: y / pixelsPerMm,
          });
        }
        startX = -1;
      }
    }
  }

  // Vertical runs
  for (let x = 0; x < width; x++) {
    let startY = -1;
    for (let y = 0; y <= height; y++) {
      const on = y < height && thinned[y * width + x]! > 0;
      if (on && startY === -1) {
        startY = y;
      } else if (!on && startY !== -1) {
        if (y - 1 - startY >= minRun) {
          segments.push({
            x1: x / pixelsPerMm,
            y1: startY / pixelsPerMm,
            x2: x / pixelsPerMm,
            y2: (y - 1) / pixelsPerMm,
          });
        }
        startY = -1;
      }
    }
  }

  return segments;
}
