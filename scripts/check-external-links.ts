/**
 * Checks every link from the built site (dist/) to other websites: the old club site,
 * the county fixture sites, GoDaddy, sponsors, social media. Warns about broken ones
 * but never fails, because a third-party outage shouldn't block anything.
 * Run nightly by .github/workflows/links.yml; locally: npm run build && npm run links:external
 */
import { appendFileSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
// Sites that refuse automated requests (HTTP 403) but work in a browser, so they'd only ever
// report false alarms: social media, and O'Neills (confirmed working by hand, Dec 2026).
const SKIP = /^(https?:\/\/)?(www\.)?(facebook\.com|instagram\.com|x\.com|twitter\.com|youtube\.com|oneills\.com)/i;
// The site's own address (astro.config.mjs "site") isn't an external link.
const OWN_SITE = new URL(readFileSync(path.join(root, 'astro.config.mjs'), 'utf8').match(/site:\s*'([^']+)'/)![1]).host;

function htmlFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? htmlFiles(p) : p.endsWith('.html') ? [p] : [];
  });
}

async function status(url: string): Promise<string> {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: { 'user-agent': 'StPatsLisburnClubSite/1.0 (link check)' },
      signal: AbortSignal.timeout(20_000),
    });
    return res.ok ? 'ok' : `HTTP ${res.status}`;
  } catch (err) {
    return (err as Error).name === 'TimeoutError' ? 'timed out' : (err as Error).message;
  }
}

async function main() {
  const links = new Map<string, Set<string>>(); // url → pages that use it
  for (const file of htmlFiles(dist)) {
    const page = '/' + path.relative(dist, file).replace(/\\/g, '/').replace(/index\.html$/, '');
    // Clickable links only (<a href>), not <link rel="canonical"> and the like.
    for (const m of readFileSync(file, 'utf8').matchAll(/<a\s[^>]*href="(https?:\/\/[^"]+)"/g)) {
      const url = m[1].replace(/&amp;/g, '&');
      if (SKIP.test(url) || new URL(url).host === OWN_SITE) continue;
      if (!links.has(url)) links.set(url, new Set());
      links.get(url)!.add(page);
    }
  }

  const broken: string[] = [];
  for (const [url, pages] of links) {
    const result = await status(url);
    if (result !== 'ok') {
      const where = [...pages].slice(0, 3).join(', ');
      broken.push(`${url} (${result}) on ${where}`);
      console.log(`::warning title=Broken external link::${url} returned ${result} (linked from ${where})`);
    }
  }

  const summary = broken.length
    ? `### ${broken.length} of ${links.size} external links need attention\n\n${broken.map((b) => `- ${b}`).join('\n')}\n`
    : `### All ${links.size} external links work\n`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}

main().catch((err) => {
  console.error(err);
  process.exit(0); // warning-only check
});
