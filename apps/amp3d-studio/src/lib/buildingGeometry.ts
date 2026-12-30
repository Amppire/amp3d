import * as THREE from 'three';
import { Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import earcut from 'earcut';
import type { OpenSchemDocument, OpenSchemWall } from '@openschem/schema';

export const MM_TO_M = 0.001;

export const FLOOR_MATERIAL_COLORS: Record<string, string> = {
  hardwood: '#7c5333',
  tile: '#64748b',
  concrete: '#475569',
  carpet: '#334155',
};

/**
 * Computes half-thickness corner extensions for a wall so corners meet cleanly
 * without triangular gaps at L/T intersections.
 */
export function computeWallCornerExtensions(
  doc: OpenSchemDocument,
  wall: OpenSchemWall
): { startExtM: number; endExtM: number } {
  const startDegree = Object.values(doc.walls).filter(
    (w) => w.startNodeId === wall.startNodeId || w.endNodeId === wall.startNodeId
  ).length;
  const endDegree = Object.values(doc.walls).filter(
    (w) => w.startNodeId === wall.endNodeId || w.endNodeId === wall.endNodeId
  ).length;

  const halfThickM = (wall.thicknessMm * MM_TO_M) / 2;
  return {
    startExtM: startDegree >= 2 ? halfThickM : 0,
    endExtM: endDegree >= 2 ? halfThickM : 0,
  };
}

/**
 * Builds a manifold Three.js BufferGeometry for a wall with optional corner extensions
 * and `three-bvh-csg` boolean subtractions for doors/windows.
 * Clears `groups` and `drawRange` so `GLTFExporter` serializes all triangles cleanly.
 */
export function buildWallCsgGeometry(
  wall: OpenSchemWall,
  lengthM: number,
  heightM: number,
  thicknessM: number,
  startExtM = 0,
  endExtM = 0
): THREE.BufferGeometry {
  const totalLengthM = lengthM + startExtM + endExtM;
  const centerShiftX = (endExtM - startExtM) / 2;

  const baseGeo = new THREE.BoxGeometry(totalLengthM, heightM, thicknessM);
  if (centerShiftX !== 0) {
    baseGeo.translate(centerShiftX, 0, 0);
  }

  if (wall.openings.length === 0) {
    baseGeo.clearGroups();
    baseGeo.setDrawRange(0, Infinity);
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
    // Wall nominal span is [-lengthM/2, +lengthM/2] in X and [-heightM/2, +heightM/2] in Y
    cutter.position.set(
      -lengthM / 2 + offsetM + opW / 2,
      -heightM / 2 + sillM + opH / 2,
      0
    );
    cutter.updateMatrixWorld();

    const result = evaluator.evaluate(currentBrush, cutter, SUBTRACTION);
    currentBrush = result;
  }

  const outGeo = currentBrush.geometry.clone();
  // Clear drawRange and groups so GLTFExporter serializes all manifold triangles cleanly
  outGeo.clearGroups();
  outGeo.setDrawRange(0, Infinity);
  outGeo.computeVertexNormals();
  return outGeo;
}

/**
 * Triangulates a room polygon into a flat Y=0 Three.js BufferGeometry in metric meters.
 */
export function buildFloorSlabGeometry(
  nodeIds: string[],
  doc: OpenSchemDocument
): THREE.BufferGeometry | null {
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
}

/**
 * Builds a complete Three.js Group for an OpenSchemDocument (used for headless export & tests).
 */
export function buildBuildingGroup(doc: OpenSchemDocument): THREE.Group {
  const root = new THREE.Group();
  root.name = 'OpenSchemBuilding';

  for (const wall of Object.values(doc.walls)) {
    const a = doc.nodes[wall.startNodeId];
    const b = doc.nodes[wall.endNodeId];
    if (!a || !b) continue;

    const dx = (b.x - a.x) * MM_TO_M;
    const dz = (b.y - a.y) * MM_TO_M;
    const lengthM = Math.hypot(dx, dz);
    if (lengthM < 0.02) continue;

    const heightM = wall.heightMm * MM_TO_M;
    const thicknessM = wall.thicknessMm * MM_TO_M;
    const midX = ((a.x + b.x) / 2) * MM_TO_M;
    const midZ = ((a.y + b.y) / 2) * MM_TO_M;
    const rotY = -Math.atan2(dz, dx);

    const { startExtM, endExtM } = computeWallCornerExtensions(doc, wall);
    const geo = buildWallCsgGeometry(wall, lengthM, heightM, thicknessM, startExtM, endExtM);
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.75 })
    );
    mesh.name = `wall_${wall.id}`;
    mesh.position.set(midX, heightM / 2, midZ);
    mesh.rotation.y = rotY;
    root.add(mesh);
  }

  for (const room of Object.values(doc.rooms)) {
    const geo = buildFloorSlabGeometry(room.nodeIds, doc);
    if (!geo) continue;
    const color = FLOOR_MATERIAL_COLORS[room.floorMaterial] ?? '#334155';
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide })
    );
    mesh.name = `room_${room.id}`;
    root.add(mesh);
  }

  return root;
}
