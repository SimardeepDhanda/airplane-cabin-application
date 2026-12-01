import { expect, type Page } from '@playwright/test';

export async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.locator('.seatmap')).toBeVisible();
}

/** Moves the flight forward with the phase banner button. */
export async function advance(page: Page, times: number) {
  for (let i = 0; i < times; i++) {
    const banner = page.getByTestId('phase-banner');
    await banner.getByRole('button').click();
    await page.getByRole('dialog').getByRole('button', { name: /^Move to/ }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
}

export function stockCell(page: Page, itemId: string, column: number) {
  // columns: 0 loaded, 1 adj, 2 used, 3 on hand, 4 reserved, 5 available
  return page.getByTestId(`stock-${itemId}`).locator('td').nth(column);
}
