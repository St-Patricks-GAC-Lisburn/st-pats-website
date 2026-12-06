import { desktopOnly, expect, test } from '../fixtures';
import { ROUTES } from '../routes';

/** What search engines and social sites read: sitemap, robots.txt, share images. */
test.describe('search and sharing', () => {
  test.beforeEach(() => desktopOnly());

  test('the sitemap lists every page except the thank-you pages', async ({ api }) => {
    const paths = await api.sitemapPaths();
    for (const page of ROUTES.filter((p) => !p.startsWith('/thanks/'))) expect(paths, page).toContain(page);
    expect(paths).not.toContain('/thanks/');
    expect(paths).not.toContain('/thanks/newsletter/');
    expect(paths).toContain('/shop/club-jersey/');
  });

  test('robots.txt points to the sitemap and blocks nothing', async ({ api }) => {
    const robots = await api.robotsTxt();
    expect(robots).toContain('Sitemap: ');
    expect(robots).not.toMatch(/Disallow/);
  });

  test('a news story has its own share image, and other pages the club card', async ({ newsPage, sitePage, api }) => {
    await newsPage.open();
    await sitePage.open(await newsPage.firstStoryPath());
    const image = await sitePage.shareImageTag.getAttribute('content');
    expect(image).toMatch(/\/og\/news\/.+\.png$/);
    await expect(sitePage.twitterCardTag).toHaveAttribute('content', 'summary_large_image');
    const res = await api.get(new URL(image!).pathname);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('image/png');

    await sitePage.open('/teams/');
    expect(await sitePage.shareImageTag.getAttribute('content')).toMatch(/\/og\/site\.png$/);
    expect((await api.get('/og/site.png')).status()).toBe(200);
  });
});
