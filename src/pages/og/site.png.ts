import type { APIRoute } from 'astro';
import { clubInfo } from '../../lib/services';
import { ShareImageRenderer } from '../../services/ShareImageRenderer';

/** The default share image for pages without their own. */
export const GET: APIRoute = async () => {
  const png = await new ShareImageRenderer().png({ title: clubInfo.heroLine, kicker: clubInfo.tagline });
  return new Response(new Uint8Array(png), { headers: { 'content-type': 'image/png' } });
};
