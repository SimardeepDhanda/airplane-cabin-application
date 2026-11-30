// Renders the PNG app icons from an inline SVG using Playwright's Chromium.
// Usage: node scripts/make-icons.mjs
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const svg = (size, padding) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="#1d4f80"/>
  <g transform="translate(32 33) scale(${(1 - padding) * 1.15}) translate(-32 -33)">
    <path fill="#fff" d="M53 43v-4L37 29V18a3 3 0 0 0-6 0v11L15 39v4l16-5v9l-4 3v3l7-2 7 2v-3l-4-3v-9z"/>
  </g>
</svg>`;

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
const page = await browser.newPage();
for (const [name, size, padding] of [['pwa-192.png', 192, 0.1], ['pwa-512.png', 512, 0.25], ['apple-touch-icon.png', 180, 0.12]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0">${svg(size, padding)}</body></html>`);
  writeFileSync(`public/${name}`, await page.locator('svg').screenshot({ omitBackground: false }));
}
await browser.close();
console.log('icons written');
