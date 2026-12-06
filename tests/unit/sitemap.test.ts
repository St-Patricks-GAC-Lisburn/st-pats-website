import { describe, expect, it } from 'vitest';
import { Sitemap } from '../../src/services/Sitemap';

describe('Sitemap', () => {
  const map = new Sitemap('https://stpatsgac.com', [
    { path: '/' },
    { path: '/news/a-b/', lastModified: '2026-11-01' },
    { path: '/' },
  ]);

  it('lists each page once, with full addresses and dates', () => {
    const xml = map.xml();
    expect(xml.match(/<url>/g)).toHaveLength(2);
    expect(xml).toContain('<loc>https://stpatsgac.com/news/a-b/</loc><lastmod>2026-11-01</lastmod>');
  });

  it('robots.txt points to the sitemap and blocks nothing (noindex does the hiding)', () => {
    expect(map.robots()).toBe('User-agent: *\nAllow: /\n\nSitemap: https://stpatsgac.com/sitemap.xml\n');
    expect(map.robots()).not.toMatch(/Disallow/);
  });
});
