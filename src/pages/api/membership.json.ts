import { membershipService } from '../../lib/services';
import { json } from '../../lib/json';

export function GET() {
  return json(membershipService.clientConfig());
}
