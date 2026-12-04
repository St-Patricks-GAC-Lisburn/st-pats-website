import { json } from '../../lib/json';
import { committeeService } from '../../lib/services';

/** The club committee: posts and who holds them (names only, no contact details). */
export function GET() {
  return json(committeeService);
}
