'use client';

import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useStudioStore } from '@/store/useStudioStore';

const MM_TO_M = 0.001;

export function GhostPointCloud() {
  const ghostPointCloud = useStudioStore((s) => s.ghostPointCloud);
  const showGhostPointCloud = useStudioStore((s) => s.showGhostPointCloud);

  const geometry = useMemo(() => {
    if (!ghostPointCloud || ghostPointCloud.length < 6) return null;
    const count = Math.floor(ghostPointCloud.length / 6);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = ghostPointCloud[i * 6]! * MM_TO_M;
      positions[i * 3 + 1] = ghostPointCloud[i * 6 + 1]! * MM_TO_M;
      positions[i * 3 + 2] = ghostPointCloud[i * 6 + 2]! * MM_TO_M;
      colors[i * 3] = ghostPointCloud[i * 6 + 3]!;
      colors[i * 3 + 1] = ghostPointCloud[i * 6 + 4]!;
      colors[i * 3 + 2] = ghostPointCloud[i * 6 + 5]!;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [ghostPointCloud]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  if (!showGhostPointCloud || !geometry) return null;

  return (
    <points geometry={geometry}>
      <pointsMaterial size={0.035} vertexColors transparent opacity={0.75} sizeAttenuation />
    </points>
  );
}
