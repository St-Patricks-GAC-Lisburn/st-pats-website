import { teamService } from '../../lib/services';
import { json } from '../../lib/json';

export function GET() {
  return json(teamService.grouped().map((g) => ({ group: g.group, label: g.label, teams: g.teams })));
}
