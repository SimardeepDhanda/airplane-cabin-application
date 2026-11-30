import { expect, test, type Page } from '@playwright/test';

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.locator('.seatmap')).toBeVisible();
}

function stockCell(page: Page, itemId: string, column: number) {
  return page.getByTestId(`stock-${itemId}`).locator('td').nth(column);
}

test('cabin to service to summary workflow', async ({ page }) => {
  await openApp(page);

  // Special meal passenger: serve the preordered meal from the map.
  await page.locator('[data-seat="2A"]').click();
  const panel = page.getByRole('complementary', { name: 'Seat 2A details' });
  await expect(panel.getByText('Special meal · Vegan meal (VGML)')).toBeVisible();
  await panel.getByRole('button', { name: 'Mark served' }).click();
  await expect(panel.getByText(/^Served \d/)).toBeVisible();
  await expect(page.locator('[data-seat="2A"]')).toHaveClass(/seat-served/);
  await expect(page.getByText('Meals 1/260')).toBeVisible();
  // Duplicate serving is not offered once served.
  await expect(panel.getByRole('button', { name: 'Mark served' })).toHaveCount(0);

  // Standard meal: order then serve.
  await page.locator('[data-seat="30A"]').click();
  const p30 = page.getByRole('complementary', { name: 'Seat 30A details' });
  await p30.getByRole('button', { name: /Order Chicken with rice/ }).click();
  await expect(p30.getByText('Ordered', { exact: true })).toBeVisible();
  await p30.getByRole('button', { name: 'Mark served' }).click();
  await expect(page.locator('[data-seat="30A"]')).toHaveClass(/seat-served/);

  // Inventory reflects both servings.
  await page.getByRole('button', { name: /^Service/ }).click();
  await page.getByRole('button', { name: 'Meals & galley' }).click();
  // columns: loaded, adj, used, on hand, reserved, available
  await expect(stockCell(page, 'sp-vgml', 2)).toHaveText('1');
  await expect(stockCell(page, 'sp-vgml', 3)).toHaveText('3');
  await expect(stockCell(page, 'meal-chicken', 2)).toHaveText('1');

  // Seat-level request: create on the map, resolve in the queue.
  await page.getByRole('button', { name: /^Cabin/ }).click();
  await page.locator('[data-seat="2A"]').click();
  await panel.getByRole('button', { name: 'Water' }).click();
  await panel.getByPlaceholder('Note (optional)').fill('Still water');
  await panel.getByRole('button', { name: 'Create request' }).click();
  await expect(page.locator('[data-seat="2A"] .req-pip')).toHaveText('1');
  await page.getByRole('button', { name: /^Service/ }).click();
  await page.getByRole('button', { name: /^Requests/ }).click();
  const row = page.getByTestId('request-row').filter({ hasText: 'Still water' });
  await row.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: /^In progress/ }).click();
  await page.getByTestId('request-row').filter({ hasText: 'Still water' }).getByRole('button', { name: 'Resolve' }).click();
  await page.getByRole('button', { name: /^Resolved/ }).click();
  await expect(page.getByTestId('request-row').filter({ hasText: 'Still water' })).toBeVisible();
  await page.getByRole('button', { name: /^Cabin/ }).click();
  await expect(page.locator('[data-seat="2A"] .req-pip')).toHaveCount(0);

  // Checks and defects.
  await page.getByRole('button', { name: 'Checks & Logs' }).click();
  await page.getByTestId('check-row').filter({ hasText: 'Lavatories checked' }).getByRole('button', { name: 'Complete' }).click();
  await expect(page.getByText(/4\/8 resolved/)).toBeVisible();
  await page.getByRole('button', { name: 'Record defect' }).click();
  await page.getByPlaceholder('e.g. 24B').fill('33c');
  await page.getByPlaceholder('e.g. Reading light faulty').fill('Reading light faulty');
  await page.getByRole('button', { name: 'Save entry' }).click();
  await expect(page.getByTestId('log-row').filter({ hasText: 'Reading light faulty' })).toContainText('33C');

  // Summary is derived from what was recorded.
  await page.getByRole('button', { name: 'Summary' }).click();
  await expect(page.getByRole('heading', { name: 'Summary preview' })).toBeVisible();
  await expect(page.getByTestId('report-served')).toHaveText('2/260');
  await expect(page.getByTestId('report-req-created')).toHaveText('4');
  await expect(page.getByTestId('report-req-resolved')).toHaveText('1');
  await expect(page.getByText('Defect · 33C: Reading light faulty')).toBeVisible();

  // Lifecycle: advance to post-flight, with a warning about outstanding work.
  for (const label of ['Start boarding', 'Doors closed']) {
    await page.getByRole('button', { name: label }).click();
    await page.getByRole('button', { name: /^Move to/ }).click();
  }
  await page.getByRole('button', { name: 'Complete flight' }).click();
  const dialog = page.getByRole('dialog', { name: 'Complete flight?' });
  await expect(dialog).toContainText('258 passengers without a served meal');
  await expect(dialog).toContainText('3 service requests not resolved');
  await dialog.getByRole('button', { name: 'Complete flight' }).click();
  await expect(page.getByRole('heading', { name: 'Post-flight summary' })).toBeVisible();
  await expect(page.getByTestId('report-served')).toHaveText('2/260');
  await expect(page.locator('.phase-step.current')).toHaveText('Post-flight');

  // Records are preserved and read-only after completion.
  await page.getByRole('button', { name: /^Cabin/ }).click();
  await page.locator('[data-seat="30A"]').click();
  await expect(page.locator('[data-seat="30A"]')).toHaveClass(/seat-served/);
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
  await expect(page.locator('.seat:not(.seat-dim)')).toHaveCount(3);
});

test('meal correction and stock adjustment', async ({ page }) => {
  await openApp(page);
  await page.locator('[data-seat="3K"]').click();
  const panel = page.getByRole('complementary', { name: 'Seat 3K details' });
  await panel.getByRole('button', { name: 'Mark served' }).click();
  await panel.getByRole('button', { name: 'Correct' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Record correction' }).click();
  await expect(dlg.getByRole('alert').or(page.locator('.toast-error'))).toContainText('reason');
  await dlg.getByLabel('Reason').fill('Marked by mistake');
  await dlg.getByRole('button', { name: 'Record correction' }).click();
  await expect(panel.getByText('Ordered', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /^Service/ }).click();
  await page.getByRole('button', { name: 'Meals & galley' }).click();
  // Correction returned the unit: chicken used 0, on hand 136.
  await expect(stockCell(page, 'meal-chicken', 2)).toHaveText('0');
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
