import { fixtureService } from '../../../lib/services';
import { json } from '../../../lib/json';

export function GET() {
  return json({ lastUpdated: fixtureService.lastUpdated, fixtures: fixtureService.upcoming() });
}
