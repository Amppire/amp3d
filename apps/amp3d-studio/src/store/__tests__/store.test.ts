import { describe, expect, it } from 'vitest';
import { useStudioStore } from '../useStudioStore';
import { getWallLengthMm } from '../selectors';

describe('useStudioStore', () => {
  it('updates wall length via constraint solver and supports undo/redo', () => {
    const store = useStudioStore.getState();
    const initialLen = getWallLengthMm(store.document, store.document.walls.w1!);
    expect(initialLen).toBeCloseTo(4000, 1);

    store.setWallLength('w1', 5000);
    const updated = useStudioStore.getState();
    expect(getWallLengthMm(updated.document, updated.document.walls.w1!)).toBeCloseTo(5000, 1);

    useStudioStore.temporal.getState().undo();
    const undone = useStudioStore.getState();
    expect(getWallLengthMm(undone.document, undone.document.walls.w1!)).toBeCloseTo(4000, 1);

    useStudioStore.temporal.getState().redo();
    const redone = useStudioStore.getState();
    expect(getWallLengthMm(redone.document, redone.document.walls.w1!)).toBeCloseTo(5000, 1);
  });

  it('calibrates scale uniformly across all walls', () => {
    const store = useStudioStore.getState();
    store.calibrateScale({ x: 0, y: 0 }, { x: 1000, y: 0 }, 2000);
    const scaled = useStudioStore.getState();
    // All coordinates scaled 2x; w1 was 5000 -> 10000
    expect(getWallLengthMm(scaled.document, scaled.document.walls.w1!)).toBeCloseTo(10000, 1);
  });

  it('preserves custom room names when geometry changes', () => {
    const store = useStudioStore.getState();
    const firstRoom = Object.values(store.document.rooms)[0]!;
    store.renameRoom(firstRoom.id, 'Custom Kitchen');
    store.setWallLength('w1', 4200);
    const names = Object.values(useStudioStore.getState().document.rooms).map((r) => r.name);
    expect(names).toContain('Custom Kitchen');
  });

  it('excludes saveStatus updates from undo history and preserves redo stack', async () => {
    useStudioStore.temporal.getState().clear();
    useStudioStore.getState().setWallLength('w1', 4500);
    expect(useStudioStore.temporal.getState().pastStates.length).toBe(1);

    useStudioStore.temporal.getState().undo();
    expect(useStudioStore.temporal.getState().futureStates.length).toBe(1);

    await useStudioStore.getState().persistCurrentDocument();
    expect(useStudioStore.temporal.getState().pastStates.length).toBe(0);
    expect(useStudioStore.temporal.getState().futureStates.length).toBe(1);
  });

  it('flushes outgoing live edits and clones live document on duplicateProject', async () => {
    const originalId = useStudioStore.getState().document.id;
    const firstRoom = Object.values(useStudioStore.getState().document.rooms)[0]!;
    useStudioStore.getState().renameRoom(firstRoom.id, 'Unsaved Live Room');

    await useStudioStore.getState().duplicateProject(originalId);
    const copyDoc = useStudioStore.getState().document;
    expect(copyDoc.id).not.toBe(originalId);
    expect(copyDoc.rooms[firstRoom.id]?.name).toBe('Unsaved Live Room');

    await useStudioStore.getState().openProject(originalId);
    expect(useStudioStore.getState().document.rooms[firstRoom.id]?.name).toBe('Unsaved Live Room');
  });
});
