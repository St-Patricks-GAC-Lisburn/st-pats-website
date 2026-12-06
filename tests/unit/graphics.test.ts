import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import path from 'node:path';
import opponentsData from '../../src/data/opponents.json';
import { ClubName } from '../../src/domain/ClubName';
import type { FixtureRecord } from '../../src/domain/Fixture';
import { FixtureService, type FixturesFile } from '../../src/services/FixtureService';
import { FixtureChangeDetector } from '../../src/services/FixtureChangeDetector';
import { OpponentLogoLibrary } from '../../src/services/graphics/OpponentLogoLibrary';
import { GraphicsPlanner } from '../../src/services/graphics/GraphicsPlanner';
import { BrandKit } from '../../src/services/graphics/BrandKit';
import {
  FixtureChangeTemplate, FixturesWeekTemplate, GraphicRenderer, MatchDayTemplate, ResultTemplate, SIZES, VolunteersTemplate,
} from '../../src/services/graphics/GraphicRenderer';

const club = 'Naomh Padraig Lisburn';

function fx(over: Partial<FixtureRecord>): FixtureRecord {
  return {
    id: 'x', competitionId: 'c', competitionName: 'ACFL Division 2', teamSlug: 'senior-men',
    date: '2026-06-17', time: '19:30', homeTeam: club, awayTeam: 'Naomh Séamas', homeScore: null, awayScore: null,
    venue: 'Kirkwoods Park', round: '1', referee: '', notes: '', source: 'county', ...over,
  };
}

const names: Record<string, string> = { 'senior-men': 'Senior Men', 'senior-ladies': 'Senior Ladies' };
const planner = (fixtures: FixtureRecord[]) =>
  new GraphicsPlanner(
    new FixtureService({ generatedAt: null, season: 2026, fixtures, tables: [] } as FixturesFile, { changes: [], added: [] }, club),
    (s) => names[s] ?? s,
    new ClubName(club),
  );

describe('OpponentLogoLibrary', () => {
  const lib = new OpponentLogoLibrary([{ name: "St. Mary's Aghagallon", logo: '/opponents/aghagallon.png' }, { name: 'Naomh Séamas', logo: null }]);

  it('matches names loosely, including second teams', () => {
    expect(lib.logoFor("St Marys Aghagallon II")).toBe('/opponents/aghagallon.png');
    expect(lib.logoFor('Naomh Seamas')).toBeNull();
  });

  it('makes initials from the first name, skipping CLG/GAC and team numbers', () => {
    expect(OpponentLogoLibrary.initials('Naomh Séamas')).toBe('NS');
    expect(OpponentLogoLibrary.initials("Naomh Treasa CLG / St Teresa's GAC")).toBe('NT');
    expect(OpponentLogoLibrary.initials('Ciceam Ard Eoin')).toBe('CAE');
    expect(OpponentLogoLibrary.initials("Naomh Úna CLG / St Agnes' GAC II")).toBe('NU');
  });

  it("shows an amalgamation with its member clubs' crests", () => {
    const am = new OpponentLogoLibrary([
      { name: 'Éire Óg', logo: '/opponents/eire-og.png' },
      { name: "Naomh Úna CLG / St Agnes' GAC", logo: '/opponents/naomh-una-clg.png' },
      { name: 'Naomh Séamas', logo: null },
      { name: 'Eire Og / St Agnes', logo: null, clubs: ['Éire Óg', "Naomh Úna CLG / St Agnes' GAC"] },
      { name: 'Half Known Gaels', logo: null, clubs: ['Éire Óg', 'Naomh Séamas'] },
      { name: 'Unknown Gaels', logo: null, clubs: ['Naomh Séamas'] },
    ]);
    expect(am.logosFor('Eire Og / St Agnes II')).toEqual(['/opponents/eire-og.png', '/opponents/naomh-una-clg.png']);
    expect(am.logosFor('Half Known Gaels')).toEqual(['/opponents/eire-og.png']);
    expect(am.missing(['Eire Og / St Agnes', 'Unknown Gaels'])).toEqual(['Unknown Gaels']);
  });

  it('maps a crest to its small web version, and every crest has one (npm run crests)', () => {
    expect(OpponentLogoLibrary.webLogo('/opponents/naomh-seamas.png')).toBe('/opponents/web/naomh-seamas.webp');
    const missing = opponentsData.clubs.filter((c) => c.logo && !existsSync(path.join('public', OpponentLogoLibrary.webLogo(c.logo))));
    const noMaster = opponentsData.clubs.filter((c) => c.logo && !existsSync(path.join('assets', c.logo)));
    expect(noMaster.map((c) => c.name), 'full-size crest missing from assets/').toEqual([]);
    expect(missing.map((c) => c.name)).toEqual([]);
  });

  it('lists opponents still without a logo, once each', () => {
    expect(lib.missing(['Naomh Séamas', 'Naomh Seamas II', "St Mary's Aghagallon"])).toEqual(['Naomh Séamas']);
  });
});

describe('GraphicsPlanner', () => {
  it('takes every team’s games from Monday to Sunday, from St Pats’ side', () => {
    const p = planner([
      fx({ id: 'mon', date: '2026-06-15' }),
      fx({ id: 'sun', date: '2026-06-21', teamSlug: 'senior-ladies', homeTeam: 'Gort na Móna CLG', awayTeam: club }),
      fx({ id: 'next', date: '2026-06-22' }),
      fx({ id: 'bye', date: '2026-06-16', awayTeam: '' }),
    ]);
    const { start, end, games } = p.weekGames('2026-06-18');
    expect([start, end]).toEqual(['2026-06-15', '2026-06-21']);
    expect(games.map((g) => g.id)).toEqual(['mon', 'sun']);
    expect(games[1]).toMatchObject({ team: 'Senior Ladies', opponent: 'Gort na Móna CLG', home: false });
  });

  it('splits a busy week into pages', () => {
    const p = planner(Array.from({ length: 8 }, (_, i) => fx({ id: `g${i}`, date: '2026-06-17', time: `1${i}:00` })));
    expect(p.weekPages('2026-06-17', 6).map((w) => [w.page, w.pages, w.games.length])).toEqual([[1, 2, 6], [2, 2, 2]]);
  });

  it('gives results from St Pats’ side, including walkovers', () => {
    const p = planner([
      fx({ id: 'w', date: '2026-06-20', homeScore: '1-08', awayScore: '2-10', homeTeam: 'Naomh Séamas', awayTeam: club }),
      fx({ id: 'wo', date: '2026-06-19', homeScore: '-', awayScore: '(C)' }),
    ]);
    const [win, walkover] = p.results('2026-06-21');
    expect(win).toMatchObject({ ourScore: '2-10', theirScore: '1-08', outcome: 'win', walkover: false });
    expect(walkover).toMatchObject({ outcome: 'win', walkover: true });
  });

  it('turns detected changes into before/after graphics data', () => {
    const before = fx({ id: 'm', date: '2026-06-17', time: '19:30' });
    const after = fx({ id: 'm', date: '2026-06-18', time: '20:00' });
    const detected = new FixtureChangeDetector().detect([before], [after]);
    expect(detected[0]).toMatchObject({ kind: 'moved', previous: { date: '2026-06-17' }, fixture: { date: '2026-06-18' } });
    const [change] = planner([after]).changes(detected);
    expect(change).toMatchObject({ kind: 'moved', before: { date: '2026-06-17', time: '19:30' }, game: { date: '2026-06-18', time: '20:00' } });
  });
});

describe('GraphicRenderer', () => {
  const renderer = new GraphicRenderer({ kit: new BrandKit(), logos: new OpponentLogoLibrary([]), site: 'stpatsgac.com' });
  const game = { id: 'g', team: 'Senior Men', opponent: 'Naomh Séamas', home: true, competition: 'ACFL Division 2', date: '2026-06-17', time: '19:30', venue: 'Kirkwoods Park' };
  const pngSize = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];

  it('draws the sponsor in the footer when there is one', async () => {
    const withSponsor = new GraphicRenderer({ kit: new BrandKit(), logos: new OpponentLogoLibrary([]), site: 'stpatsgac.com', sponsor: { name: 'Draynes Farm', logo: '/sponsors/draynes-farm.jpg', width: 216, height: 160 } });
    const png = await withSponsor.render(new MatchDayTemplate(), game, 'feed');
    expect(pngSize(png)).toEqual([SIZES.feed.width, SIZES.feed.height]);
  }, 30_000);

  it('draws every graphic at feed and story size', async () => {
    const cases = [
      [new FixturesWeekTemplate(), { start: '2026-06-15', end: '2026-06-21', games: [game], page: 1, pages: 1 }],
      [new MatchDayTemplate(), game],
      [new ResultTemplate(), { ...game, ourScore: '2-10', theirScore: '1-08', outcome: 'win', walkover: false }],
      [new FixtureChangeTemplate(), { game, before: { date: '2026-06-16', time: '19:00', venue: 'Kirkwoods Park' }, kind: 'moved' }],
      [new VolunteersTemplate(), { areas: ['The club lotto'] }],
    ] as const;
    for (const [template, data] of cases) {
      for (const size of ['feed', 'story'] as const) {
        const png = await renderer.render(template as never, data as never, size);
        expect(pngSize(png), `${template.name} ${size}`).toEqual([SIZES[size].width, SIZES[size].height]);
      }
    }
  }, 30_000);
});
