'use client';

import { useCallback, useEffect, useState } from 'react';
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
  const [laserPoints, setLaserPoints] = useState<THREE.Vector3[]>([]);

  const handleLaserHit = useCallback((hit: THREE.Vector3) => {
    setLaserPoints((prev) => (prev.length >= 2 ? [hit] : [...prev, hit]));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLaserPoints([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      className={`relative h-full w-full bg-[#090d14] ${
        activeTool === 'laser_measure' ? 'cursor-crosshair' : ''
      }`}
    >
      <Canvas
        shadows
        camera={{ position: [8.5, 9.5, 11], fov: 45, near: 0.05, far: 150 }}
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

        <ProceduralBuilding buildingRef={buildingRef} onLaserHit={handleLaserHit} />
        <GhostPointCloud />
        <LaserMeasure3D
          points={laserPoints}
          onAddPoint={handleLaserHit}
          onClear={() => setLaserPoints([])}
        />
        <CameraRig />
      </Canvas>

      {/* 3D HUD */}
      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
        <div className="rounded bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-400 backdrop-blur">
          {cameraMode === 'dollhouse'
            ? '3D Dollhouse • Drag: Orbit • Scroll: Zoom • Auto-cutaway active'
            : '3D First-Person • Click viewport to lock cursor • WASD: Walk • Esc: Unlock'}
          {activeTool === 'laser_measure' ? ' • Laser Measure: Click 2 points on walls or floor' : ''}
        </div>
        {laserPoints.length > 0 && (
          <button
            onClick={() => setLaserPoints([])}
            className="pointer-events-auto rounded border border-amber-500/40 bg-slate-900/90 px-2 py-1 text-[11px] text-amber-300 hover:bg-slate-800"
          >
            Clear Measure
          </button>
        )}
      </div>
    </div>
  );
}
