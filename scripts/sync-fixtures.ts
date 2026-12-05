/**
 * Pulls fixtures, results and league tables from the county website(s) for every
 * competition in src/data/competitions.json and writes src/data/fixtures.json.
 *
 *   npm run sync:fixtures                         live, from antrim.gaa.ie
 *   npm run sync:fixtures -- --offline tests/data/county-pages   from saved pages (no network)
 *
 * Fixture changes found since the last sync are printed, and written to
 * fixture-changes.txt so the scheduled GitHub job can alert the PRO.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { CountySiteFixtureProvider } from '../src/providers/CountySiteFixtureProvider';
import type { CompetitionConfig, FixtureProvider } from '../src/providers/FixtureProvider';
import type { FixturesFile } from '../src/services/FixtureService';
import { FixtureChangeDetector } from '../src/services/FixtureChangeDetector';
import { FixturesFileBuilder } from '../src/services/FixturesFileBuilder';
import { seasonToArchive } from '../src/services/SeasonArchive';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(root, 'src', 'data');

async function main() {
  const args = process.argv.slice(2);
  const offlineIdx = args.indexOf('--offline');
  const offlineDir = offlineIdx >= 0 ? path.resolve(root, args[offlineIdx + 1]) : null;

  const club = JSON.parse(await readFile(path.join(dataDir, 'club.json'), 'utf8'));
  const competitions: CompetitionConfig[] = JSON.parse(await readFile(path.join(dataDir, 'competitions.json'), 'utf8'));

  const offlineFetch = offlineDir
    ? async (url: string) => {
        const compid = new URL(url).searchParams.get('compid');
        const file = path.join(offlineDir, `${compid}.html`);
        return existsSync(file) ? readFile(file, 'utf8') : '';
      }
    : undefined;

  const providers: Record<string, FixtureProvider> = {
    'antrim-gaa': new CountySiteFixtureProvider({
      name: 'antrim-gaa',
      baseUrl: 'https://antrim.gaa.ie',
      clubName: club.countyListingName,
      fetchHtml: offlineFetch,
    }),
    // Ladies' and girls' competitions: antrimlgfa.ie uses the same page layout
    // (checked against the 2026 club competitions). Ids go in competitions.json
    // with "provider": "antrim-lgfa".
    'antrim-lgfa': new CountySiteFixtureProvider({
      name: 'antrim-lgfa',
      baseUrl: 'https://antrimlgfa.ie',
      clubName: club.countyListingName,
      fetchHtml: offlineFetch,
    }),
  };

  const fixturesPath = path.join(dataDir, 'fixtures.json');
  const previous: FixturesFile | null = existsSync(fixturesPath)
    ? JSON.parse(await readFile(fixturesPath, 'utf8'))
    : null;

  const builder = new FixturesFileBuilder(previous);
  const failures: string[] = [];
  let fetched = 0;

  for (const competition of competitions) {
    const provider = providers[competition.provider];
    try {
      if (!provider) throw new Error(`unknown provider "${competition.provider}"`);
      const data = await provider.fetchCompetition(competition);
      const hadMatches = previous?.fixtures.some((f) => f.competitionId === competition.id) ?? false;
      if (data.fixtures.length === 0 && hadMatches) {
        // A competition can't lose every match; the county page was probably empty or broken.
        throw new Error('page returned no matches (it had some last time)');
      }
      builder.add(competition, data);
      fetched++;
      console.log(`✓ ${competition.name}: ${data.fixtures.length} matches, ${data.tables.length} table(s)`);
    } catch (err) {
      const kept = builder.carryOver(competition);
      failures.push(`${competition.name}: ${(err as Error).message} (kept ${kept} matches from the last sync)`);
    }
  }

  if (fetched === 0) {
    console.error('Nothing fetched; keeping the existing fixtures file.\n' + failures.join('\n'));
    process.exit(1);
  }

  const output = builder.build();

  // A new season in competitions.json: keep last season's results and tables before overwriting them.
  const seasonsDir = path.join(dataDir, 'seasons');
  const archived = existsSync(seasonsDir)
    ? (await readdir(seasonsDir)).map((f) => Number.parseInt(f, 10)).filter(Number.isFinite)
    : [];
  const toArchive = seasonToArchive(previous, output.season, archived);
  if (toArchive !== null && previous) {
    await mkdir(seasonsDir, { recursive: true });
    await writeFile(path.join(seasonsDir, `${toArchive}.json`), JSON.stringify(previous, null, 2) + '\n');
    console.log(`Archived the ${toArchive} season to src/data/seasons/${toArchive}.json before starting ${output.season}.`);
  }

  await writeFile(fixturesPath, JSON.stringify(output, null, 2) + '\n');
  const unchanged = previous !== null && output.generatedAt === previous.generatedAt;
  console.log(`\n${unchanged ? 'No data changes; file left as it was' : 'Wrote'}: ${output.fixtures.length} matches and ${output.tables.length} tables in src/data/fixtures.json`);

  if (previous) {
    const changes = new FixtureChangeDetector().detect(previous.fixtures, output.fixtures);
    const report = changes.map((c) => `- ${c.description}`).join('\n');
    await writeFile(path.join(root, 'fixture-changes.txt'), report);
    // The same changes with old and new details, for the fixture-change graphic (npm run graphics -- changes).
    await writeFile(path.join(root, 'fixture-changes.json'), JSON.stringify(changes, null, 2) + '\n');
    console.log(changes.length ? `\nFixture changes since last sync:\n${report}` : '\nNo fixture changes since last sync.');
  }

  if (failures.length) {
    console.warn('\nSome competitions failed:\n' + failures.join('\n'));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
