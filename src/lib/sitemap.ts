import { getNewsService, seasonArchive, teamService } from './services';
import { Sitemap, STATIC_PAGES } from '../services/Sitemap';

/** Every indexable page, from the same services the pages use. */
export async function buildSitemap(site: URL | undefined): Promise<Sitemap> {
  const news = await getNewsService();
  return new Sitemap(site?.toString() ?? 'https://stpatsgac.com', [
    ...STATIC_PAGES.map((path) => ({ path })),
    ...teamService.all().map((t) => ({ path: `/teams/${t.slug}/` })),
    ...seasonArchive.pastSeasons().map((s) => ({ path: `/fixtures/${s}/` })),
    ...news.all().map((s) => ({ path: s.url.endsWith('/') ? s.url : `${s.url}/`, lastModified: s.date.toISOString().slice(0, 10) })),
  ]);
}
