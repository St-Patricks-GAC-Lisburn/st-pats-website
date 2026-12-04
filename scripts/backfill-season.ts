/**
 * Builds a past season's results and league tables from the county websites and writes
 * src/data/seasons/<year>.json, so it appears at /fixtures/<year>/ and on team pages.
 *
 *   npm run season:backfill -- 2025 --dry-run   list the club's competitions and team pages only
 *   npm run season:backfill -- 2025             fetch them and write the season file
 *   npm run season:backfill -- 2025 --force     replace an existing season file
 *
 * It looks through every club competition that season on antrim.gaa.ie and antrimlgfa.ie,
 * keeps those the club played in, and files each under a team page by its age grade
 * (CompetitionTeamMatcher). Competitions with no team page are reported and left out.
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { CountySiteFixtureProvider } from '../src/providers/CountySiteFixtureProvider';
import { CountyFixturePageParser } from '../src/providers/CountyFixturePageParser';
import type { CompetitionConfig } from '../src/providers/FixtureProvider';
import { CompetitionTeamMatcher, type CountyBody } from '../src/services/CompetitionTeamMatcher';
import { FixturesFileBuilder } from '../src/services/FixturesFileBuilder';
import type { FixturesFile } from '../src/services/FixtureService';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(root, 'src', 'data');
const USER_AGENT = 'StPatsLisburnClubSite/1.0 (club website fixtures sync)';
const PAUSE_MS = 400; // be polite to the county sites

const SITES: { body: CountyBody; provider: string; baseUrl: string }[] = [
  { body: 'gaa', provider: 'antrim-gaa', baseUrl: 'https://antrim.gaa.ie' },
  { body: 'lgfa', provider: 'antrim-lgfa', baseUrl: 'https://antrimlgfa.ie' },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchHtml(url: string): Promise<string> {
  await sleep(PAUSE_MS);
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
  return res.text();
}

/** "Antrim - u16 league 2026" → "U16 league 2026" (LGFA prefixes every name with the county). */
function cleanName(name: string): string {
  const n = name.replace(/^Antrim\s*-\s*/i, '').trim();
  return n.charAt(0).toUpperCase() + n.slice(1);
}

async function main() {
  const args = process.argv.slice(2);
  const season = Number(args.find((a) => /^\d{4}$/.test(a)));
  const dryRun = args.includes('--dry-run');
  if (!season) throw new Error('Give a season, e.g. npm run season:backfill -- 2025');

  const club = JSON.parse(await readFile(path.join(dataDir, 'club.json'), 'utf8'));
  const live: FixturesFile = JSON.parse(await readFile(path.join(dataDir, 'fixtures.json'), 'utf8'));
  if (season === live.season) throw new Error(`${season} is the live season (src/data/fixtures.json); it's archived automatically when the next season starts.`);
  const target = path.join(dataDir, 'seasons', `${season}.json`);
  if (existsSync(target) && !dryRun && !args.includes('--force')) {
    console.log(`src/data/seasons/${season}.json already exists. Use --force to rebuild it.`);
    return;
  }

  const parser = new CountyFixturePageParser(club.countyListingName);
  const matcher = new CompetitionTeamMatcher();
  const builder = new FixturesFileBuilder(null);
  const leftOut: string[] = [];
  const nameVariants = new Set<string>();

  for (const site of SITES) {
    const index = parse(await fetchHtml(`${site.baseUrl}/fixtures?comptype=club&season=${season}`));
    const options = index.querySelectorAll('select[name=compid] option').filter((o) => o.getAttribute('value'));
    console.log(`\n${site.baseUrl}: ${options.length} club competitions in ${season}`);

    const provider = new CountySiteFixtureProvider({ name: site.provider, baseUrl: site.baseUrl, clubName: club.countyListingName, fetchHtml });
    for (const o of options) {
      const countyName = o.text.trim();
      const probe: CompetitionConfig = { id: o.getAttribute('value')!, name: cleanName(countyName), teamSlug: '', provider: site.provider, season };
      const html = await fetchHtml(provider.urlFor(probe, 'results'));

      // Spot near-misses of the club's name (e.g. a different spelling in older seasons).
      for (const el of parse(html).querySelectorAll('.fixteamhome, .fixteamaway, table.leaguetable td')) {
        const t = el.text.trim();
        if (/lisburn/i.test(t) && /p[aá]draig|patrick/i.test(t)) nameVariants.add(t);
      }

      const found = parser.parse(html, probe);
      if (!found.fixtures.length && !found.tables.length) continue;

      const teamSlug = matcher.teamFor(countyName, site.body);
      if (!teamSlug) {
        leftOut.push(`${countyName} (${found.fixtures.length} matches): no team page for it`);
        continue;
      }
      const competition = { ...probe, teamSlug };
      console.log(`  ✓ ${competition.name} → ${teamSlug}`);
      if (dryRun) continue;
      builder.add(competition, await provider.fetchCompetition(competition));
    }
  }

  if (nameVariants.size) console.log(`\nClub names seen: ${[...nameVariants].join(' | ')}`);
  if (leftOut.length) console.log(`\nLeft out:\n  ${leftOut.join('\n  ')}`);
  if (dryRun) return;

  const output = builder.build();
  output.season = season;
  if (output.fixtures.length === 0) {
    console.log(`\nNo ${season} matches found for the club; nothing written.`);
    return;
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(output, null, 2) + '\n');
  console.log(`\nWrote ${output.fixtures.length} matches and ${output.tables.length} tables to src/data/seasons/${season}.json`);
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
