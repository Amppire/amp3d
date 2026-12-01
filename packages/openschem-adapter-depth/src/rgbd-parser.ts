export interface RgbdFrame {
  width: number;
  height: number;
  /** 16-bit depth in millimeters */
  depthMm: Uint16Array;
  /** Optional RGBA bytes (width * height * 4) */
  rgb?: Uint8ClampedArray;
  /** Camera intrinsics [fx, fy, cx, cy] */
  intrinsics: [number, number, number, number];
  /** Row-major 4x4 world <- camera transform matrix (translation in meters or mm) */
  poseMatrix4x4: number[];
  /** Whether pose translation is in meters (default true for ARKit/ARCore) */
  poseTranslationInMeters?: boolean;
}

export interface RgbdBundleInput {
  frames: RgbdFrame[];
  floorYmm?: number;
  pointCloudBinaryKey?: string;
}

/**
 * Unprojects ARKit / ARCore 16-bit millimeter depth buffers into world-space
 * Float32Array [xMm, yMm, zMm, r, g, b].
 */
export function parseRgbdBundle(bundle: RgbdBundleInput, stride = 2): Float32Array {
  const chunks: number[] = [];

  for (const frame of bundle.frames) {
    const { width, height, depthMm, rgb, intrinsics, poseMatrix4x4 } = frame;
    const [fx, fy, cx, cy] = intrinsics;
    const m = poseMatrix4x4;
    const txScale = frame.poseTranslationInMeters === false ? 1 : 1000;

    for (let v = 0; v < height; v += stride) {
      for (let u = 0; u < width; u += stride) {
        const idx = v * width + u;
        const d = depthMm[idx]!;
        if (d < 200 || d > 12000) continue;

        const xc = ((u - cx) * d) / fx;
        const yc = -((v - cy) * d) / fy;
        const zc = -d; // OpenGL/ARKit camera looks down -Z

        const xw = m[0]! * xc + m[1]! * yc + m[2]! * zc + m[3]! * txScale;
        const yw = m[4]! * xc + m[5]! * yc + m[6]! * zc + m[7]! * txScale;
        const zw = m[8]! * xc + m[9]! * yc + m[10]! * zc + m[11]! * txScale;

        let r = 0.7;
        let g = 0.75;
        let b = 0.85;
        if (rgb) {
          r = rgb[idx * 4]! / 255;
          g = rgb[idx * 4 + 1]! / 255;
          b = rgb[idx * 4 + 2]! / 255;
        }

        chunks.push(xw, yw, zw, r, g, b);
      }
    }
  }

  return new Float32Array(chunks);
}
