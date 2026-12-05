import type { OpenSchemDocument } from '@openschem/schema';
import { OpenSchemDocumentSchema } from '@openschem/schema';

export interface SavedProject {
  id: string;
  name: string;
  updatedAt: number;
  document: OpenSchemDocument;
}

const DB_NAME = 'amp3d-projects';
const STORE_NAME = 'projects';
const ACTIVE_ID_KEY = 'amp3d:lastActiveProjectId';

// In-memory fallback for non-browser environments (SSR / Node unit tests)
const memoryFallback = new Map<string, SavedProject>();

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function getLastActiveProjectId(): string | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_ID_KEY);
  } catch {
    return null;
  }
}

export function setLastActiveProjectId(id: string): void {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(ACTIVE_ID_KEY, id);
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export async function saveProject(doc: OpenSchemDocument): Promise<SavedProject> {
  const record: SavedProject = {
    id: doc.id,
    name: doc.name,
    updatedAt: Date.now(),
    document: doc,
  };

  if (!hasIndexedDB()) {
    memoryFallback.set(record.id, record);
    return record;
  }

  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
  return record;
}

export async function getProject(id: string): Promise<SavedProject | null> {
  if (!hasIndexedDB()) {
    return memoryFallback.get(id) ?? null;
  }

  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const raw = req.result as SavedProject | undefined;
        if (!raw) {
          resolve(null);
          return;
        }
        const parsed = OpenSchemDocumentSchema.safeParse(raw.document);
        if (!parsed.success) {
          resolve(null);
          return;
        }
        resolve({ ...raw, document: parsed.data });
      };
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function listProjects(): Promise<SavedProject[]> {
  if (!hasIndexedDB()) {
    return Array.from(memoryFallback.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as SavedProject[] | undefined) ?? [];
        const valid: SavedProject[] = [];
        for (const row of rows) {
          const parsed = OpenSchemDocumentSchema.safeParse(row.document);
          if (parsed.success) {
            valid.push({ ...row, document: parsed.data });
          }
        }
        valid.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(valid);
      };
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function deleteProject(id: string): Promise<void> {
  if (!hasIndexedDB()) {
    memoryFallback.delete(id);
    return;
  }

  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export function clearMemoryProjectsForTests(): void {
  memoryFallback.clear();
}
