/**
 * Back-projects a relative depth/disparity map and RGBA image into a pseudo-metric
 * Float32Array point cloud with stride 6: [xMm, yMm, zMm, r, g, b] (RGB in [0, 1]).
 */
export function backprojectDepthToPointCloud(
  rgbImage: { width: number; height: number; data: Uint8ClampedArray },
  depthMap: { width: number; height: number; data: Float32Array },
  horizontalFovDeg = 65,
  stride = 4
): Float32Array {
  const w = depthMap.width;
  const h = depthMap.height;
  const fovRad = (horizontalFovDeg * Math.PI) / 180;
  const fx = w / (2 * Math.tan(fovRad / 2));
  const fy = fx;
  const cx = w / 2;
  const cy = h / 2;

  // Compute median disparity to scale median room depth to ~3500 mm
  const samples: number[] = [];
  for (let i = 0; i < depthMap.data.length; i += 16) {
    const v = depthMap.data[i]!;
    if (v > 1e-3) samples.push(v);
  }
  samples.sort((a, b) => a - b);
  const medianDisp = samples.length > 0 ? samples[Math.floor(samples.length / 2)]! : 128;
  const scaleFactor = 3500 * medianDisp;

  const cols = Math.ceil(w / stride);
  const rows = Math.ceil(h / stride);
  const out = new Float32Array(cols * rows * 6);
  let ptr = 0;

  for (let v = 0; v < h; v += stride) {
    const rgbY = Math.min(rgbImage.height - 1, Math.floor((v / h) * rgbImage.height));
    for (let u = 0; u < w; u += stride) {
      const disp = Math.max(1e-3, depthMap.data[v * w + u]!);
      const zMm = Math.min(15000, Math.max(300, scaleFactor / disp));
      const xMm = ((u - cx) * zMm) / fx;
      const yMm = -((v - cy) * zMm) / fy; // +Y up

      const rgbX = Math.min(rgbImage.width - 1, Math.floor((u / w) * rgbImage.width));
      const rgbIdx = (rgbY * rgbImage.width + rgbX) * 4;

      out[ptr++] = xMm;
      out[ptr++] = yMm;
      out[ptr++] = zMm;
      out[ptr++] = rgbImage.data[rgbIdx]! / 255;
      out[ptr++] = rgbImage.data[rgbIdx + 1]! / 255;
      out[ptr++] = rgbImage.data[rgbIdx + 2]! / 255;
    }
  }

  return out.subarray(0, ptr);
}
