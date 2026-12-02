'use client';

import { Circle, Layer, Line } from 'react-konva';

interface ScaleCalibratorProps {
  points: Array<{ x: number; y: number }>;
  viewportScale: number;
}

export function ScaleCalibrator({ points, viewportScale }: ScaleCalibratorProps) {
  if (points.length === 0) return null;
  const invScale = 1 / viewportScale;

  return (
    <Layer listening={false}>
      {points.length === 2 && (
        <Line
          points={[points[0]!.x, points[0]!.y, points[1]!.x, points[1]!.y]}
          stroke="#f59e0b"
          strokeWidth={2.5 * invScale}
          dash={[8 * invScale, 6 * invScale]}
        />
      )}
      {points.map((pt, i) => (
        <Circle
          key={i}
          x={pt.x}
          y={pt.y}
          radius={6 * invScale}
          fill="#f59e0b"
          stroke="#0f172a"
          strokeWidth={2 * invScale}
        />
      ))}
    </Layer>
  );
}
