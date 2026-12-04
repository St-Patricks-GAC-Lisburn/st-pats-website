import type { APIRoute } from 'astro';
import { fixtureService, getNewsService, teamService } from '../../../lib/services';
import { json } from '../../../lib/json';

export function getStaticPaths() {
  return teamService.all().map((t) => ({ params: { slug: t.slug } }));
}

export const GET: APIRoute = async ({ params }) => {
  const team = teamService.bySlug(params.slug!)!;
  const news = await getNewsService();
  return json({
    team,
    upcoming: fixtureService.upcoming(undefined, team.slug),
    results: fixtureService.results(undefined, team.slug),
    tables: fixtureService.tablesForTeam(team.slug),
    stories: news.forTeam(team.slug),
  });
};
