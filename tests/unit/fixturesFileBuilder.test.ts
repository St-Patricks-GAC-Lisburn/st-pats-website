import { describe, expect, it } from 'vitest';
import { FixturesFileBuilder } from '../../src/services/FixturesFileBuilder';
import type { FixturesFile } from '../../src/services/FixtureService';
import type { FixtureRecord } from '../../src/domain/Fixture';
import type { CompetitionConfig } from '../../src/providers/FixtureProvider';

const club = 'Naomh Padraig Lisburn';
const league: CompetitionConfig = { id: 'league', name: 'ACFL Division 2', teamSlug: 'senior-men', provider: 'antrim-gaa', season: 2027 };
const ladies: CompetitionConfig = { id: 'ladies', name: 'Ladies Senior League', teamSlug: 'senior-ladies', provider: 'antrim-lgfa', season: 2027 };

function fx(over: Partial<FixtureRecord>): FixtureRecord {
  return {
    id: 'x', competitionId: 'league', competitionName: 'ACFL Division 2', teamSlug: 'senior-men',
    date: '2027-04-04', time: '14:00', homeTeam: club, awayTeam: 'Glenavy', homeScore: null, awayScore: null,
    venue: 'Kirkwoods Road', round: '1', referee: '', notes: '', source: 'county', ...over,
  };
}

const menGame = fx({ id: 'm1' });
const ladiesGame = fx({ id: 'l1', competitionId: 'ladies', competitionName: 'Ladies Senior League', teamSlug: 'senior-ladies', date: '2027-04-11' });
const ladiesTable = { competitionId: 'ladies', competitionName: 'Ladies Senior League', teamSlug: 'senior-ladies', rows: [] };

const previous: FixturesFile = { generatedAt: '2027-04-01T08:00:00.000Z', season: 2027, fixtures: [menGame, ladiesGame], tables: [ladiesTable] };
const later = new Date('2027-04-01T12:00:00Z');

describe('FixturesFileBuilder', () => {
  it('keeps the previous timestamp when nothing changed, so there is nothing to commit', () => {
    const b = new FixturesFileBuilder(previous);
    b.add(league, { fixtures: [menGame], tables: [] });
    b.add(ladies, { fixtures: [ladiesGame], tables: [ladiesTable] });
    expect(b.build(later)).toEqual(previous);
  });

  it('stamps a new time when a fixture changed', () => {
    const b = new FixturesFileBuilder(previous);
    b.add(league, { fixtures: [{ ...menGame, time: '15:00' }], tables: [] });
    b.add(ladies, { fixtures: [ladiesGame], tables: [ladiesTable] });
    expect(b.build(later).generatedAt).toBe(later.toISOString());
  });

  it('keeps last sync data for a competition that failed to fetch', () => {
    const b = new FixturesFileBuilder(previous);
    b.add(league, { fixtures: [menGame], tables: [] });
    expect(b.carryOver(ladies)).toBe(1);
    const out = b.build(later);
    expect(out.fixtures.map((f) => f.id)).toEqual(['m1', 'l1']);
    expect(out.tables).toEqual([ladiesTable]);
    expect(out.generatedAt).toBe(previous.generatedAt);
  });

  it('sorts fixtures by date and time and works on a first sync', () => {
    const b = new FixturesFileBuilder(null);
    b.add(ladies, { fixtures: [ladiesGame], tables: [] });
    b.add(league, { fixtures: [menGame], tables: [] });
    expect(b.carryOver(league)).toBe(0);
    const out = b.build(later);
    expect(out.fixtures.map((f) => f.id)).toEqual(['m1', 'l1']);
    expect(out.generatedAt).toBe(later.toISOString());
    expect(out.season).toBe(2027);
  });
});
