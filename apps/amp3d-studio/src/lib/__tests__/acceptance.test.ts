import { beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createEmptyDocument } from '@openschem/schema';
import { applyTwoPointScale, buildGraphFromSegments, extractRoomPolygons } from '@openschem/core';
import { PlanAdapter } from '@openschem/adapter-plan';
import { buildBuildingGroup } from '../buildingGeometry';

beforeAll(() => {
  if (typeof globalThis.FileReader === 'undefined') {
    class NodeFileReader {
      result: string | ArrayBuffer | null = null;
      onloadend: (() => void) | null = null;
      readAsArrayBuffer(blob: Blob) {
        void blob.arrayBuffer().then((buf) => {
          this.result = buf;
          this.onloadend?.();
        });
      }
      readAsDataURL(blob: Blob) {
        void blob.arrayBuffer().then((buf) => {
          const b64 = Buffer.from(buf).toString('base64');
          this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
          this.onloadend?.();
        });
      }
    }
    (globalThis as unknown as { FileReader: unknown }).FileReader = NodeFileReader;
  }
});

interface GltfJson {
  accessors?: Array<{ type: string; count: number; min?: number[]; max?: number[] }>;
  meshes?: Array<{ name?: string; primitives: Array<{ attributes: { POSITION?: number } }> }>;
}

/**
 * Exports a Three.js scene to binary `.glb` via `GLTFExporter` and parses the embedded
 * GLB JSON chunk so we verify real binary `.glb` serialization end-to-end.
 */
function exportGlbAndParseJson(root: THREE.Object3D): Promise<{ glb: ArrayBuffer; json: GltfJson }> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      root,
      (result) => {
        const glb = result as ArrayBuffer;
        const view = new DataView(glb);
        // GLB magic 'glTF' = 0x46546C67 (little-endian)
        expect(view.getUint32(0, true)).toBe(0x46546c67);
        const jsonChunkLen = view.getUint32(12, true);
        const jsonBytes = new Uint8Array(glb, 20, jsonChunkLen);
        const json = JSON.parse(new TextDecoder().decode(jsonBytes)) as GltfJson;
        resolve({ glb, json });
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

describe('Section 8 Acceptance Criteria', () => {
  it('Metric Round-Trip Accuracy: calibrated 5000 mm wall exports to 5.000 ± 0.001 m in glTF', async () => {
    const rawDoc = buildGraphFromSegments([{ x1: 0, y1: 0, x2: 1234, y2: 0 }]);
    const calibrated = applyTwoPointScale(rawDoc, { x: 0, y: 0 }, { x: 1234, y: 0 }, 5000);

    const group = buildBuildingGroup(calibrated);
    group.updateMatrixWorld(true);

    // 1. Verify Three.js world bounding box X-span is 5.000 ± 0.001 m
    const box = new THREE.Box3().setFromObject(group);
    const size = new THREE.Vector3();
    box.getSize(size);
    expect(Math.abs(size.x - 5.0)).toBeLessThanOrEqual(0.001);

    // 2. Verify binary GLB export accessor bounds match 5.000 ± 0.001 m
    const { glb, json: gltf } = await exportGlbAndParseJson(group);
    expect(glb.byteLength).toBeGreaterThan(20);
    expect(gltf.meshes?.length).toBe(1);
    const posAccessorIdx = gltf.meshes![0]!.primitives[0]!.attributes.POSITION!;
    const posAccessor = gltf.accessors![posAccessorIdx]!;
    expect(posAccessor.min).toBeDefined();
    expect(posAccessor.max).toBeDefined();
    const exportedSpanX = posAccessor.max![0]! - posAccessor.min![0]!;
    expect(Math.abs(exportedSpanX - 5.0)).toBeLessThanOrEqual(0.001);
  });

  it('CSG Manifold Integrity: multi-room plan with doors & windows exports without drawRange truncation', async () => {
    const doc = createEmptyDocument({
      nodes: {
        n1: { id: 'n1', x: 0, y: 0, locked: false },
        n2: { id: 'n2', x: 4000, y: 0, locked: false },
        n3: { id: 'n3', x: 4000, y: 3000, locked: false },
        n4: { id: 'n4', x: 0, y: 3000, locked: false },
      },
      walls: {
        w1: {
          id: 'w1',
          startNodeId: 'n1',
          endNodeId: 'n2',
          thicknessMm: 150,
          heightMm: 2743,
          openings: [
            {
              id: 'door1',
              type: 'door',
              offsetMm: 1000,
              widthMm: 914,
              heightMm: 2134,
              sillHeightMm: 0,
              swingDirection: 'in-left',
            },
          ],
        },
        w2: {
          id: 'w2',
          startNodeId: 'n2',
          endNodeId: 'n3',
          thicknessMm: 150,
          heightMm: 2743,
          openings: [
            {
              id: 'win1',
              type: 'window',
              offsetMm: 800,
              widthMm: 1200,
              heightMm: 1200,
              sillHeightMm: 900,
            },
          ],
        },
        w3: {
          id: 'w3',
          startNodeId: 'n3',
          endNodeId: 'n4',
          thicknessMm: 150,
          heightMm: 2743,
          openings: [],
        },
        w4: {
          id: 'w4',
          startNodeId: 'n4',
          endNodeId: 'n1',
          thicknessMm: 150,
          heightMm: 2743,
          openings: [],
        },
      },
    });
    doc.rooms = extractRoomPolygons(doc);

    const group = buildBuildingGroup(doc);

    // Verify drawRange & groups cleared on every CSG wall mesh
    let wallMeshesChecked = 0;
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.name.startsWith('wall_')) {
        wallMeshesChecked++;
        expect(obj.geometry.groups).toHaveLength(0);
        expect(obj.geometry.drawRange.count).toBe(Infinity);
        expect(obj.geometry.attributes.position!.count).toBeGreaterThan(0);
      }
    });
    expect(wallMeshesChecked).toBe(4);

    // Export through GLTFExporter (.glb) and verify every mesh has valid triangles
    const { glb, json: gltf } = await exportGlbAndParseJson(group);
    expect(glb.byteLength).toBeGreaterThan(20);
    expect(gltf.meshes?.length).toBe(5); // 4 walls + 1 room floor slab
    for (const mesh of gltf.meshes!) {
      for (const prim of mesh.primitives) {
        const posIdx = prim.attributes.POSITION;
        expect(posIdx).toBeDefined();
        const acc = gltf.accessors![posIdx!]!;
        expect(acc.count).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('Zero Network Inference: offline floor plan ingestion succeeds with fetch blocked', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new Error('ERR_INTERNET_DISCONNECTED'));

    try {
      const width = 100;
      const height = 100;
      const data = new Uint8ClampedArray(width * height * 4).fill(255);
      const setBlack = (x: number, y: number) => {
        const i = (y * width + x) * 4;
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 255;
      };
      for (let x = 15; x <= 85; x++) {
        setBlack(x, 15);
        setBlack(x, 85);
      }
      for (let y = 15; y <= 85; y++) {
        setBlack(15, y);
        setBlack(85, y);
      }

      const adapter = new PlanAdapter();
      const result = await adapter.ingest({
        imageData: { width, height, data },
        modelUrl: '/models/cubicasa5k.onnx',
      });

      expect(Object.keys(result.document.walls).length).toBeGreaterThanOrEqual(4);
      expect(Object.keys(result.document.rooms).length).toBeGreaterThanOrEqual(1);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
