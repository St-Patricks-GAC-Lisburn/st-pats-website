import { fixtureService } from '../../lib/services';
import { json } from '../../lib/json';

export function GET() {
  return json({ season: fixtureService.season, lastUpdated: fixtureService.lastUpdated, fixtures: fixtureService.all() });
}
