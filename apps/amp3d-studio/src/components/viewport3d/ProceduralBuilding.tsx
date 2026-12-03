'use client';

import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { OpenSchemDocument, OpenSchemWall } from '@openschem/schema';
import { useStudioStore } from '@/store/useStudioStore';
import {
  buildFloorSlabGeometry,
  buildWallCsgGeometry,
  computeWallCornerExtensions,
  FLOOR_MATERIAL_COLORS,
  MM_TO_M,
} from '@/lib/buildingGeometry';

interface ProceduralBuildingProps {
  buildingRef?: React.RefObject<THREE.Group | null>;
}

function WallMesh({
  wall,
  doc,
  cameraMode,
}: {
  wall: OpenSchemWall;
  doc: OpenSchemDocument;
  cameraMode: 'dollhouse' | 'first_person';
}) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const selection = useStudioStore((s) => s.selection);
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

    const nx = -dz / lengthM;
    const nz = dx / lengthM;

    const { startExtM, endExtM } = computeWallCornerExtensions(doc, wall);
    const geometry = buildWallCsgGeometry(
      wall,
      lengthM,
      heightM,
      thicknessM,
      startExtM,
      endExtM
    );
    return { lengthM, heightM, thicknessM, midX, midZ, rotY, nx, nz, geometry };
  }, [a, b, wall, doc]);

  // Dollhouse dynamic wall cutaway
  useFrame(({ camera }) => {
    if (!meshRef.current || !wallData) return;
    if (cameraMode === 'first_person') {
      meshRef.current.scale.y = 1;
      meshRef.current.position.y = wallData.heightM / 2;
      return;
    }
    const camToWallX = wallData.midX - camera.position.x;
    const camToWallZ = wallData.midZ - camera.position.z;
    const len = Math.hypot(camToWallX, camToWallZ) || 1;
    const dot = (wallData.nx * camToWallX + wallData.nz * camToWallZ) / len;
    const distFromOrigin = Math.hypot(wallData.midX, wallData.midZ);
    const shouldCutaway = dot > 0.35 && distFromOrigin > 1.5 && camera.position.y > 1.2;
    const targetScaleY = shouldCutaway ? 0.3 / wallData.heightM : 1;
    meshRef.current.scale.y = THREE.MathUtils.lerp(meshRef.current.scale.y, targetScaleY, 0.15);
    meshRef.current.position.y = (wallData.heightM * meshRef.current.scale.y) / 2;
  });

  if (!wallData) return null;
  const isSelected = selection?.kind === 'wall' && selection.id === wall.id;
  const frameDepth = wallData.thicknessM + 0.02;
  const jambW = 0.045;

  return (
    <group
      ref={groupRef}
      position={[wallData.midX, 0, wallData.midZ]}
      rotation={[0, wallData.rotY, 0]}
    >
      <mesh
        ref={meshRef}
        name={`wall_${wall.id}`}
        geometry={wallData.geometry}
        position={[0, wallData.heightM / 2, 0]}
        castShadow
        receiveShadow
        onClick={(e) => {
          e.stopPropagation();
          setSelection({ kind: 'wall', id: wall.id });
        }}
      >
        <meshStandardMaterial
          color={isSelected ? '#38bdf8' : '#e2e8f0'}
          roughness={0.75}
          metalness={0.05}
        />
      </mesh>

      {/* Procedural door frames, swinging door leaves, and window frames + glazing */}
      {wall.openings.map((op) => {
        const opW = op.widthMm * MM_TO_M;
        const opH = op.heightMm * MM_TO_M;
        const sillM = op.sillHeightMm * MM_TO_M;
        const offsetM = op.offsetMm * MM_TO_M;
        const xStart = -wallData.lengthM / 2 + offsetM;
        const xCenter = xStart + opW / 2;
        const isDoor =
          op.type === 'door' || op.type === 'double_door' || op.type === 'sliding_door';

        if (isDoor) {
          const swing = op.swingDirection ?? 'in-left';
          const isRight = swing === 'in-right' || swing === 'out-right';
          const isOut = swing === 'out-left' || swing === 'out-right';
          const hingeX = isRight ? xStart + opW - jambW : xStart + jambW;
          const hingeZ = isOut ? -wallData.thicknessM / 2 : wallData.thicknessM / 2;
          const leafW = Math.max(0.2, opW - jambW * 2);
          const leafAngle = isRight
            ? isOut
              ? -Math.PI / 6
              : Math.PI / 6
            : isOut
              ? Math.PI / 6
              : -Math.PI / 6;

          return (
            <group key={op.id}>
              {/* Left & right jambs + top header */}
              <mesh position={[xStart + jambW / 2, opH / 2, 0]} castShadow>
                <boxGeometry args={[jambW, opH, frameDepth]} />
                <meshStandardMaterial color="#78350f" roughness={0.65} />
              </mesh>
              <mesh position={[xStart + opW - jambW / 2, opH / 2, 0]} castShadow>
                <boxGeometry args={[jambW, opH, frameDepth]} />
                <meshStandardMaterial color="#78350f" roughness={0.65} />
              </mesh>
              <mesh position={[xCenter, opH - jambW / 2, 0]} castShadow>
                <boxGeometry args={[opW, jambW, frameDepth]} />
                <meshStandardMaterial color="#78350f" roughness={0.65} />
              </mesh>

              {/* Swinging door leaf angled 30° */}
              <group position={[hingeX, (opH - jambW) / 2, hingeZ]} rotation={[0, leafAngle, 0]}>
                <mesh position={[isRight ? -leafW / 2 : leafW / 2, 0, 0]} castShadow>
                  <boxGeometry args={[leafW, opH - jambW, 0.04]} />
                  <meshStandardMaterial color="#b45309" roughness={0.55} />
                </mesh>
              </group>
            </group>
          );
        }

        if (op.type === 'window') {
          const winY = sillM + opH / 2;
          return (
            <group key={op.id}>
              {/* Window perimeter frame */}
              <mesh position={[xCenter, sillM + jambW / 2, 0]}>
                <boxGeometry args={[opW, jambW, frameDepth]} />
                <meshStandardMaterial color="#475569" roughness={0.5} />
              </mesh>
              <mesh position={[xCenter, sillM + opH - jambW / 2, 0]}>
                <boxGeometry args={[opW, jambW, frameDepth]} />
                <meshStandardMaterial color="#475569" roughness={0.5} />
              </mesh>
              <mesh position={[xStart + jambW / 2, winY, 0]}>
                <boxGeometry args={[jambW, opH, frameDepth]} />
                <meshStandardMaterial color="#475569" roughness={0.5} />
              </mesh>
              <mesh position={[xStart + opW - jambW / 2, winY, 0]}>
                <boxGeometry args={[jambW, opH, frameDepth]} />
                <meshStandardMaterial color="#475569" roughness={0.5} />
              </mesh>
              {/* Glass pane */}
              <mesh position={[xCenter, winY, 0]}>
                <boxGeometry args={[Math.max(0.1, opW - jambW * 2), Math.max(0.1, opH - jambW * 2), 0.02]} />
                <meshPhysicalMaterial
                  color="#7dd3fc"
                  transparent
                  opacity={0.35}
                  roughness={0.1}
                  metalness={0.1}
                />
              </mesh>
            </group>
          );
        }
        return null;
      })}
    </group>
  );
}

function FloorSlabMesh({
  roomId,
  nodeIds,
  floorMaterial,
  doc,
}: {
  roomId: string;
  nodeIds: string[];
  floorMaterial: string;
  doc: OpenSchemDocument;
}) {
  const geometry = useMemo(() => buildFloorSlabGeometry(nodeIds, doc), [nodeIds, doc]);
  if (!geometry) return null;

  const color = FLOOR_MATERIAL_COLORS[floorMaterial] ?? '#334155';

  return (
    <mesh name={`room_${roomId}`} geometry={geometry} receiveShadow>
      <meshStandardMaterial color={color} roughness={0.85} side={THREE.DoubleSide} />
    </mesh>
  );
}

export function ProceduralBuilding({ buildingRef }: ProceduralBuildingProps) {
  const doc = useStudioStore((s) => s.document);
  const cameraMode = useStudioStore((s) => s.cameraMode);

  return (
    <group ref={buildingRef} name="OpenSchemBuilding">
      {Object.values(doc.walls).map((wall) => (
        <WallMesh key={wall.id} wall={wall} doc={doc} cameraMode={cameraMode} />
      ))}
      {Object.values(doc.rooms).map((room) => (
        <FloorSlabMesh
          key={room.id}
          roomId={room.id}
          nodeIds={room.nodeIds}
          floorMaterial={room.floorMaterial}
          doc={doc}
        />
      ))}
    </group>
  );
}
