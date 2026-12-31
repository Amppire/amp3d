'use client';

import { create } from 'zustand';
import { temporal } from 'zundo';
import type {
  LengthUnit,
  OpenSchemDocument,
  OpenSchemFixture,
  OpenSchemOpening,
  OpenSchemRoom,
  OpenSchemWall,
} from '@openschem/schema';
import { createEmptyDocument } from '@openschem/schema';
import { applyTwoPointScale, extractRoomPolygons } from '@openschem/core';
import {
  deleteProject,
  getLastActiveProjectId,
  getProject,
  listProjects,
  saveProject,
  setLastActiveProjectId,
  type SavedProject,
} from '@/lib/projectStore';
import { deletePointCloud, loadPointCloud, savePointCloud } from '@/lib/pointCloudStore';

function recomputeRoomsPreservingNames(
  doc: OpenSchemDocument,
  prevRooms: Record<string, OpenSchemRoom>
): Record<string, OpenSchemRoom> {
  const nextRooms = extractRoomPolygons(doc);
  const prevList = Object.values(prevRooms);
  const usedPrevIds = new Set<string>();

  for (const room of Object.values(nextRooms)) {
    const nodeSet = new Set(room.nodeIds);
    let bestMatch: OpenSchemRoom | undefined;
    let bestScore = 0;

    for (const prev of prevList) {
      if (usedPrevIds.has(prev.id)) continue;
      let shared = 0;
      for (const nid of prev.nodeIds) {
        if (nodeSet.has(nid)) shared += 1;
      }
      const union = nodeSet.size + prev.nodeIds.length - shared;
      const score = union > 0 ? shared / union : 0;
      if (score > bestScore) {
        bestScore = score;
        bestMatch = prev;
      }
    }

    if (bestMatch && bestScore >= 0.5) {
      usedPrevIds.add(bestMatch.id);
      room.name = bestMatch.name;
    }
  }
  return nextRooms;
}

export type StudioTool =
  | 'select'
  | 'draw_wall'
  | 'add_door'
  | 'add_window'
  | 'calibrate_scale'
  | 'laser_measure';

export type CameraMode = 'dollhouse' | 'first_person';
export type ViewLayout = 'split' | '2d' | '3d';

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

export interface SelectionState {
  kind: 'wall' | 'node' | 'opening' | 'room' | 'fixture';
  id: string;
  parentWallId?: string;
}

function createStarterDocument(): OpenSchemDocument {
  const base = createEmptyDocument({
    id: 'starter_apt',
    name: 'Starter 2-Room Studio',
    displayUnit: 'ft',
    nodes: {
      n1: { id: 'n1', x: -3500, y: -2500, locked: false },
      n2: { id: 'n2', x: 500, y: -2500, locked: false },
      n3: { id: 'n3', x: 3500, y: -2500, locked: false },
      n4: { id: 'n4', x: 3500, y: 2500, locked: false },
      n5: { id: 'n5', x: 500, y: 2500, locked: false },
      n6: { id: 'n6', x: -3500, y: 2500, locked: false },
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
            id: 'op_win_1',
            type: 'window',
            offsetMm: 1200,
            widthMm: 1500,
            heightMm: 1200,
            sillHeightMm: 900,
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
            id: 'op_win_2',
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
        endNodeId: 'n5',
        thicknessMm: 150,
        heightMm: 2743,
        openings: [],
      },
      w5: {
        id: 'w5',
        startNodeId: 'n5',
        endNodeId: 'n6',
        thicknessMm: 150,
        heightMm: 2743,
        openings: [
          {
            id: 'op_door_entry',
            type: 'door',
            offsetMm: 1500,
            widthMm: 914,
            heightMm: 2134,
            sillHeightMm: 0,
            swingDirection: 'in-left',
          },
        ],
      },
      w6: {
        id: 'w6',
        startNodeId: 'n6',
        endNodeId: 'n1',
        thicknessMm: 150,
        heightMm: 2743,
        openings: [],
      },
      w7: {
        id: 'w7',
        startNodeId: 'n2',
        endNodeId: 'n5',
        thicknessMm: 120,
        heightMm: 2743,
        openings: [
          {
            id: 'op_door_interior',
            type: 'door',
            offsetMm: 1800,
            widthMm: 860,
            heightMm: 2134,
            sillHeightMm: 0,
            swingDirection: 'in-right',
          },
        ],
      },
    },
  });

  base.rooms = extractRoomPolygons(base);
  const roomList = Object.values(base.rooms);
  if (roomList[0]) roomList[0].name = 'Living Area';
  if (roomList[1]) roomList[1].name = 'Bedroom';
  return base;
}

export interface StudioState {
  document: OpenSchemDocument;
  activeTool: StudioTool;
  cameraMode: CameraMode;
  viewLayout: ViewLayout;
  selection: SelectionState | null;
  showReference2D: boolean;
  referenceOpacity: number;
  showGhostPointCloud: boolean;
  ghostPointCloud: Float32Array | null;
  importModalOpen: boolean;
  projects: SavedProject[];
  projectsDrawerOpen: boolean;
  fixtureCatalogOpen: boolean;
  saveStatus: 'idle' | 'saving' | 'saved';
  isHydrated: boolean;

  // Actions
  setDocument: (doc: OpenSchemDocument, pointCloud?: Float32Array | null) => void;
  setDisplayUnit: (unit: LengthUnit) => void;
  setActiveTool: (tool: StudioTool) => void;
  setCameraMode: (mode: CameraMode) => void;
  setViewLayout: (layout: ViewLayout) => void;
  setSelection: (selection: SelectionState | null) => void;
  setShowReference2D: (show: boolean) => void;
  setReferenceOpacity: (opacity: number) => void;
  setShowGhostPointCloud: (show: boolean) => void;
  setGhostPointCloud: (pc: Float32Array | null) => void;
  setImportModalOpen: (open: boolean) => void;
  setProjectsDrawerOpen: (open: boolean) => void;
  setFixtureCatalogOpen: (open: boolean) => void;
  addFixture: (fixture: Omit<OpenSchemFixture, 'id'>) => void;
  moveFixture: (fixtureId: string, x: number, y: number) => void;
  updateFixture: (fixtureId: string, patch: Partial<Omit<OpenSchemFixture, 'id'>>) => void;
  deleteFixture: (fixtureId: string) => void;
  hydrateFromStorage: () => Promise<void>;
  persistCurrentDocument: () => Promise<boolean>;
  createNewProject: (template?: 'blank' | 'starter', name?: string) => Promise<void>;
  openProject: (id: string) => Promise<void>;
  duplicateProject: (id: string) => Promise<void>;
  renameProject: (id: string, name: string) => Promise<void>;
  deleteProjectById: (id: string) => Promise<void>;

  moveNode: (nodeId: string, x: number, y: number) => void;
  toggleNodeLock: (nodeId: string) => void;
  addWall: (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    startNodeId?: string,
    endNodeId?: string
  ) => void;
  splitWall: (wallId: string, x: number, y: number) => string | undefined;
  setWallLength: (wallId: string, targetLengthMm: number) => void;
  updateWall: (wallId: string, patch: Partial<Pick<OpenSchemWall, 'thicknessMm' | 'heightMm'>>) => void;
  deleteWall: (wallId: string) => void;
  addOpening: (wallId: string, opening: Omit<OpenSchemOpening, 'id'>) => void;
  updateOpening: (
    wallId: string,
    openingId: string,
    patch: Partial<OpenSchemOpening>
  ) => void;
  deleteOpening: (wallId: string, openingId: string) => void;
  renameRoom: (roomId: string, name: string) => void;
  setRoomMaterial: (roomId: string, floorMaterial: string) => void;
  calibrateScale: (
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    targetDistanceMm: number
  ) => void;
}

export const useStudioStore = create<StudioState>()(
  temporal(
    (set, get) => ({
      document: createStarterDocument(),
      activeTool: 'select',
      cameraMode: 'dollhouse',
      viewLayout: '2d',
      selection: null,
      showReference2D: true,
      referenceOpacity: 0.35,
      showGhostPointCloud: true,
      ghostPointCloud: null,
      importModalOpen: false,
      projects: [],
      projectsDrawerOpen: false,
      fixtureCatalogOpen: false,
      saveStatus: 'idle',
      isHydrated: false,

      setDocument: (doc, pointCloud) =>
        set((state) => ({
          document: { ...doc, rooms: extractRoomPolygons(doc) },
          selection: null,
          ghostPointCloud: pointCloud !== undefined ? pointCloud : state.ghostPointCloud,
        })),

      setDisplayUnit: (unit) =>
        set((state) => ({
          document: { ...state.document, displayUnit: unit },
        })),

      setActiveTool: (activeTool) => set({ activeTool }),
      setCameraMode: (cameraMode) => set({ cameraMode }),
      setViewLayout: (viewLayout) => set({ viewLayout }),
      setSelection: (selection) => set({ selection }),
      setShowReference2D: (showReference2D) => set({ showReference2D }),
      setReferenceOpacity: (referenceOpacity) => set({ referenceOpacity }),
      setShowGhostPointCloud: (showGhostPointCloud) => set({ showGhostPointCloud }),
      setGhostPointCloud: (ghostPointCloud) => set({ ghostPointCloud }),
      setImportModalOpen: (importModalOpen) => set({ importModalOpen }),
      setProjectsDrawerOpen: (projectsDrawerOpen) => set({ projectsDrawerOpen }),
      setFixtureCatalogOpen: (fixtureCatalogOpen) => set({ fixtureCatalogOpen }),

      addFixture: (fixture) =>
        set((state) => {
          const id = nextId('fix');
          const created: OpenSchemFixture = { ...fixture, id };
          return {
            document: {
              ...state.document,
              fixtures: {
                ...(state.document.fixtures ?? {}),
                [id]: created,
              },
            },
            selection: { kind: 'fixture', id },
            activeTool: 'select',
          };
        }),

      moveFixture: (fixtureId, x, y) =>
        set((state) => {
          const existing = state.document.fixtures?.[fixtureId];
          if (!existing) return state;
          return {
            document: {
              ...state.document,
              fixtures: {
                ...state.document.fixtures,
                [fixtureId]: { ...existing, x, y },
              },
            },
          };
        }),

      updateFixture: (fixtureId, patch) =>
        set((state) => {
          const existing = state.document.fixtures?.[fixtureId];
          if (!existing) return state;
          return {
            document: {
              ...state.document,
              fixtures: {
                ...state.document.fixtures,
                [fixtureId]: { ...existing, ...patch },
              },
            },
          };
        }),

      deleteFixture: (fixtureId) =>
        set((state) => {
          const fixtures = { ...(state.document.fixtures ?? {}) };
          if (!fixtures[fixtureId]) return state;
          delete fixtures[fixtureId];
          return {
            document: {
              ...state.document,
              fixtures,
            },
            selection: state.selection?.id === fixtureId ? null : state.selection,
          };
        }),

      hydrateFromStorage: async () => {
        try {
          let projects = await listProjects();
          if (projects.length === 0) {
            const initialDoc = get().document;
            await saveProject(initialDoc);
            setLastActiveProjectId(initialDoc.id);
            projects = await listProjects();
            set({ projects, isHydrated: true, saveStatus: 'saved' });
            return;
          }

          const lastId = getLastActiveProjectId();
          const active =
            (lastId ? projects.find((p) => p.id === lastId) : undefined) ?? projects[0]!;
          let pc: Float32Array | null = null;
          if (active.document.reference?.pointCloudBinaryKey) {
            try {
              pc = await loadPointCloud(active.document.reference.pointCloudBinaryKey);
            } catch {
              pc = null;
            }
          }

          setLastActiveProjectId(active.id);
          set({
            document: active.document,
            ghostPointCloud: pc,
            projects,
            selection: null,
            isHydrated: true,
            saveStatus: 'saved',
          });
          useStudioStore.temporal.getState().clear();
        } catch {
          // Keep isHydrated false so autosave cannot overwrite persisted work with defaults
        }
      },

      persistCurrentDocument: async () => {
        const doc = get().document;
        set({ saveStatus: 'saving' });
        try {
          await saveProject(doc);
          setLastActiveProjectId(doc.id);
          const projects = await listProjects();
          set({ projects, saveStatus: 'saved' });
          return true;
        } catch {
          set({ saveStatus: 'idle' });
          return false;
        }
      },

      createNewProject: async (template = 'blank', name) => {
        const flushed = await get().persistCurrentDocument();
        if (!flushed) return;

        const id = `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const doc =
          template === 'starter'
            ? {
                ...createStarterDocument(),
                id,
                name: name ?? 'Starter 2-Room Studio',
              }
            : createEmptyDocument({
                id,
                name: name ?? 'Untitled Space',
                displayUnit: get().document.displayUnit,
              });

        await saveProject(doc);
        setLastActiveProjectId(doc.id);
        const projects = await listProjects();
        set({
          document: doc,
          ghostPointCloud: null,
          selection: null,
          projects,
          projectsDrawerOpen: false,
          saveStatus: 'saved',
        });
        useStudioStore.temporal.getState().clear();
      },

      openProject: async (id) => {
        const flushed = await get().persistCurrentDocument();
        if (!flushed) return;

        const saved = await getProject(id);
        if (!saved) return;
        let pc: Float32Array | null = null;
        if (saved.document.reference?.pointCloudBinaryKey) {
          try {
            pc = await loadPointCloud(saved.document.reference.pointCloudBinaryKey);
          } catch {
            pc = null;
          }
        }
        setLastActiveProjectId(saved.id);
        set({
          document: saved.document,
          ghostPointCloud: pc,
          selection: null,
          projectsDrawerOpen: false,
          saveStatus: 'saved',
        });
        useStudioStore.temporal.getState().clear();
      },

      duplicateProject: async (id) => {
        const flushed = await get().persistCurrentDocument();
        if (!flushed) return;

        const liveDoc = get().document;
        const saved = liveDoc.id === id ? null : await getProject(id);
        const sourceDoc = liveDoc.id === id ? liveDoc : saved?.document ?? null;
        if (!sourceDoc) return;

        const newId = `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const cloned: OpenSchemDocument = {
          ...structuredClone(sourceDoc),
          id: newId,
          name: `${sourceDoc.name} (Copy)`,
        };

        let copiedCloud: Float32Array | null = null;
        if (cloned.reference?.pointCloudBinaryKey) {
          const sourceKey = cloned.reference.pointCloudBinaryKey;
          const newCloudKey = `pc_${newId}`;
          try {
            const existingCloud =
              liveDoc.id === id && get().ghostPointCloud
                ? get().ghostPointCloud
                : await loadPointCloud(sourceKey);
            if (existingCloud) {
              copiedCloud = existingCloud;
              await savePointCloud(newCloudKey, existingCloud);
              cloned.reference.pointCloudBinaryKey = newCloudKey;
            }
          } catch {
            // Keep existing key if copying fails; deleteProjectById checks shared references
          }
        }

        await saveProject(cloned);
        setLastActiveProjectId(cloned.id);
        const projects = await listProjects();
        set({
          document: cloned,
          ghostPointCloud: copiedCloud,
          selection: null,
          projects,
          saveStatus: 'saved',
        });
        useStudioStore.temporal.getState().clear();
      },

      renameProject: async (id, name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        const state = get();
        set({ saveStatus: 'saving' });
        if (state.document.id === id) {
          const updated = { ...state.document, name: trimmed };
          set({ document: updated });
          await saveProject(updated);
        } else {
          const saved = await getProject(id);
          if (!saved) return;
          await saveProject({ ...saved.document, name: trimmed });
        }
        const projects = await listProjects();
        set({ projects, saveStatus: 'saved' });
      },

      deleteProjectById: async (id) => {
        const saved = await getProject(id);
        const cloudKey = saved?.document.reference?.pointCloudBinaryKey;
        await deleteProject(id);
        let projects = await listProjects();
        if (
          cloudKey &&
          !projects.some((p) => p.document.reference?.pointCloudBinaryKey === cloudKey)
        ) {
          await deletePointCloud(cloudKey);
        }

        if (get().document.id === id) {
          if (projects.length > 0) {
            const next = projects[0]!;
            let pc: Float32Array | null = null;
            if (next.document.reference?.pointCloudBinaryKey) {
              pc = await loadPointCloud(next.document.reference.pointCloudBinaryKey);
            }
            setLastActiveProjectId(next.id);
            set({
              document: next.document,
              ghostPointCloud: pc,
              selection: null,
              projects,
              saveStatus: 'saved',
            });
          } else {
            const fallback = createStarterDocument();
            await saveProject(fallback);
            setLastActiveProjectId(fallback.id);
            projects = await listProjects();
            set({
              document: fallback,
              ghostPointCloud: null,
              selection: null,
              projects,
              saveStatus: 'saved',
            });
          }
          useStudioStore.temporal.getState().clear();
        } else {
          set({ projects });
        }
      },

      moveNode: (nodeId, x, y) =>
        set((state) => {
          const existing = state.document.nodes[nodeId];
          if (!existing || existing.locked) return state;
          const nextDoc: OpenSchemDocument = {
            ...state.document,
            nodes: {
              ...state.document.nodes,
              [nodeId]: { ...existing, x, y },
            },
          };
          nextDoc.rooms = recomputeRoomsPreservingNames(nextDoc, state.document.rooms);
          return { document: nextDoc };
        }),

      toggleNodeLock: (nodeId) =>
        set((state) => {
          const existing = state.document.nodes[nodeId];
          if (!existing) return state;
          return {
            document: {
              ...state.document,
              nodes: {
                ...state.document.nodes,
                [nodeId]: { ...existing, locked: !existing.locked },
              },
            },
          };
        }),

      addWall: (x1, y1, x2, y2, startNodeId, endNodeId) =>
        set((state) => {
          if (Math.hypot(x2 - x1, y2 - y1) < 50) return state;
          const nodes = { ...state.document.nodes };
          const sId = startNodeId || nextId('n');
          const eId = endNodeId || nextId('n');
          if (!nodes[sId]) nodes[sId] = { id: sId, x: x1, y: y1, locked: false };
          if (!nodes[eId]) nodes[eId] = { id: eId, x: x2, y: y2, locked: false };
          if (sId === eId) return state;

          const wallId = nextId('w');
          const nextDoc: OpenSchemDocument = {
            ...state.document,
            nodes,
            walls: {
              ...state.document.walls,
              [wallId]: {
                id: wallId,
                startNodeId: sId,
                endNodeId: eId,
                thicknessMm: state.document.defaultWallThicknessMm,
                heightMm: state.document.defaultCeilingHeightMm,
                openings: [],
              },
            },
          };
          nextDoc.rooms = recomputeRoomsPreservingNames(nextDoc, state.document.rooms);
          return { document: nextDoc, selection: { kind: 'wall', id: wallId } };
        }),

      splitWall: (wallId, x, y) => {
        let createdNodeId: string | undefined;
        set((state) => {
          const wall = state.document.walls[wallId];
          if (!wall) return state;
          const a = state.document.nodes[wall.startNodeId];
          const b = state.document.nodes[wall.endNodeId];
          if (!a || !b) return state;

          const newNodeId = nextId('n_split');
          createdNodeId = newNodeId;
          const splitDist = Math.hypot(x - a.x, y - a.y);

          const openings1 = wall.openings.filter((o) => o.offsetMm + o.widthMm <= splitDist);
          const openings2 = wall.openings
            .filter((o) => o.offsetMm >= splitDist)
            .map((o) => ({ ...o, offsetMm: o.offsetMm - splitDist }));

          const w1Id = `${wallId}_a`;
          const w2Id = `${wallId}_b`;
          const walls = { ...state.document.walls };
          delete walls[wallId];
          walls[w1Id] = {
            ...wall,
            id: w1Id,
            endNodeId: newNodeId,
            openings: openings1,
          };
          walls[w2Id] = {
            ...wall,
            id: w2Id,
            startNodeId: newNodeId,
            openings: openings2,
          };

          const nextDoc: OpenSchemDocument = {
            ...state.document,
            nodes: {
              ...state.document.nodes,
              [newNodeId]: { id: newNodeId, x, y, locked: false },
            },
            walls,
          };
          nextDoc.rooms = recomputeRoomsPreservingNames(nextDoc, state.document.rooms);
          return { document: nextDoc };
        });
        return createdNodeId;
      },

      setWallLength: (wallId, targetLengthMm) =>
        set((state) => {
          if (targetLengthMm <= 10) return state;
          const wall = state.document.walls[wallId];
          if (!wall) return state;
          const startNode = state.document.nodes[wall.startNodeId];
          const endNode = state.document.nodes[wall.endNodeId];
          if (!startNode || !endNode) return state;
          if (startNode.locked && endNode.locked) return state;

          const anchor = startNode.locked && !endNode.locked ? startNode : !startNode.locked ? startNode : endNode;
          const free = anchor.id === startNode.id ? endNode : startNode;

          const dx = free.x - anchor.x;
          const dy = free.y - anchor.y;
          const currentLen = Math.hypot(dx, dy);
          if (currentLen < 1e-6) return state;

          const ux = dx / currentLen;
          const uy = dy / currentLen;

          const nextDoc: OpenSchemDocument = {
            ...state.document,
            nodes: {
              ...state.document.nodes,
              [free.id]: {
                ...free,
                x: anchor.x + ux * targetLengthMm,
                y: anchor.y + uy * targetLengthMm,
              },
            },
          };
          nextDoc.rooms = recomputeRoomsPreservingNames(nextDoc, state.document.rooms);
          return { document: nextDoc };
        }),

      updateWall: (wallId, patch) =>
        set((state) => {
          const wall = state.document.walls[wallId];
          if (!wall) return state;
          return {
            document: {
              ...state.document,
              walls: {
                ...state.document.walls,
                [wallId]: { ...wall, ...patch },
              },
            },
          };
        }),

      deleteWall: (wallId) =>
        set((state) => {
          const walls = { ...state.document.walls };
          delete walls[wallId];
          const usedNodes = new Set<string>();
          for (const w of Object.values(walls)) {
            usedNodes.add(w.startNodeId);
            usedNodes.add(w.endNodeId);
          }
          const nodes = { ...state.document.nodes };
          for (const nid of Object.keys(nodes)) {
            if (!usedNodes.has(nid)) delete nodes[nid];
          }
          const nextDoc: OpenSchemDocument = { ...state.document, nodes, walls };
          nextDoc.rooms = recomputeRoomsPreservingNames(nextDoc, state.document.rooms);
          return {
            document: nextDoc,
            selection: state.selection?.id === wallId ? null : state.selection,
          };
        }),

      addOpening: (wallId, opening) =>
        set((state) => {
          const wall = state.document.walls[wallId];
          if (!wall) return state;
          const id = nextId('op');
          const newOpening: OpenSchemOpening = { ...opening, id };
          return {
            document: {
              ...state.document,
              walls: {
                ...state.document.walls,
                [wallId]: {
                  ...wall,
                  openings: [...wall.openings, newOpening],
                },
              },
            },
            selection: { kind: 'opening', id, parentWallId: wallId },
          };
        }),

      updateOpening: (wallId, openingId, patch) =>
        set((state) => {
          const wall = state.document.walls[wallId];
          if (!wall) return state;
          return {
            document: {
              ...state.document,
              walls: {
                ...state.document.walls,
                [wallId]: {
                  ...wall,
                  openings: wall.openings.map((o) =>
                    o.id === openingId ? { ...o, ...patch } : o
                  ),
                },
              },
            },
          };
        }),

      deleteOpening: (wallId, openingId) =>
        set((state) => {
          const wall = state.document.walls[wallId];
          if (!wall) return state;
          return {
            document: {
              ...state.document,
              walls: {
                ...state.document.walls,
                [wallId]: {
                  ...wall,
                  openings: wall.openings.filter((o) => o.id !== openingId),
                },
              },
            },
            selection: state.selection?.id === openingId ? null : state.selection,
          };
        }),

      renameRoom: (roomId, name) =>
        set((state) => {
          const room = state.document.rooms[roomId];
          if (!room) return state;
          return {
            document: {
              ...state.document,
              rooms: {
                ...state.document.rooms,
                [roomId]: { ...room, name },
              },
            },
          };
        }),

      setRoomMaterial: (roomId, floorMaterial) =>
        set((state) => {
          const room = state.document.rooms[roomId];
          if (!room) return state;
          return {
            document: {
              ...state.document,
              rooms: {
                ...state.document.rooms,
                [roomId]: { ...room, floorMaterial },
              },
            },
          };
        }),

      calibrateScale: (p1, p2, targetDistanceMm) =>
        set((state) => {
          const scaled = applyTwoPointScale(state.document, p1, p2, targetDistanceMm);
          scaled.rooms = recomputeRoomsPreservingNames(scaled, state.document.rooms);
          return { document: scaled, activeTool: 'select' };
        }),
    }),
    {
      partialize: (state) => ({ document: state.document }),
      equality: (pastState, currentState) => pastState.document === currentState.document,
      limit: 50,
    }
  )
);
