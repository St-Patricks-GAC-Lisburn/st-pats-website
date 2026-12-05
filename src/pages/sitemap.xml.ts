import type { APIRoute } from 'astro';
import { buildSitemap } from '../lib/sitemap';

export const GET: APIRoute = async ({ site }) =>
  new Response((await buildSitemap(site)).xml(), { headers: { 'content-type': 'application/xml; charset=utf-8' } });
