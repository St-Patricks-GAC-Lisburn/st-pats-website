import { describe, expect, it } from 'vitest';
import { FixtureService, type FixturesFile } from '../../src/services/FixtureService';
import { SeasonArchive, seasonToArchive } from '../../src/services/SeasonArchive';
import type { FixtureRecord } from '../../src/domain/Fixture';

const club = 'Naomh Padraig Lisburn';

function fx(over: Partial<FixtureRecord>): FixtureRecord {
  return {
    id: 'x', competitionId: 'c', competitionName: 'ACFL Division 2', teamSlug: 'senior-men',
    date: '2026-04-04', time: '14:00', homeTeam: club, awayTeam: 'Glenavy', homeScore: '1-10', awayScore: '0-8',
    venue: 'Kirkwoods Road', round: '1', referee: '', notes: '', source: 'county', ...over,
  };
}

const file = (season: number, fixtures: FixtureRecord[]): FixturesFile => ({ generatedAt: `${season}-10-01T00:00:00Z`, season, fixtures, tables: [] });
const service = (f: FixturesFile) => new FixtureService(f, { changes: [], added: [] }, club);

describe('SeasonArchive', () => {
  const archive = new SeasonArchive(service(file(2026, [fx({ id: 'a' })])), [
    service(file(2024, [fx({ id: 'b', date: '2024-05-01', teamSlug: 'boys-u14-u16' })])),
    service(file(2025, [fx({ id: 'c', date: '2025-05-01' })])),
  ]);

  it('lists seasons newest first and knows which is live', () => {
    expect(archive.seasons()).toEqual([2026, 2025, 2024]);
    expect(archive.pastSeasons()).toEqual([2025, 2024]);
    expect(archive.isCurrent(2026)).toBe(true);
    expect(archive.forSeason(2024)!.all().map((f) => f.id)).toEqual(['b']);
  });

  it('links the live season to /fixtures/ and past seasons to /fixtures/<year>/, keeping the team', () => {
    expect(archive.url(2026)).toBe('/fixtures/');
    expect(archive.url(2025, 'senior-men')).toBe('/fixtures/2025/?team=senior-men');
  });

  it('finds the past seasons a team played in', () => {
    expect(archive.pastSeasonsForTeam('senior-men')).toEqual([2025]);
    expect(archive.pastSeasonsForTeam('boys-u14-u16')).toEqual([2024]);
    expect(archive.pastSeasonsForTeam('senior-ladies')).toEqual([]);
  });

  it('prefers the live file if a past file has the same season', () => {
    const a = new SeasonArchive(service(file(2026, [fx({ id: 'live' })])), [service(file(2026, [fx({ id: 'stale' })]))]);
    expect(a.seasons()).toEqual([2026]);
    expect(a.current.all()[0].id).toBe('live');
  });
});

describe('seasonToArchive', () => {
  const previous = file(2026, [fx({})]);

  it('archives the old season when the competitions move on to a new one', () => {
    expect(seasonToArchive(previous, 2027, [])).toBe(2026);
  });

  it('does nothing mid-season, when already archived, or with nothing to keep', () => {
    expect(seasonToArchive(previous, 2026, [])).toBeNull();
    expect(seasonToArchive(previous, 2027, [2026])).toBeNull();
    expect(seasonToArchive(file(2026, []), 2027, [])).toBeNull();
    expect(seasonToArchive(null, 2027, [])).toBeNull();
  });
});
