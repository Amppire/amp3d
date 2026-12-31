'use client';

import * as THREE from 'three';
import { Html, Line } from '@react-three/drei';
import { type ThreeEvent } from '@react-three/fiber';
import { formatLength } from '@openschem/schema';
import { useStudioStore } from '@/store/useStudioStore';

interface LaserMeasure3DProps {
  points: THREE.Vector3[];
  onAddPoint: (pt: THREE.Vector3) => void;
  onClear: () => void;
}

export function LaserMeasure3D({ points, onAddPoint, onClear }: LaserMeasure3DProps) {
  const activeTool = useStudioStore((s) => s.activeTool);
  const displayUnit = useStudioStore((s) => s.document.displayUnit);

  if (activeTool !== 'laser_measure' && points.length === 0) {
    return null;
  }

  const handlePointerClick = (e: ThreeEvent<MouseEvent>) => {
    if (activeTool !== 'laser_measure') return;
    e.stopPropagation();
    onAddPoint(e.point.clone());
  };

  const p1 = points[0];
  const p2 = points[1];
  const distMm = p1 && p2 ? p1.distanceTo(p2) * 1000 : 0;
  const dxMm = p1 && p2 ? Math.abs(p2.x - p1.x) * 1000 : 0;
  const dyMm = p1 && p2 ? Math.abs(p2.y - p1.y) * 1000 : 0;
  const dzMm = p1 && p2 ? Math.abs(p2.z - p1.z) * 1000 : 0;
  const mid = p1 && p2 ? p1.clone().add(p2).multiplyScalar(0.5) : null;

  return (
    <group onClick={handlePointerClick}>
      {/* Transparent ground plane catch for clicking floor points */}
      {activeTool === 'laser_measure' && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
          <planeGeometry args={[100, 100]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}

      {points.map((pt, i) => (
        <mesh key={i} position={pt}>
          <sphereGeometry args={[0.06, 16, 16]} />
          <meshBasicMaterial color="#f59e0b" />
        </mesh>
      ))}

      {p1 && p2 && mid && (
        <>
          <Line points={[p1, p2]} color="#f59e0b" lineWidth={2.5} />
          <Html position={mid} center>
            <div className="flex items-start gap-2 whitespace-nowrap rounded-md border border-amber-500/60 bg-slate-950/95 px-2.5 py-1.5 font-mono text-[11px] text-amber-300 shadow-lg">
              <div>
                <div className="font-bold">3D: {formatLength(distMm, displayUnit)}</div>
                <div className="text-[10px] text-slate-400">
                  ΔX {formatLength(dxMm, displayUnit)} • ΔY {formatLength(dyMm, displayUnit)} • ΔZ{' '}
                  {formatLength(dzMm, displayUnit)}
                </div>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onClear();
                }}
                aria-label="Clear measurement"
                title="Clear measurement"
                className="rounded px-1 text-[10px] text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                ×
              </button>
            </div>
          </Html>
        </>
      )}
    </group>
  );
}
