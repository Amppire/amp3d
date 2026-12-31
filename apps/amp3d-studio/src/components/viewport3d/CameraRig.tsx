'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PointerLockControls } from '@react-three/drei';
import { pointToSegmentProjection } from '@openschem/core';
import { useStudioStore } from '@/store/useStudioStore';

const MM_TO_M = 0.001;
const EYE_HEIGHT_M = 1.65; // 1650 mm (5' 5")
const PLAYER_RADIUS_M = 0.25;
const WALK_SPEED_MPS = 3.2;

export function CameraRig() {
  const cameraMode = useStudioStore((s) => s.cameraMode);
  const doc = useStudioStore((s) => s.document);
  const { camera } = useThree();
  const keys = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (cameraMode === 'first_person') {
      camera.position.y = EYE_HEIGHT_M;
    }
  }, [cameraMode, camera]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      keys.current.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => keys.current.delete(e.code);
    const onBlur = () => keys.current.clear();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useFrame((_, delta) => {
    if (cameraMode !== 'first_person') return;

    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();

    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const move = new THREE.Vector3();

    if (keys.current.has('KeyW') || keys.current.has('ArrowUp')) move.add(forward);
    if (keys.current.has('KeyS') || keys.current.has('ArrowDown')) move.sub(forward);
    if (keys.current.has('KeyD') || keys.current.has('ArrowRight')) move.add(right);
    if (keys.current.has('KeyA') || keys.current.has('ArrowLeft')) move.sub(right);

    if (move.lengthSq() === 0) return;
    move.normalize().multiplyScalar(WALK_SPEED_MPS * Math.min(delta, 0.1));

    const nextX = camera.position.x + move.x;
    const nextZ = camera.position.z + move.z;

    // 2D circle-vs-segment wall collision detection (allowing passage through doors >= 700mm)
    let blocked = false;
    for (const wall of Object.values(doc.walls)) {
      const a = doc.nodes[wall.startNodeId];
      const b = doc.nodes[wall.endNodeId];
      if (!a || !b) continue;

      const ax = a.x * MM_TO_M;
      const az = a.y * MM_TO_M;
      const bx = b.x * MM_TO_M;
      const bz = b.y * MM_TO_M;
      const wallLen = Math.hypot(bx - ax, bz - az);
      if (wallLen < 0.05) continue;

      const proj = pointToSegmentProjection(nextX, nextZ, ax, az, bx, bz);
      const minClearance = (wall.thicknessMm * MM_TO_M) / 2 + PLAYER_RADIUS_M;

      if (proj.distance < minClearance) {
        const alongM = proj.t * wallLen;
        const insideDoor = wall.openings.some((op) => {
          const isPassable =
            (op.type === 'door' ||
              op.type === 'double_door' ||
              op.type === 'sliding_door' ||
              op.type === 'archway') &&
            op.widthMm >= 700;
          if (!isPassable) return false;
          const startM = op.offsetMm * MM_TO_M;
          const endM = (op.offsetMm + op.widthMm) * MM_TO_M;
          return alongM >= startM + 0.1 && alongM <= endM - 0.1;
        });

        if (!insideDoor) {
          blocked = true;
          break;
        }
      }
    }

    if (!blocked) {
      camera.position.x = nextX;
      camera.position.z = nextZ;
    }
    camera.position.y = EYE_HEIGHT_M;
  });

  if (cameraMode === 'first_person') {
    return <PointerLockControls />;
  }

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.08}
      maxPolarAngle={Math.PI / 2 - 0.04}
      minDistance={1.5}
      maxDistance={40}
    />
  );
}
