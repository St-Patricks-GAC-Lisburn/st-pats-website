/**
 * Takes full-page screenshots at phone (390px) and desktop (1366px) widths and
 * reports any page that scrolls sideways. Output goes to docs/screenshots/ (git-ignored:
 * for checking by eye; the e2e tests are what guard every page at both sizes).
 *
 *   npm run screenshots -- shop fixtures teams/senior-men   against the dev server (http://localhost:4321)
 *   npm run screenshots -- --base http://localhost:4322 shop
 *   npm run screenshots                                     home page only
 *
 * Uses the Chrome installed on this computer, so no browser download is needed.
 */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outDir = path.join(root, 'docs', 'screenshots');

const viewports = [
  { label: '390', width: 390, height: 844, isMobile: true },
  { label: '1366', width: 1366, height: 900, isMobile: false },
];

async function main() {
  const args = process.argv.slice(2);
  const baseIdx = args.indexOf('--base');
  const base = baseIdx >= 0 ? args.splice(baseIdx, 2)[1] : 'http://localhost:4321';
  // "shop" or "/shop" both work. Git Bash on Windows turns "/shop" into "C:/Program Files/Git/shop"; undo that.
  const pages = (args.length ? args : ['/']).map((p) => `/${p.replace(/^[A-Za-z]:\/Program Files\/Git\/?/, '').replace(/^\/+/, '')}`);

  await mkdir(outDir, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome' });
  let overflowing = 0;

  for (const vp of viewports) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, isMobile: vp.isMobile, hasTouch: vp.isMobile });
    const page = await context.newPage();
    for (const p of pages) {
      await page.goto(new URL(p, base).toString(), { waitUntil: 'networkidle' });
      const name = p.replace(/^\/|\/$/g, '').replace(/\//g, '-') || 'home';
      await page.screenshot({ path: path.join(outDir, `${name}-${vp.label}.png`), fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 0) overflowing++;
      console.log(`${overflow > 0 ? '✗' : '✓'} ${p} at ${vp.label}px${overflow > 0 ? `: scrolls sideways by ${overflow}px` : ''}`);
    }
    await context.close();
  }

  await browser.close();
  if (overflowing) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
