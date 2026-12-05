import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { CountyFixturePageParser } from '../../src/providers/CountyFixturePageParser';
import type { CompetitionConfig } from '../../src/providers/FixtureProvider';

const club = 'Naomh Padraig Lisburn';
const acfl: CompetitionConfig = { id: '9a2d0fa2-d765-4edc-a7a6-8ad2ab13a25b', name: 'ACFL Division 2', teamSlug: 'senior-men', provider: 'antrim-gaa', season: 2026 };
const html = readFileSync(`tests/data/county-pages/${acfl.id}.html`, 'utf8');

describe('CountyFixturePageParser', () => {
  const data = new CountyFixturePageParser(club).parse(html, acfl);

  it('reads every senior league match the club played', () => {
    expect(data.fixtures).toHaveLength(13);
    expect(data.fixtures.every((f) => f.homeTeam === club || f.awayTeam === club)).toBe(true);
  });

  it('reads dates, times and scores', () => {
    const first = data.fixtures.find((f) => f.id === '54bca85e-cdc9-4064-a393-468c25007751')!;
    expect(first.date).toBe('2026-03-22');
    expect(first.time).toBe('16:00');
    expect(first.homeScore).toBe('3-5');
    expect(first.awayScore).toBe('0-11');
    expect(first.round).toBe('1');
  });

  it('joins a league table split across two HTML tables', () => {
    expect(data.tables).toHaveLength(1);
    const rows = data.tables[0].rows;
    expect(rows.map((r) => r.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(rows.find((r) => r.team === club)).toMatchObject({ position: 7, points: 11, played: 13 });
  });

  it('recognises the club second team ("II")', () => {
    const reserves: CompetitionConfig = { ...acfl, id: 'b0338496-ab18-4281-ab77-963d47d7281a', name: 'ACFL Division 3 Reserves' };
    const res = new CountyFixturePageParser(club).parse(readFileSync(`tests/data/county-pages/${reserves.id}.html`, 'utf8'), reserves);
    expect(res.fixtures.length).toBeGreaterThan(0);
    expect(res.tables[0].rows.some((r) => r.team === `${club} II`)).toBe(true);
  });

  it('reads antrimlgfa.ie pages, keeping only the group the club is in', () => {
    // The LGFA senior league page holds 8 league tables (one per division) in the same layout.
    const ladies: CompetitionConfig = { id: '10936180-f769-4cec-8316-ad6154bdb0dc', name: 'Ladies Senior League', teamSlug: 'senior-ladies', provider: 'antrim-lgfa', season: 2026 };
    const page = readFileSync(`tests/data/county-pages/${ladies.id}.html`, 'utf8');
    const res = new CountyFixturePageParser(club).parse(page, ladies);
    expect(res.fixtures).toHaveLength(12);
    expect(res.fixtures.every((f) => f.homeTeam === club || f.awayTeam === club)).toBe(true);
    expect(res.fixtures.every((f) => f.teamSlug === 'senior-ladies')).toBe(true);
    expect(res.tables).toHaveLength(1);
    expect(res.tables[0].rows.find((r) => r.team === club)).toMatchObject({ position: 3, played: 12, points: 27 });
  });

  it('finds the club table when it is not the first group on an LGFA page', () => {
    const u16: CompetitionConfig = { id: '1bffc44c-70da-4da6-80bc-822240007441', name: 'U16 Ladies League', teamSlug: 'girls-u14-u16', provider: 'antrim-lgfa', season: 2026 };
    const res = new CountyFixturePageParser(club).parse(readFileSync(`tests/data/county-pages/${u16.id}.html`, 'utf8'), u16);
    expect(res.tables).toHaveLength(1);
    expect(res.tables[0].rows[0]).toMatchObject({ position: 1, team: club, points: 27 });
  });

  it('parses county date formats', () => {
    expect(CountyFixturePageParser.parseDate('Sun 22 Mar 2026')).toBe('2026-03-22');
    expect(CountyFixturePageParser.parseDate('Sat 5 Sept 2026')).toBe('2026-09-05');
    expect(CountyFixturePageParser.parseDate('TBC')).toBeNull();
  });
});
