import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { Fixture, type FixtureRecord } from '../../src/domain/Fixture';
import { ClubName } from '../../src/domain/ClubName';
import { FixtureService, type FixturesFile } from '../../src/services/FixtureService';

const club = 'Naomh Padraig Lisburn';
const name = new ClubName(club);

function fx(over: Partial<FixtureRecord>): Fixture {
  return new Fixture({
    id: 'x', competitionId: 'c', competitionName: 'League', teamSlug: 'senior-men',
    date: '2026-04-04', time: '14:00', homeTeam: club, awayTeam: 'Glenavy', homeScore: null, awayScore: null,
    venue: '', round: '1', referee: '', notes: '', source: 'county', ...over,
  }, name);
}

describe('Fixture state, as the county sites list matches', () => {
  it('a walkover: "(C)" marks the team that conceded', () => {
    const theyConceded = fx({ homeTeam: 'Laochra Loch Lao', awayTeam: club, homeScore: '(C)', awayScore: '-' });
    expect([theyConceded.state, theyConceded.concededBy, theyConceded.outcome, theyConceded.hasResult]).toEqual(['conceded', 'them', 'win', true]);
    const weConceded = fx({ homeTeam: "St. Mary's Aghagallon", awayTeam: club, homeScore: '-', awayScore: '(C)' });
    expect([weConceded.concededBy, weConceded.outcome]).toEqual(['us', 'loss']);
  });

  it('postponed games are listed but never counted', () => {
    const p = fx({ homeScore: '(P)', awayScore: '(P)', date: '2024-08-21' });
    expect([p.state, p.hasResult, p.outcome]).toEqual(['postponed', false, null]);
  });

  it('byes (no opponent, or TBC) are not matches', () => {
    expect(fx({ awayTeam: '', homeScore: '---', awayScore: '---' }).state).toBe('bye');
    expect(fx({ awayTeam: 'TBC', homeScore: '0-0', awayScore: '0-0' }).state).toBe('bye');
  });

  it('0-0 v 0-0 against a real opponent is a draw, as the county tables count it', () => {
    const d = fx({ homeScore: '0-0', awayScore: '0-0' });
    expect([d.state, d.outcome]).toEqual(['played', 'draw']);
  });

  it('a future game with no score is scheduled', () => {
    expect(fx({ homeScore: '---', awayScore: '---' }).state).toBe('scheduled');
  });
});

/**
 * Data check over every season: the club's W/D/L worked out from its fixtures must match
 * the county's own league table. Exceptions are gaps in the county data, not our rules.
 */
const KNOWN_COUNTY_GAPS: Record<string, string> = {
  '2026|U16 Football League Division 2|': 'County reset this table to P0 when it replaced the league with the "Revised" division',
  '2018|AC Senior Football Leagues 2|': 'County table has 18 games; its fixture listing shows only 13',
  '2025|U14 League|': 'County table has 12 games; its fixture listing shows 11',
};

describe('league tables agree with our results (all seasons)', () => {
  const files = ['src/data/fixtures.json', ...readdirSync('src/data/seasons').map((f) => `src/data/seasons/${f}`)];
  const disagreements: string[] = [];
  let checked = 0;

  for (const path of files) {
    const file: FixturesFile = JSON.parse(readFileSync(path, 'utf8'));
    const service = new FixtureService(file, { changes: [], added: [] }, club);
    for (const table of file.tables) {
      for (const row of table.rows.filter((r) => name.matches(r.team))) {
        const suffix = name.suffix(row.team) ?? '';
        const key = `${file.season}|${table.competitionName}|${suffix}`;
        if (KNOWN_COUNTY_GAPS[key]) continue;
        const results = service.all().filter((f) => f.record.competitionId === table.competitionId && f.clubTeamSuffix === suffix && f.hasResult);
        const count = (o: string) => results.filter((f) => f.outcome === o).length;
        const ours = `P${results.length} W${count('win')} D${count('draw')} L${count('loss')}`;
        const theirs = `P${row.played} W${row.won} D${row.drawn} L${row.lost}`;
        checked++;
        if (ours !== theirs) disagreements.push(`${key}: table ${theirs}, ours ${ours}`);
      }
    }
  }

  it(`checks every club league table (${checked} tables)`, () => {
    expect(checked).toBeGreaterThan(40);
    expect(disagreements).toEqual([]);
  });
});
