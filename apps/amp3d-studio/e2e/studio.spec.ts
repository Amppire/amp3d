import path from 'node:path';
import { expect, test } from '@playwright/test';

test.describe('Amp3D Studio E2E', () => {
  test('renders 2D CAD stage, switches to Split & 3D WebGL viewports without errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByText('Amp3D Studio')).toBeVisible();
    await expect(page.getByRole('button', { name: /Starter 2-Room Studio/i })).toBeVisible();

    // 2D Konva canvas should render
    await expect(page.locator('canvas').first()).toBeVisible();

    // Switch to Split layout -> both 2D Konva and 3D Three.js canvases present
    await page.getByRole('button', { name: 'split', exact: true }).click();
    await expect(page.locator('canvas').count()).resolves.toBeGreaterThanOrEqual(2);

    // Switch to 3D layout -> Dollhouse / Walk controls visible
    await page.getByRole('button', { name: '3d', exact: true }).click();
    await expect(page.getByRole('button', { name: /Dollhouse/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Walk/i })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('persists newly created & renamed project in IndexedDB across page reload', async ({
    page,
  }) => {
    await page.goto('/');

    // Open Projects drawer
    await page.getByTitle('Open saved projects').click();
    await expect(page.getByText('Saved Projects')).toBeVisible();

    // Create a new Blank Space
    await page.getByRole('button', { name: /Blank Space/i }).click();
    await expect(page.getByTitle('Open saved projects')).toContainText('Untitled Space');

    // Re-open drawer and rename the active project
    await page.getByTitle('Open saved projects').click();
    await page.getByTitle('Rename project').first().click();
    const renameInput = page.locator('aside input').first();
    await renameInput.fill('E2E Persisted Loft');
    await renameInput.press('Enter');

    await expect(page.getByTitle('Open saved projects')).toContainText('E2E Persisted Loft');
    await expect(page.getByLabel('Saved locally')).toBeVisible();

    // Reload browser and confirm IndexedDB restores the project automatically
    await page.reload();
    await expect(page.getByTitle('Open saved projects')).toContainText('E2E Persisted Loft');
  });

  test('loads bundled .openschem.json and RGB-D JSON samples in one click', async ({ page }) => {
    await page.goto('/');

    // 1. Load .openschem.json sample
    await page.getByRole('button', { name: 'Import' }).click();
    await page.getByRole('button', { name: '.openschem' }).click();
    await page.getByRole('button', { name: /Load Sample 3-Room Loft/i }).click();

    await expect(page.getByTitle('Open saved projects')).toContainText('Sample 3-Room Loft');
    await expect(page.getByText('10 walls')).toBeVisible();
    await expect(page.getByText('3 rooms')).toBeVisible();

    // 2. Load RGB-D JSON sample via Web Worker
    await page.getByRole('button', { name: 'Import' }).click();
    await page.getByRole('button', { name: 'RGB-D JSON' }).click();
    await page.getByRole('button', { name: /Load Sample RGB-D Capture/i }).click();

    await expect(page.getByTitle('Open saved projects')).toContainText('sample-rgbd.json');
  });

  test('imports 2D floor plan PNG completely offline with zero external network calls', async ({
    page,
    context,
  }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Import' }).click();
    // Wait for modal & pre-warmed worker script to load before going offline
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.waitForLoadState('networkidle');

    // Go offline before uploading the 2D floor plan PNG
    await context.setOffline(true);
    try {
      const samplePlanPath = path.resolve(
        process.cwd(),
        'public/samples/sample-floorplan.png'
      );
      const fileInput = page.locator('input[type="file"]');
      await fileInput.setInputFiles(samplePlanPath);

      // PlanAdapter falls back deterministically to OpenCV/Zhang-Suen with a warning banner
      const continueBtn = page.getByRole('button', { name: /Continue to Studio/i });
      await expect(continueBtn).toBeVisible({ timeout: 20_000 });
      await continueBtn.click();

      await expect(page.getByTitle('Open saved projects')).toContainText(
        'sample-floorplan.png'
      );
    } finally {
      await context.setOffline(false);
    }
  });

  test('places, rotates, and deletes a parametric fixture from the catalog', async ({ page }) => {
    await page.goto('/');

    // Open Fixtures catalog from ToolRail
    await page.getByRole('button', { name: /Fixtures & Furniture Catalog/i }).click();
    await expect(page.getByText('Fixtures & Furniture')).toBeVisible();

    // Place a 3-Seat Sofa
    await page.getByRole('button', { name: /3-Seat Sofa/i }).click();

    // Inspector should immediately select and display Fixture properties
    await expect(page.getByText('Fixture', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /90°/i }).click();

    // Switch to 3D Split view to confirm WebGL renders the placed fixture without errors
    await page.getByRole('button', { name: 'split', exact: true }).click();
    await expect(page.locator('canvas').count()).resolves.toBeGreaterThanOrEqual(2);

    // Delete fixture via Inspector button
    await page.getByRole('button', { name: 'Delete fixture' }).click();
    await expect(page.getByText('Fixture', { exact: true })).toBeHidden();
  });
});
