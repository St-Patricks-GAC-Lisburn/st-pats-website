import { getNewsService } from '../../lib/services';
import { json } from '../../lib/json';

export async function GET() {
  const news = await getNewsService();
  return json(news.all());
}
