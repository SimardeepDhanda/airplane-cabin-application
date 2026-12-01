import { expect, test } from '@playwright/test';
import { advance, openApp } from './helpers';

test('edits persist across reload and reset restores the demo', async ({ page }) => {
  await openApp(page);
  await advance(page, 2);
  await page.locator('[data-seat="22D"]').click();
  await page.getByRole('button', { name: 'Mark served' }).click();
  await expect(page.locator('[data-seat="22D"]')).toHaveClass(/seat-served/);
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();

  await page.reload();
  await expect(page.locator('[data-seat="22D"]')).toHaveClass(/seat-served/);
  await expect(page.getByTestId('phase-banner')).toContainText('In flight');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  // Reset needs confirmation; cancelling keeps data.
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('[data-seat="22D"]')).toHaveClass(/seat-served/);
  await page.getByRole('button', { name: 'Reset demo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reset demo' }).click();
  await expect(page.locator('[data-seat="22D"]')).not.toHaveClass(/seat-served/);
  await expect(page.getByTestId('phase-banner')).toContainText('Preflight');
  await expect(page.getByText('Special meals 0/14')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.getByText('Special meals 0/14')).toBeVisible();
});
