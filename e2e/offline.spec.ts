import { expect, test } from '@playwright/test';
import { advance } from './helpers';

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

  // Change phase, serve a special meal and add a request while offline.
  await advance(page, 2);
  await page.locator('[data-seat="2A"]').click();
  await page.getByRole('button', { name: 'Mark served' }).click();
  await expect(page.locator('[data-seat="2A"]')).toHaveClass(/seat-served/);
  await page.getByRole('button', { name: 'Blanket' }).click();
  await page.getByRole('button', { name: 'Create request' }).click();
  await expect(page.locator('[data-seat="2A"] .req-pip')).toHaveText('1');

  // Reload and reopen in a new page while still offline.
  await page.reload();
  await expect(page.locator('[data-seat="2A"]')).toHaveClass(/seat-served/);
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(reopened.locator('[data-seat="2A"]')).toHaveClass(/seat-served/);
  await expect(reopened.locator('[data-seat="2A"] .req-pip')).toHaveText('1');
  await expect(reopened.getByTestId('phase-banner')).toContainText('In flight');
  await reopened.getByRole('button', { name: 'Summary' }).click();
  await expect(reopened.getByTestId('report-special')).toHaveText('1/14');

  await context.setOffline(false);
  expect(external).toEqual([]);
});
