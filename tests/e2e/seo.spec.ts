import { expect, test } from '@playwright/test';
import { PAGES } from './pages';

/** What search engines and social sites read: sitemap, robots.txt, share images. */
test.describe('search and sharing', () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'desktop', 'the same at both sizes; check once');
  });

  test('the sitemap lists every page except the thank-you page', async ({ request }) => {
    const xml = await (await request.get('/sitemap.xml')).text();
    const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    for (const page of PAGES.filter((p) => p !== '/thanks/')) expect(paths, page).toContain(page);
    expect(paths).not.toContain('/thanks/');
    expect(paths).toContain('/shop/club-jersey/');
  });

  test('robots.txt points to the sitemap and blocks nothing', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Sitemap: ');
    expect(robots).not.toMatch(/Disallow/);
  });

  test('a news story has its own share image, and other pages the club card', async ({ page, request }) => {
    await page.goto('/news/');
    const storyPath = await page.locator('.story__title a').first().getAttribute('href');
    await page.goto(storyPath!);
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(image).toMatch(/\/og\/news\/.+\.png$/);
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    const res = await request.get(new URL(image!).pathname);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('image/png');

    await page.goto('/teams/');
    expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toMatch(/\/og\/site\.png$/);
    expect((await request.get('/og/site.png')).status()).toBe(200);
  });
});
