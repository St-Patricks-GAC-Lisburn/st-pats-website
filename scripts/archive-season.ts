/**
 * Copies the live season (src/data/fixtures.json) to src/data/seasons/<year>.json, so its
 * results and tables stay on the site after the next season starts. The fixtures sync
 * does this by itself when the season in competitions.json changes; this is the manual way.
 *
 *   npm run season:archive             archive the season in fixtures.json
 *   npm run season:archive -- --force  overwrite an existing archive of that season
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FixturesFile } from '../src/services/FixtureService';

const root = path.resolve(import.meta.dirname, '..');
const dataDir = path.join(root, 'src', 'data');

async function main() {
  const file: FixturesFile = JSON.parse(await readFile(path.join(dataDir, 'fixtures.json'), 'utf8'));
  if (!file.season || file.fixtures.length === 0) throw new Error('fixtures.json has no season data to archive.');
  const target = path.join(dataDir, 'seasons', `${file.season}.json`);
  if (existsSync(target) && !process.argv.includes('--force')) {
    console.log(`The ${file.season} season is already archived (src/data/seasons/${file.season}.json). Use --force to replace it.`);
    return;
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(file, null, 2) + '\n');
  console.log(`Archived ${file.fixtures.length} matches and ${file.tables.length} tables to src/data/seasons/${file.season}.json.`);
}

main().catch((err) => {
  console.error((err as Error).message);
  process.exit(1);
});
