import { expect, test } from '@playwright/test';

test('primary controls are visible and touch-sized', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.seatmap')).toBeVisible();
  for (const name of ['Cabin', 'Service', 'Checks & Logs', 'Summary']) {
    const tab = page.locator('.tab', { hasText: name });
    await expect(tab).toBeInViewport();
    const box = (await tab.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  }
  const seat = (await page.locator('[data-seat="30A"]').boundingBox())!;
  expect(seat.width).toBeGreaterThanOrEqual(44);
  expect(seat.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByTestId('phase-banner').getByRole('button', { name: 'Start boarding' })).toBeInViewport();
  await page.locator('[data-seat="2A"]').click();
  await expect(page.getByRole('complementary', { name: 'Seat 2A details' }).getByText('Special meal', { exact: true })).toBeInViewport();
  // No horizontal page overflow.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test('keyboard can reach and select a seat', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-seat="1A"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('complementary', { name: 'Seat 1A details' })).toBeVisible();
});
