import { expect, test } from '@playwright/test';
import { advance, openApp, stockCell } from './helpers';

test('preflight makes the phase obvious and blocks service', async ({ page }) => {
  await openApp(page);
  const banner = page.getByTestId('phase-banner');
  await expect(banner).toContainText('Preflight');
  await expect(banner).toContainText('No passengers on board yet');
  await expect(banner.getByRole('button', { name: 'Start boarding' })).toBeVisible();

  await page.locator('[data-seat="2A"]').click();
  const panel = page.getByRole('complementary', { name: 'Seat 2A details' });
  await expect(panel.getByRole('button', { name: 'Mark served' })).toHaveCount(0);
  await expect(panel).toContainText('Meal service starts once the flight is in the air.');
  await expect(panel).toContainText('Passengers are not on board yet.');
  await expect(panel.getByRole('button', { name: 'Water' })).toHaveCount(0);

  await page.getByRole('button', { name: /^Service/ }).click();
  await expect(page.getByText('Passengers are not on board yet. Start boarding first.')).toBeVisible();
  await page.getByRole('button', { name: 'Meals & galley' }).click();
  await expect(page.getByTestId('stock-meal-chicken').getByRole('button', { name: 'Record served' })).toBeDisabled();
  await expect(page.getByTestId('stock-drink-water').getByRole('button', { name: 'Issue' })).toBeDisabled();

  // Starting boarding warns about pending checks.
  await banner.getByRole('button', { name: 'Start boarding' }).click();
  await expect(page.getByRole('dialog')).toContainText('5 preflight checks are still pending');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
});

test('cabin to service to summary workflow', async ({ page }) => {
  await openApp(page);

  // Preflight work: checks and a defect.
  await page.getByRole('button', { name: 'Checks & Logs' }).click();
  await page.getByTestId('check-row').filter({ hasText: 'Lavatories checked' }).getByRole('button', { name: 'Complete' }).click();
  await expect(page.getByText(/4\/8 resolved/)).toBeVisible();
  await page.getByRole('button', { name: 'Record defect' }).click();
  await page.getByPlaceholder('e.g. 24B').fill('33c');
  await page.getByPlaceholder('e.g. Reading light faulty').fill('Reading light faulty');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByTestId('log-row').filter({ hasText: 'Reading light faulty' })).toContainText('33C');

  // Boarding: requests open.
  await advance(page, 1);
  await expect(page.getByTestId('phase-banner')).toContainText('Boarding');
  await page.getByRole('button', { name: /^Cabin/ }).click();
  await page.locator('[data-seat="2A"]').click();
  const panel = page.getByRole('complementary', { name: 'Seat 2A details' });
  await panel.getByRole('button', { name: 'Water' }).click();
  await panel.getByPlaceholder('Note (optional)').fill('Still water');
  await panel.getByRole('button', { name: 'Create request' }).click();
  await expect(page.locator('[data-seat="2A"] .req-pip')).toHaveText('1');
  await expect(panel.getByRole('button', { name: 'Mark served' })).toHaveCount(0);

  await page.getByRole('button', { name: /^Service/ }).click();
  await page.getByRole('button', { name: /^Requests/ }).click();
  const row = page.getByTestId('request-row').filter({ hasText: 'Still water' });
  await row.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: /^In progress/ }).click();
  await page.getByTestId('request-row').filter({ hasText: 'Still water' }).getByRole('button', { name: 'Resolve' }).click();
  await page.getByRole('button', { name: /^Resolved/ }).click();
  await expect(page.getByTestId('request-row').filter({ hasText: 'Still water' })).toBeVisible();

  // In flight: meal service.
  await advance(page, 1);
  await expect(page.getByTestId('phase-banner')).toContainText('Meal and drink service is open');
  await page.getByRole('button', { name: /^Cabin/ }).click();
  await page.locator('[data-seat="2A"]').click();
  await expect(panel.getByText('Special meal · Vegan meal (VGML)')).toBeVisible();
  await panel.getByRole('button', { name: 'Mark served' }).click();
  await expect(panel.getByText(/^Served \d/)).toBeVisible();
  await expect(page.locator('[data-seat="2A"]')).toHaveClass(/seat-served/);
  await expect(panel.getByRole('button', { name: 'Mark served' })).toHaveCount(0);
  await expect(page.getByText('Special meals 1/14')).toBeVisible();

  // Standard passengers have no per-seat meal logging.
  await page.locator('[data-seat="30A"]').click();
  const p30 = page.getByRole('complementary', { name: 'Seat 30A details' });
  await expect(p30).toContainText('Counted from the galley');
  await expect(p30.getByRole('button', { name: /Order|Mark served/ })).toHaveCount(0);

  // Main meals recorded as a galley count.
  await page.getByRole('button', { name: /^Service/ }).click();
  await page.getByRole('button', { name: 'Meals & galley' }).click();
  await page.getByTestId('stock-meal-chicken').getByRole('button', { name: 'Record served' }).click();
  await page.getByRole('dialog').getByLabel('Quantity').fill('30');
  await page.getByRole('dialog').getByRole('button', { name: 'Record served' }).click();
  await expect(stockCell(page, 'meal-chicken', 2)).toHaveText('30');
  await expect(stockCell(page, 'sp-vgml', 2)).toHaveText('1');
  await expect(stockCell(page, 'sp-vgml', 3)).toHaveText('3');

  // Summary is derived from what was recorded.
  await page.getByRole('button', { name: 'Summary' }).click();
  await expect(page.getByRole('heading', { name: 'Summary preview' })).toBeVisible();
  await expect(page.getByTestId('report-mains')).toHaveText('30');
  await expect(page.getByTestId('report-special')).toHaveText('1/14');
  await expect(page.getByTestId('report-req-created')).toHaveText('1');
  await expect(page.getByTestId('report-req-resolved')).toHaveText('1');
  await expect(page.getByText('Defect · 33C: Reading light faulty')).toBeVisible();

  // Completing the flight warns about outstanding work.
  await page.getByTestId('phase-banner').getByRole('button', { name: 'Complete flight' }).click();
  const dialog = page.getByRole('dialog', { name: 'Complete flight?' });
  await expect(dialog).toContainText('13 special meals not served');
  await dialog.getByRole('button', { name: 'Complete flight' }).click();
  await expect(page.getByRole('heading', { name: 'Post-flight summary' })).toBeVisible();
  await expect(page.getByTestId('report-special')).toHaveText('1/14');
  await expect(page.getByTestId('phase-banner')).toContainText('Flight complete');

  // Records are preserved and read-only after completion.
  await page.getByRole('button', { name: /^Cabin/ }).click();
  await page.locator('[data-seat="2A"]').click();
  await expect(page.locator('[data-seat="2A"]')).toHaveClass(/seat-served/);
  await expect(page.getByRole('button', { name: 'Correct' })).toHaveCount(0);
});

test('search and filters', async ({ page }) => {
  await openApp(page);
  const search = page.getByLabel('Search seat or passenger');
  await search.fill('36e');
  await page.getByRole('option').first().click();
  await expect(page.getByRole('complementary', { name: 'Seat 36E details' })).toContainText('Gluten-free meal');
  await search.fill('zzzz');
  await expect(page.getByText('No seat or passenger matches')).toBeVisible();
  await search.fill('');
  await page.getByRole('button', { name: /^Special meals/ }).click();
  await expect(page.locator('.seat:not(.seat-dim)')).toHaveCount(14);
  await page.getByRole('button', { name: /^Open requests/ }).click();
  await expect(page.locator('.seat:not(.seat-dim)')).toHaveCount(0);
});

test('special meal correction, galley undo and stock adjustment', async ({ page }) => {
  await openApp(page);
  await advance(page, 2);
  await page.locator('[data-seat="22D"]').click();
  const panel = page.getByRole('complementary', { name: 'Seat 22D details' });
  await panel.getByRole('button', { name: 'Mark served' }).click();
  await panel.getByRole('button', { name: 'Correct' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Record correction' }).click();
  await expect(page.locator('.toast-error')).toContainText('reason');
  await dlg.getByLabel('Reason').fill('Marked by mistake');
  await dlg.getByRole('button', { name: 'Record correction' }).click();
  await expect(panel.getByText('Reserved', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /^Service/ }).click();
  await page.getByRole('button', { name: 'Meals & galley' }).click();
  await expect(stockCell(page, 'sp-hnml', 2)).toHaveText('0');
  await expect(stockCell(page, 'sp-hnml', 4)).toHaveText('3');

  await page.getByTestId('stock-meal-pasta').getByRole('button', { name: 'Record served' }).click();
  await page.getByRole('dialog').getByLabel('Quantity').fill('8');
  await page.getByRole('dialog').getByRole('button', { name: 'Record served' }).click();
  await expect(stockCell(page, 'meal-pasta', 2)).toHaveText('8');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(stockCell(page, 'meal-pasta', 2)).toHaveText('0');

  await page.getByTestId('stock-drink-water').getByRole('button', { name: 'Adjust' }).click();
  const adj = page.getByRole('dialog');
  await adj.getByLabel('Quantity').fill('0');
  await adj.getByRole('button', { name: 'Record adjustment' }).click();
  await expect(adj.getByRole('alert')).toContainText('whole, non-zero');
  await adj.getByLabel('Quantity').fill('6');
  await adj.getByRole('button', { name: 'Record adjustment' }).click();
  await expect(stockCell(page, 'drink-water', 3)).toHaveText('294');
  await expect(page.getByText('Damaged item')).toBeVisible();
});
