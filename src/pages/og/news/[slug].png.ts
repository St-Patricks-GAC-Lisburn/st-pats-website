import type { APIRoute, GetStaticPaths } from 'astro';
import { getNewsService } from '../../../lib/services';
import { ShareImageRenderer } from '../../../services/ShareImageRenderer';

/** One share image per news story: /og/news/<slug>.png (headline and crest on navy). */
export const getStaticPaths: GetStaticPaths = async () => {
  const news = await getNewsService();
  return news.all().map((story) => ({ params: { slug: story.slug }, props: { title: story.title, kicker: story.typeLabel } }));
};

const renderer = new ShareImageRenderer();

export const GET: APIRoute = async ({ props }) => {
  const png = await renderer.png({ title: props.title as string, kicker: props.kicker as string });
  return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } });
};
