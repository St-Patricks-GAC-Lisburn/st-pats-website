/**
 * Club-branded social media graphics from the site's own fixtures data, saved as PNGs
 * in graphics/ (git-ignored) for posting on Instagram and Facebook. No photos of people.
 *
 *   npm run graphics -- week                      Monday post (all teams) + a match-day poster per game, this week
 *   npm run graphics -- week --date 2026-06-15    the week containing that date
 *   npm run graphics -- results [--date ...]      a result graphic for each game in the 7 days up to the date
 *   npm run graphics -- changes                   moved / new / off games from the last fixtures sync
 *   npm run graphics -- volunteers                "Volunteers wanted"
 *   npm run graphics -- logos                     which opponents still need a crest (assets/opponents/)
 *
 * Every graphic is made at feed (1080x1350) and story (1080x1920) size.
 */
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import club from '../src/data/club.json';
import teams from '../src/data/teams.json';
import fixtures from '../src/data/fixtures.json';
import overrides from '../src/data/fixture-overrides.json';
import volunteering from '../src/data/volunteering.json';
import opponents from '../src/data/opponents.json';
import sponsors from '../src/data/sponsors.json';
import { ClubName } from '../src/domain/ClubName';
import type { TeamRecord } from '../src/domain/Team';
import { FixtureService, type FixturesFile } from '../src/services/FixtureService';
import type { FixtureOverrides } from '../src/services/FixtureOverrideApplier';
import type { DetectedChange } from '../src/services/FixtureChangeDetector';
import { TeamService } from '../src/services/TeamService';
import { SponsorService } from '../src/services/SponsorService';
import { BrandKit } from '../src/services/graphics/BrandKit';
import { OpponentLogoLibrary } from '../src/services/graphics/OpponentLogoLibrary';
import { GAMES_PER_PAGE, GraphicsPlanner } from '../src/services/graphics/GraphicsPlanner';
import {
  FixtureChangeTemplate, FixturesWeekTemplate, GraphicRenderer, MatchDayTemplate, ResultTemplate, VolunteersTemplate,
  type GraphicSize, type GraphicTemplate,
} from '../src/services/graphics/GraphicRenderer';

const root = path.resolve(import.meta.dirname, '..');
const outRoot = path.join(root, 'graphics');
const SIZES: GraphicSize[] = ['feed', 'story'];

const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const today = () => new Date().toISOString().slice(0, 10);

async function main() {
  const [command = 'week', ...rest] = process.argv.slice(2);
  const dateArg = rest[rest.indexOf('--date') + 1];
  const date = rest.includes('--date') && /^\d{4}-\d{2}-\d{2}$/.test(dateArg ?? '') ? dateArg : today();

  const clubName = new ClubName(club.countyListingName);
  const fixtureService = new FixtureService(fixtures as FixturesFile, overrides as FixtureOverrides, club.countyListingName);
  const teamService = new TeamService(teams as TeamRecord[]);
  const planner = new GraphicsPlanner(fixtureService, (s) => teamService.nameFor(s), clubName);
  const logos = new OpponentLogoLibrary(opponents.clubs);
  const site = new URL(readFileSync(path.join(root, 'astro.config.mjs'), 'utf8').match(/site:\s*'([^']+)'/)![1]).host;
  const sponsor = new SponsorService(sponsors).onGraphics()?.record;
  const renderer = new GraphicRenderer({ kit: new BrandKit(root), logos, site, sponsor });

  let written = 0;
  const save = async <T>(folder: string, name: string, template: GraphicTemplate<T>, data: T) => {
    const dir = path.join(outRoot, folder);
    await mkdir(dir, { recursive: true });
    for (const size of SIZES) {
      await writeFile(path.join(dir, `${name}-${size}.png`), await renderer.render(template, data, size));
      written++;
    }
  };

  switch (command) {
    case 'week': {
      const { start, games } = planner.weekGames(date);
      if (!games.length) return console.log(`No games in the week of ${start}. (Try --date with a date in the season.)`);
      const folder = `week-${start}`;
      for (const size of SIZES) {
        for (const page of planner.weekPages(date, GAMES_PER_PAGE[size])) {
          const name = `games-this-week${page.pages > 1 ? `-${page.page}-of-${page.pages}` : ''}`;
          await mkdir(path.join(outRoot, folder), { recursive: true });
          await writeFile(path.join(outRoot, folder, `${name}-${size}.png`), await renderer.render(new FixturesWeekTemplate(), page, size));
          written++;
        }
      }
      for (const g of games) await save(folder, `match-day-${g.date}-${slug(g.team)}-v-${slug(g.opponent)}`, new MatchDayTemplate(), g);
      console.log(`${games.length} games in the week of ${start}.`);
      const missing = logos.missing(games.map((g) => g.opponent));
      if (missing.length) console.log(`No crest yet for: ${missing.join(', ')} (initials used). See npm run graphics -- logos.`);
      console.log(`${written} images in graphics/${folder}/`);
      break;
    }
    case 'results': {
      const results = planner.results(date);
      if (!results.length) return console.log(`No results in the 7 days up to ${date}.`);
      for (const r of results) await save(`results-${date}`, `result-${r.date}-${slug(r.team)}-v-${slug(r.opponent)}`, new ResultTemplate(), r);
      console.log(`${results.length} results → ${written} images in graphics/results-${date}/`);
      break;
    }
    case 'changes': {
      const file = path.join(root, 'fixture-changes.json');
      const detected: DetectedChange[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
      if (!detected.length) return console.log('No fixture changes from the last sync (fixture-changes.json is empty or missing).');
      for (const c of planner.changes(detected)) await save(`changes-${today()}`, `${c.kind}-${c.game.date}-${slug(c.game.team)}-v-${slug(c.game.opponent)}`, new FixtureChangeTemplate(), c);
      console.log(`${detected.length} changes → ${written} images in graphics/changes-${today()}/`);
      break;
    }
    case 'volunteers': {
      await save('volunteers', 'volunteers-wanted', new VolunteersTemplate(), { areas: volunteering.areas.map((a) => a.label) });
      console.log(`${written} images in graphics/volunteers/`);
      break;
    }
    case 'logos': {
      const all = opponents.clubs.map((c) => c.name);
      const missing = logos.missing(all);
      console.log(`${all.length - missing.length} of ${all.length} clubs have a crest.`);
      if (missing.length) console.log(`Still needed (add the PNG to assets/opponents/, set "logo" in src/data/opponents.json, then npm run crests):\n- ${missing.join('\n- ')}`);
      break;
    }
    default:
      console.log('Use: npm run graphics -- week | results | changes | volunteers | logos   [--date yyyy-mm-dd]');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
