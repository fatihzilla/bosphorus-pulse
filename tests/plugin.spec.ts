import { expect, Page, test } from '@playwright/test';

const CREDIT = 'Developed by Muhammet Fatih Engin';
const panel = (page: Page, id: string) => page.getByTestId(id).first();

test('live dashboard: panels load, show the author and receive live data', async ({ page }) => {
  await page.goto('/d/bosphorus-live');
  const sentinel = panel(page, 'sentinel-panel');
  await expect(sentinel).toContainText('Alarm budget');
  await expect(sentinel).toContainText(CREDIT);
  await expect(panel(page, 'board-panel')).toContainText(CREDIT);
  await expect(sentinel.getByTestId('sentinel-grade')).toContainText('injected faults');

  const value = () => panel(page, 'board-panel').innerText();
  const before = await value();
  await expect.poll(value, { timeout: 15_000 }).not.toBe(before);
  await page.screenshot({ path: 'test-results/live-dashboard.png' });
});

test('clicking a station filters the dashboard, and clicking again clears it', async ({ page }) => {
  await page.goto('/d/bosphorus-live');
  const row = page.getByTestId('board-row').filter({ hasText: 'Bebek' });
  await row.click();
  await expect(page).toHaveURL(/var-station=bebek/);
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  await row.click();
  await expect(page).toHaveURL(/var-station=\$__all|var-station=%24__all/);
});

test('dragging on the Sentinel chart zooms the time range', async ({ page }) => {
  await page.goto('/d/bosphorus-live');
  const chart = panel(page, 'sentinel-chart');
  await expect(chart).toBeVisible();
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.4, box.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + 100, { steps: 5 });
  await page.mouse.up();
  await expect(page).toHaveURL(/from=\d{4}-|from=\d{13}/);
});

test('two-week dashboard: heat map loads from the offline sample', async ({ page }) => {
  await page.goto('/d/bosphorus-week');
  const heading = page.getByText('Offline sample: temperature by day and hour (synthetic)');
  await page.mouse.move(750, 700);
  await expect(async () => {
    await page.mouse.wheel(0, 500);
    await expect(heading).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(page.getByTestId('rhythm-panel').last()).toContainText(CREDIT);
  await page.screenshot({ path: 'test-results/two-weeks.png' });
});

test('app page opens', async ({ page }) => {
  await page.goto('/a/muhammetfatihengin-bosphoruspulse-app');
  await expect(page.getByText(CREDIT)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the live dashboard' })).toBeVisible();
  await page.screenshot({ path: 'test-results/about-page.png' });
});
