import { sponsorService } from '../../lib/services';
import { json } from '../../lib/json';

export function GET() {
  return json(sponsorService.all());
}
