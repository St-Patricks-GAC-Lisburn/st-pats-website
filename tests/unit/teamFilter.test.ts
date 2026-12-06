import { describe, expect, it } from 'vitest';
import config from '../../src/data/team-filter.json';
import teams from '../../src/data/teams.json';
import { ClubName } from '../../src/domain/ClubName';
import { Fixture, type FixtureRecord } from '../../src/domain/Fixture';
import { LeagueTable } from '../../src/domain/LeagueTable';
import { SENIOR_RESERVES, TeamFilter } from '../../src/services/TeamFilter';

const club = new ClubName('Naomh Padraig Lisburn');
const filter = new TeamFilter(config, (slug) => `Team ${slug}`);

function fx(over: Partial<FixtureRecord>): Fixture {
  return new Fixture({
    id: 'x', competitionId: 'c', competitionName: 'ACFL Division 2', teamSlug: 'senior-men',
    date: '2027-04-04', time: '14:00', homeTeam: 'Naomh Padraig Lisburn', awayTeam: 'Glenavy', homeScore: null, awayScore: null,
    venue: '', round: '1', referee: '', notes: '', source: 'county', ...over,
  }, club);
}

describe('TeamFilter', () => {
  it('puts the senior men\'s second team ("II") under Senior Reserves', () => {
    expect(filter.keyForFixture(fx({ homeTeam: 'Naomh Padraig Lisburn II', competitionName: 'ACFL Division 3 Reserves' }))).toBe(SENIOR_RESERVES);
    expect(filter.keyForFixture(fx({ awayTeam: 'Naomh Padraig Lisburn II', homeTeam: 'Glenavy' }))).toBe(SENIOR_RESERVES);
  });

  it('recognises reserve competitions from past seasons, where the team has no "II"', () => {
    for (const name of ['ACFL Div 2 Res', 'ACFL Res Div2', 'Res Football Shield', 'Reserve F Shield', 'Reserve Football Shield']) {
      expect(filter.keyForFixture(fx({ competitionName: name })), name).toBe(SENIOR_RESERVES);
    }
  });

  it('keeps first-team senior games, and other teams\' second teams, with their own team', () => {
    expect(filter.keyForFixture(fx({ competitionName: 'ACFL Division 2' }))).toBe('senior-men');
    expect(filter.keyForFixture(fx({ competitionName: 'Intermediate Football Championship' }))).toBe('senior-men');
    expect(filter.keyForFixture(fx({ teamSlug: 'boys-u14-u16', homeTeam: 'Naomh Padraig Lisburn II', competitionName: 'U16 Football League Division 3' }))).toBe('boys-u14-u16');
  });

  it('sorts a reserve league table under Senior Reserves', () => {
    const table = new LeagueTable({ competitionId: 'c', competitionName: 'ACFL Division 3 Reserves', teamSlug: 'senior-men', rows: [{ team: 'Naomh Padraig Lisburn II' } as never] }, club);
    expect(filter.keyForTable(table)).toBe(SENIOR_RESERVES);
    const first = new LeagueTable({ competitionId: 'c', competitionName: 'ACFL Division 2', teamSlug: 'senior-men', rows: [{ team: 'Naomh Padraig Lisburn' } as never] }, club);
    expect(filter.keyForTable(first)).toBe('senior-men');
  });

  it('lists men and boys, then ladies and girls, in the club\'s order, only teams with games', () => {
    const groups = filter.groups(['girls-u14-u16', 'boys-u12-u14', SENIOR_RESERVES, 'senior-ladies', 'senior-men', 'boys-u18-u21']);
    expect(groups.map((g) => g.label)).toEqual(['Men and boys', 'Ladies and girls']);
    expect(groups[0].options.map((o) => o.label)).toEqual(['Senior Men', 'Senior Reserves', 'Boys U21', 'Boys U14']);
    expect(groups[1].options.map((o) => o.label)).toEqual(['Senior Ladies', 'Girls U16']);
  });

  it('never hides a team with games: anything not configured goes under "Other teams"', () => {
    const groups = filter.groups(['senior-men', 'new-team']);
    expect(groups.at(-1)).toEqual({ label: 'Other teams', options: [{ value: 'new-team', label: 'Team new-team' }] });
  });

  it('only lists real teams (plus Senior Reserves), each once', () => {
    const slugs = new Set(teams.map((t) => t.slug));
    for (const option of config.groups.flatMap((g) => g.options)) {
      expect(option.value === SENIOR_RESERVES || slugs.has(option.value), option.value).toBe(true);
    }
  });
});
