import { expect, test } from '@playwright/test';

test('after first online load the app reloads and works offline', async ({ page, context }) => {
  const external: string[] = [];
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (!['localhost', '127.0.0.1'].includes(url.hostname) && url.protocol.startsWith('http')) external.push(r.url());
  });

  await page.goto('/');
  await expect(page.getByTestId('offline-ready')).toHaveText('Offline ready', { timeout: 30_000 });

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.seatmap')).toBeVisible();
  await expect(page.getByTestId('connection-status')).toContainText('Offline');

  // Record a meal and a request while offline.
  await page.locator('[data-seat="7D"]').click();
  await page.getByRole('button', { name: 'Mark served' }).click();
  await expect(page.locator('[data-seat="7D"]')).toHaveClass(/seat-served/);
  await page.getByRole('button', { name: 'Blanket' }).click();
  await page.getByRole('button', { name: 'Create request' }).click();
  await expect(page.locator('[data-seat="7D"] .req-pip')).toHaveText('1');

  // Reload and reopen in a new page while still offline.
  await page.reload();
  await expect(page.locator('[data-seat="7D"]')).toHaveClass(/seat-served/);
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(reopened.locator('[data-seat="7D"]')).toHaveClass(/seat-served/);
  await expect(reopened.locator('[data-seat="7D"] .req-pip')).toHaveText('1');
  await reopened.getByRole('button', { name: 'Summary' }).click();
  await expect(reopened.getByTestId('report-served')).toHaveText('1/260');

  await context.setOffline(false);
  expect(external).toEqual([]);
});
