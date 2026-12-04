import { expect, test } from '@playwright/test';
import { PAGES } from './pages';

/**
 * Every link from one page of the site to another must work. Links to other websites
 * (the old site, county sites, GoDaddy) are checked by a separate warning-only job.
 */
test('internal links all resolve', async ({ page, request, baseURL }) => {
  test.skip(test.info().project.name !== 'desktop', 'the links are the same at both sizes; check once');
  const origin = new URL(baseURL!).origin;
  const targets = new Set<string>();
  for (const path of PAGES) {
    await page.goto(path);
    const hrefs = await page.locator('a[href]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    for (const href of hrefs) {
      const url = new URL(href);
      if (url.origin === origin) targets.add(url.pathname);
    }
  }
  const broken: string[] = [];
  for (const target of targets) {
    const res = await request.get(target);
    if (res.status() !== 200) broken.push(`${target} → ${res.status()}`);
  }
  expect(targets.size).toBeGreaterThan(30);
  expect(broken).toEqual([]);
});
