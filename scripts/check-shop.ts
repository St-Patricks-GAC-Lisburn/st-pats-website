/**
 * Compares the GoDaddy store with what the live site's /shop shows, and triggers a
 * Netlify rebuild only when they differ (a product added, hidden, renamed, repriced,
 * moved to another category or given a photo). Run hourly by .github/workflows/rebuild-site.yml.
 *
 *   npm run shop:check              compare, and rebuild if needed
 *   npm run shop:check -- --force   rebuild regardless (the workflow's "Run workflow" button)
 *
 * Environment: GODADDY_PAT (read-only token), NETLIFY_BUILD_HOOK (Netlify build hook URL),
 * SITE_URL (default https://stpatsgac.netlify.app). Without the hook it only reports.
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createShopService } from '../src/lib/shop';
import { ShopSnapshot, type ShopApiJson } from '../src/services/ShopSnapshot';

const root = path.resolve(import.meta.dirname, '..');

/** Locally, read GODADDY_PAT etc. from .env (on GitHub they come from repository secrets). */
function loadDotEnv() {
  const file = path.join(root, '.env');
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const i = line.indexOf('=');
    if (i > 0 && !line.trimStart().startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim();
  }
}

async function triggerRebuild(reason: string) {
  const hook = process.env.NETLIFY_BUILD_HOOK;
  if (!hook) {
    console.log(`Would rebuild (${reason}), but NETLIFY_BUILD_HOOK is not set.`);
    return;
  }
  const res = await fetch(`${hook}?trigger_title=${encodeURIComponent(`Shop check: ${reason}`)}`, { method: 'POST', body: '{}' });
  if (!res.ok) throw new Error(`Netlify build hook returned HTTP ${res.status}`);
  console.log(`Netlify rebuild triggered (${reason}).`);
}

async function main() {
  loadDotEnv();
  if (process.argv.includes('--force')) return triggerRebuild('manual run');

  const token = process.env.GODADDY_PAT;
  if (!token) {
    console.log('GODADDY_PAT is not set, so the store cannot be checked. Nothing to do.');
    return;
  }

  const shop = createShopService({ token, storeId: process.env.GODADDY_STORE_ID });
  const sections = await shop.sections();
  if (!shop.live) {
    // The store couldn't be read just now; don't rebuild the site into its link-only fallback.
    console.log('Could not read the GoDaddy store this time (see the warning above). Trying again next hour.');
    return;
  }

  const siteUrl = (process.env.SITE_URL || 'https://stpatsgac.netlify.app').replace(/\/$/, '');
  const res = await fetch(`${siteUrl}/api/shop.json`, { headers: { 'cache-control': 'no-cache' } });
  if (!res.ok) throw new Error(`${siteUrl}/api/shop.json returned HTTP ${res.status}`);
  const live = ShopSnapshot.fromApi((await res.json()) as ShopApiJson);

  if (live.source !== 'godaddy-commerce') {
    // The live site was built without store data (token missing on Netlify, or GoDaddy was down
    // during that build). Rebuild once now; if Netlify has no token this repeats, so say so clearly.
    console.warn(`The live site shows "${live.source}" instead of live store data. If this repeats, check GODADDY_PAT in Netlify.`);
    return triggerRebuild('live site has no store data');
  }

  const changes = ShopSnapshot.fromSections('godaddy-commerce', sections).diff(live);
  if (changes.length === 0) {
    console.log('The live shop matches GoDaddy. No rebuild needed.');
    return;
  }
  console.log(`The store has changed since the site was built:\n${changes.join('\n')}`);
  await triggerRebuild(`${changes.length} shop change${changes.length === 1 ? '' : 's'}`);
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
