import { json } from '../../lib/json';

/** A list of the site's API endpoints, for developers and AI agents. */
export function GET() {
  return json({
    endpoints: {
      '/api/committee.json': 'The club committee: posts and who holds them',
      '/api/club.json': 'Club details, address and social links',
      '/api/teams.json': 'All teams, grouped',
      '/api/teams/{slug}.json': 'One team with its fixtures, results, tables and stories',
      '/api/fixtures.json': 'Every fixture and result this season',
      '/api/fixtures/upcoming.json': 'Upcoming fixtures (used for the Monday fixtures post)',
      '/api/results.json': 'Results, most recent first',
      '/api/tables.json': 'League tables the club appears in',
      '/api/news.json': 'News archive, newest first',
      '/api/sponsors.json': 'Club sponsors',
      '/api/membership.json': 'Membership categories and family pricing rules',
      '/api/shop.json': 'Shop categories and the products on sale in each (checkout is on the GoDaddy store)',
    },
  });
}
