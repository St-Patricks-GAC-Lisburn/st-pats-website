export interface SitemapEntry {
  /** Path on the site, e.g. /teams/senior-men/ */
  path: string;
  /** ISO date the page last changed, when known. */
  lastModified?: string;
}

/** Pages search engines should index. Thank-you and error pages are left out. */
export const STATIC_PAGES = ['/', '/teams/', '/fixtures/', '/news/', '/join/', '/shop/', '/club/', '/club/committee/', '/club/policies/', '/club/wellbeing/', '/sponsors/', '/contact/', '/privacy/', '/volunteer/'];

/** Builds sitemap.xml and robots.txt for the site address in astro.config.mjs. */
export class Sitemap {
  constructor(
    private readonly site: string,
    private readonly entries: SitemapEntry[],
  ) {}

  xml(): string {
    const seen = new Set<string>();
    const urls = this.entries
      .filter((e) => !seen.has(e.path) && seen.add(e.path))
      .map((e) => {
        const loc = new URL(e.path, this.site).toString();
        return `  <url><loc>${escapeXml(loc)}</loc>${e.lastModified ? `<lastmod>${e.lastModified}</lastmod>` : ''}</url>`;
      });
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
  }

  /**
   * Never "Disallow" while the site is noindex: crawlers that are blocked can't read the
   * noindex tag and may still list the address. The noindex header and tag do the hiding.
   */
  robots(): string {
    return `User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap.xml', this.site).toString()}\n`;
  }
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
