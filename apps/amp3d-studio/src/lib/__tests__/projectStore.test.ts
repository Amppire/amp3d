import { beforeEach, describe, expect, it } from 'vitest';
import { createEmptyDocument } from '@openschem/schema';
import {
  clearMemoryProjectsForTests,
  deleteProject,
  getProject,
  listProjects,
  saveProject,
} from '../projectStore';
import { useStudioStore } from '@/store/useStudioStore';

describe('Local Project Persistence & Multi-Project Store', () => {
  beforeEach(() => {
    clearMemoryProjectsForTests();
  });

  it('saves, lists, retrieves, and deletes projects cleanly', async () => {
    const docA = createEmptyDocument({ id: 'p_a', name: 'Loft A' });
    const docB = createEmptyDocument({ id: 'p_b', name: 'Office B' });

    await saveProject(docA);
    await saveProject(docB);

    const all = await listProjects();
    expect(all).toHaveLength(2);

    const loadedA = await getProject('p_a');
    expect(loadedA?.name).toBe('Loft A');

    await deleteProject('p_a');
    expect(await getProject('p_a')).toBeNull();
    expect(await listProjects()).toHaveLength(1);
  });

  it('creates, renames, duplicates, switches, and deletes projects via useStudioStore', async () => {
    await useStudioStore.getState().hydrateFromStorage();
    expect(useStudioStore.getState().isHydrated).toBe(true);
    expect(useStudioStore.getState().projects.length).toBeGreaterThanOrEqual(1);

    await useStudioStore.getState().createNewProject('blank', 'Kitchen Remodel');
    const createdId = useStudioStore.getState().document.id;
    expect(useStudioStore.getState().document.name).toBe('Kitchen Remodel');
    expect(Object.keys(useStudioStore.getState().document.walls)).toHaveLength(0);

    await useStudioStore.getState().renameProject(createdId, 'Kitchen v2');
    expect(useStudioStore.getState().document.name).toBe('Kitchen v2');

    await useStudioStore.getState().duplicateProject(createdId);
    const copyId = useStudioStore.getState().document.id;
    expect(copyId).not.toBe(createdId);
    expect(useStudioStore.getState().document.name).toBe('Kitchen v2 (Copy)');

    await useStudioStore.getState().openProject(createdId);
    expect(useStudioStore.getState().document.id).toBe(createdId);

    await useStudioStore.getState().deleteProjectById(createdId);
    expect(useStudioStore.getState().document.id).not.toBe(createdId);
  });
});
