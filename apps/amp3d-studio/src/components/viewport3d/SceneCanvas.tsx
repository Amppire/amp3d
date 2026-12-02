'use client';

import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { Environment, Grid } from '@react-three/drei';
import { useStudioStore } from '@/store/useStudioStore';
import { ProceduralBuilding } from './ProceduralBuilding';
import { GhostPointCloud } from './GhostPointCloud';
import { CameraRig } from './CameraRig';
import { LaserMeasure3D } from './LaserMeasure3D';

interface SceneCanvasProps {
  buildingRef: React.RefObject<THREE.Group | null>;
}

export function SceneCanvas({ buildingRef }: SceneCanvasProps) {
  const cameraMode = useStudioStore((s) => s.cameraMode);
  const activeTool = useStudioStore((s) => s.activeTool);

  return (
    <div className="relative h-full w-full bg-[#090d14]">
      <Canvas
        shadows
        camera={{ position: [6, 7, 8], fov: 45, near: 0.05, far: 150 }}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping }}
      >
        <color attach="background" args={['#090d14']} />
        <ambientLight intensity={0.45} />
        <directionalLight
          position={[8, 14, 10]}
          intensity={1.2}
          castShadow
          shadow-mapSize={[2048, 2048]}
        />
        <Environment preset="city" />

        <Grid
          infiniteGrid
          cellSize={0.5}
          sectionSize={2}
          cellColor="#1e293b"
          sectionColor="#334155"
          fadeDistance={35}
        />

        <ProceduralBuilding buildingRef={buildingRef} />
        <GhostPointCloud />
        <LaserMeasure3D />
        <CameraRig />
      </Canvas>

      {/* 3D HUD */}
      <div className="pointer-events-none absolute left-3 top-3 rounded bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-400 backdrop-blur">
        {cameraMode === 'dollhouse'
          ? '3D Dollhouse • Drag: Orbit • Scroll: Zoom • Auto-cutaway active'
          : '3D First-Person • Click viewport to lock cursor • WASD: Walk • Esc: Unlock'}
        {activeTool === 'laser_measure' ? ' • Laser Measure: Click 2 points' : ''}
      </div>
    </div>
  );
}
