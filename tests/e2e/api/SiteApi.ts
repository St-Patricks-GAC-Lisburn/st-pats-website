import type { APIRequestContext, APIResponse } from '@playwright/test';

/**
 * The site's machine-readable side: the JSON endpoints in src/pages/api, the sitemap,
 * robots.txt and share images. Used by the API and SEO specs (no browser needed).
 */
export class SiteApi {
  constructor(private readonly request: APIRequestContext) {}

  get(path: string): Promise<APIResponse> {
    return this.request.get(path);
  }

  async json<T = any>(path: string): Promise<T> {
    return (await this.get(path)).json();
  }

  /** Every endpoint listed in /api/index.json, without the {slug} templates. */
  async endpointPaths(): Promise<string[]> {
    const index = await this.json<{ endpoints: Record<string, string> }>('/api/index.json');
    return Object.keys(index.endpoints).filter((p) => !p.includes('{'));
  }

  async fixtures(): Promise<any[]> {
    const data = await this.json('/api/fixtures.json');
    return Array.isArray(data) ? data : data.fixtures;
  }

  shop(): Promise<any> {
    return this.json('/api/shop.json');
  }

  committee(): Promise<any> {
    return this.json('/api/committee.json');
  }

  /** The paths listed in sitemap.xml. */
  async sitemapPaths(): Promise<string[]> {
    const xml = await (await this.get('/sitemap.xml')).text();
    return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  }

  async robotsTxt(): Promise<string> {
    return (await this.get('/robots.txt')).text();
  }
}
