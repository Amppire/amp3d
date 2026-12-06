'use client';

import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import earcut from 'earcut';
import type { OpenSchemDocument, OpenSchemWall } from '@openschem/schema';
import { useStudioStore } from '@/store/useStudioStore';

const MM_TO_M = 0.001;

interface ProceduralBuildingProps {
  buildingRef?: React.RefObject<THREE.Group | null>;
  onLaserHit?: (point: THREE.Vector3) => void;
}

function buildWallCsgGeometry(
  wall: OpenSchemWall,
  lengthM: number,
  heightM: number,
  thicknessM: number
): THREE.BufferGeometry {
  const baseGeo = new THREE.BoxGeometry(lengthM, heightM, thicknessM);
  if (wall.openings.length === 0) {
    return baseGeo;
  }

  const evaluator = new Evaluator();
  let currentBrush = new Brush(baseGeo);
  currentBrush.updateMatrixWorld();

  for (const op of wall.openings) {
    const opW = op.widthMm * MM_TO_M;
    const opH = op.heightMm * MM_TO_M;
    const sillM = op.sillHeightMm * MM_TO_M;
    const offsetM = op.offsetMm * MM_TO_M;

    const cutterGeo = new THREE.BoxGeometry(opW, opH, thicknessM + 0.08);
    const cutter = new Brush(cutterGeo);
    // BoxGeometry is centered at (0,0,0), wall extends [-lengthM/2, +lengthM/2] in X and [-heightM/2, +heightM/2] in Y
    cutter.position.set(
      -lengthM / 2 + offsetM + opW / 2,
      -heightM / 2 + sillM + opH / 2,
      0
    );
    cutter.updateMatrixWorld();

    const result = evaluator.evaluate(currentBrush, cutter, SUBTRACTION);
    currentBrush.geometry.dispose();
    cutterGeo.dispose();
    currentBrush = result;
  }

  const outGeo = currentBrush.geometry.clone();
  currentBrush.geometry.dispose();
  // Clear drawRange and groups so GLTFExporter serializes all manifold triangles cleanly
  outGeo.clearGroups();
  outGeo.setDrawRange(0, Infinity);
  outGeo.computeVertexNormals();
  return outGeo;
}

function WallMesh({
  wall,
  doc,
  cameraMode,
  onLaserHit,
}: {
  wall: OpenSchemWall;
  doc: OpenSchemDocument;
  cameraMode: 'dollhouse' | 'first_person';
  onLaserHit?: (point: THREE.Vector3) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const openingsRef = useRef<THREE.Group>(null);
  const selection = useStudioStore((s) => s.selection);
  const activeTool = useStudioStore((s) => s.activeTool);
  const setSelection = useStudioStore((s) => s.setSelection);

  const a = doc.nodes[wall.startNodeId];
  const b = doc.nodes[wall.endNodeId];

  const wallData = useMemo(() => {
    if (!a || !b) return null;
    const dx = (b.x - a.x) * MM_TO_M;
    const dz = (b.y - a.y) * MM_TO_M;
    const lengthM = Math.hypot(dx, dz);
    if (lengthM < 0.02) return null;

    const heightM = wall.heightMm * MM_TO_M;
    const thicknessM = wall.thicknessMm * MM_TO_M;
    const midX = ((a.x + b.x) / 2) * MM_TO_M;
    const midZ = ((a.y + b.y) / 2) * MM_TO_M;
    const rotY = -Math.atan2(dz, dx);

    // Outward-ish normal in XZ (perpendicular to wall)
    const nx = -dz / lengthM;
    const nz = dx / lengthM;

    const geometry = buildWallCsgGeometry(wall, lengthM, heightM, thicknessM);
    return { lengthM, heightM, thicknessM, midX, midZ, rotY, nx, nz, geometry };
  }, [a, b, wall]);

  useEffect(() => {
    return () => {
      wallData?.geometry.dispose();
    };
  }, [wallData]);

  // Dollhouse dynamic wall cutaway
  useFrame(({ camera }) => {
    if (!meshRef.current || !wallData) return;
    if (cameraMode === 'first_person') {
      meshRef.current.scale.y = 1;
      meshRef.current.position.y = wallData.heightM / 2;
      if (openingsRef.current) openingsRef.current.visible = true;
      return;
    }
    const camToWallX = wallData.midX - camera.position.x;
    const camToWallZ = wallData.midZ - camera.position.z;
    const len = Math.hypot(camToWallX, camToWallZ) || 1;
    const dot = (wallData.nx * camToWallX + wallData.nz * camToWallZ) / len;
    // Lower front-facing exterior walls to 300mm stub height when looking from outside
    const distFromOrigin = Math.hypot(wallData.midX, wallData.midZ);
    const shouldCutaway = dot > 0.35 && distFromOrigin > 1.5 && camera.position.y > 1.2;
    const targetScaleY = shouldCutaway ? 0.3 / wallData.heightM : 1;
    meshRef.current.scale.y = THREE.MathUtils.lerp(meshRef.current.scale.y, targetScaleY, 0.15);
    meshRef.current.position.y = (wallData.heightM * meshRef.current.scale.y) / 2;
    if (openingsRef.current) {
      openingsRef.current.visible = meshRef.current.scale.y > 0.55;
    }
  });

  if (!wallData) return null;
  const isSelected = selection?.kind === 'wall' && selection.id === wall.id;

  return (
    <group
      ref={groupRef}
      position={[wallData.midX, 0, wallData.midZ]}
      rotation={[0, wallData.rotY, 0]}
    >
      <mesh
        ref={meshRef}
        geometry={wallData.geometry}
        position={[0, wallData.heightM / 2, 0]}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          if (activeTool === 'laser_measure' && onLaserHit) {
            onLaserHit(e.point.clone());
            return;
          }
          setSelection({ kind: 'wall', id: wall.id });
        }}
      >
        <meshStandardMaterial
          color={isSelected ? '#38bdf8' : '#e2e8f0'}
          roughness={0.75}
          metalness={0.05}
        />
      </mesh>

      {/* Procedural door leaves & window glazing (hidden when wall is cut away) */}
      <group ref={openingsRef}>
        {wall.openings.map((op) => {
          const opW = op.widthMm * MM_TO_M;
          const opH = op.heightMm * MM_TO_M;
          const sillM = op.sillHeightMm * MM_TO_M;
          const offsetM = op.offsetMm * MM_TO_M;
          const xCenter = -wallData.lengthM / 2 + offsetM + opW / 2;
          const isDoor = op.type === 'door' || op.type === 'double_door' || op.type === 'sliding_door';

          if (isDoor) {
            // Swinging door leaf angled 30°
            return (
              <group
                key={op.id}
                position={[-wallData.lengthM / 2 + offsetM, opH / 2, wallData.thicknessM / 2]}
                rotation={[0, -Math.PI / 6, 0]}
              >
                <mesh position={[opW / 2, 0, 0]} castShadow>
                  <boxGeometry args={[opW, opH, 0.04]} />
                  <meshStandardMaterial color="#b45309" roughness={0.6} />
                </mesh>
              </group>
            );
          }

          if (op.type === 'window') {
            return (
              <mesh key={op.id} position={[xCenter, sillM + opH / 2, 0]}>
                <boxGeometry args={[opW, opH, 0.02]} />
                <meshPhysicalMaterial
                  color="#7dd3fc"
                  transparent
                  opacity={0.35}
                  roughness={0.1}
                  metalness={0.1}
                />
              </mesh>
            );
          }
          return null;
        })}
      </group>
    </group>
  );
}

function FloorSlabMesh({
  nodeIds,
  doc,
}: {
  nodeIds: string[];
  doc: OpenSchemDocument;
}) {
  const geometry = useMemo(() => {
    const pts = nodeIds
      .map((id) => doc.nodes[id])
      .filter((n): n is NonNullable<typeof n> => Boolean(n));
    if (pts.length < 3) return null;

    const coords: number[] = [];
    for (const p of pts) {
      coords.push(p.x * MM_TO_M, p.y * MM_TO_M);
    }
    const indices = earcut(coords);
    if (indices.length === 0) return null;

    const positions = new Float32Array(pts.length * 3);
    const normals = new Float32Array(pts.length * 3);
    for (let i = 0; i < pts.length; i++) {
      positions[i * 3] = pts[i]!.x * MM_TO_M;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = pts[i]!.y * MM_TO_M;
      normals[i * 3] = 0;
      normals[i * 3 + 1] = 1;
      normals[i * 3 + 2] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setIndex(indices);
    return geo;
  }, [nodeIds, doc.nodes]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  if (!geometry) return null;

  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial color="#334155" roughness={0.85} side={THREE.DoubleSide} />
    </mesh>
  );
}

export function ProceduralBuilding({ buildingRef, onLaserHit }: ProceduralBuildingProps) {
  const doc = useStudioStore((s) => s.document);
  const cameraMode = useStudioStore((s) => s.cameraMode);

  return (
    <group ref={buildingRef} name="OpenSchemBuilding">
      {Object.values(doc.walls).map((wall) => (
        <WallMesh
          key={wall.id}
          wall={wall}
          doc={doc}
          cameraMode={cameraMode}
          onLaserHit={onLaserHit}
        />
      ))}
      {Object.values(doc.rooms).map((room) => (
        <FloorSlabMesh key={room.id} nodeIds={room.nodeIds} doc={doc} />
      ))}
    </group>
  );
}
