import { desktopOnly, expect, test } from '../fixtures';
import { ROUTES } from '../routes';

/**
 * Every link from one page of the site to another must work. Links to other websites
 * (the old site, county sites, GoDaddy) are checked by a separate warning-only job.
 */
test('internal links all resolve', async ({ sitePage, api, baseURL }) => {
  desktopOnly('the links are the same at both sizes; check once');
  const origin = new URL(baseURL!).origin;
  const targets = new Set<string>();
  for (const path of ROUTES) {
    await sitePage.open(path);
    for (const target of await sitePage.internalLinkPaths(origin)) targets.add(target);
  }
  const broken: string[] = [];
  for (const target of targets) {
    const res = await api.get(target);
    if (res.status() !== 200) broken.push(`${target} → ${res.status()}`);
  }
  expect(targets.size).toBeGreaterThan(30);
  expect(broken).toEqual([]);
});
