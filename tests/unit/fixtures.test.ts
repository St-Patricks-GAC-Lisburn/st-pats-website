import { describe, expect, it } from 'vitest';
import { FixtureService, type FixturesFile } from '../../src/services/FixtureService';
import type { FixtureRecord } from '../../src/domain/Fixture';
import { GaaScore } from '../../src/domain/GaaScore';
import { FixtureChangeDetector } from '../../src/services/FixtureChangeDetector';

const club = 'Naomh Padraig Lisburn';

function fx(over: Partial<FixtureRecord>): FixtureRecord {
  return {
    id: 'x', competitionId: 'c', competitionName: 'ACFL Division 2', teamSlug: 'senior-men',
    date: '2027-04-04', time: '14:00', homeTeam: club, awayTeam: 'Glenavy', homeScore: null, awayScore: null,
    venue: 'Kirkwoods Road', round: '1', referee: '', notes: '', source: 'county', ...over,
  };
}

const file = (fixtures: FixtureRecord[]): FixturesFile => ({ generatedAt: '2027-03-01T00:00:00Z', season: 2027, fixtures, tables: [] });
const now = () => new Date('2027-04-01T09:00:00');

describe('GaaScore', () => {
  it('totals goals as three points', () => {
    expect(GaaScore.parse('3-5')!.total).toBe(14);
    expect(GaaScore.parse('0-11')!.toString()).toBe('0-11');
    expect(GaaScore.parse('')).toBeNull();
  });
});

describe('Fixture outcome', () => {
  it('works from the club point of view, home or away', () => {
    const svc = new FixtureService(file([
      fx({ id: 'a', date: '2027-03-01', homeTeam: 'Glenavy', awayTeam: club, homeScore: '3-5', awayScore: '0-11' }),
      fx({ id: 'b', date: '2027-03-08', homeScore: '1-10', awayScore: '0-13' }),
      fx({ id: 'c', date: '2027-03-15', homeScore: '0-08', awayScore: '1-12' }),
    ]), { changes: [], added: [] }, club, now);
    const outcomes = Object.fromEntries(svc.all().map((f) => [f.id, f.outcome]));
    expect(outcomes).toEqual({ a: 'loss', b: 'draw', c: 'loss' });
    expect(svc.record('senior-men')).toEqual({ played: 3, won: 0, drawn: 1, lost: 2 });
  });
});

describe('Fixture overrides', () => {
  it('moves a fixture by team, opponent and date, and flags it as changed', () => {
    const svc = new FixtureService(
      file([fx({ id: 'g1' })]),
      { changes: [{ match: { teamSlug: 'senior-men', opponent: 'glenavy', date: '2027-04-04' }, date: '2027-04-05', time: '11:00', venue: 'Glenavy' }], added: [] },
      club, now,
    );
    const f = svc.upcoming()[0];
    expect(f.record).toMatchObject({ date: '2027-04-05', time: '11:00', venue: 'Glenavy', changed: true });
  });

  it('adds manual fixtures such as blitzes, and hides cancelled games from upcoming', () => {
    const svc = new FixtureService(
      file([fx({ id: 'g1' })]),
      {
        changes: [{ match: { fixtureId: 'g1' }, cancelled: true }],
        added: [{ teamSlug: 'boys-u8-u10', competitionName: 'Go Games blitz', date: '2027-04-10', time: '10:00', homeTeam: club, awayTeam: 'Blitz (4 clubs)', venue: 'Kirkwoods Road' }],
      },
      club, now,
    );
    expect(svc.upcoming().map((f) => f.teamSlug)).toEqual(['boys-u8-u10']);
    expect(svc.all().find((f) => f.id === 'g1')!.isCancelled).toBe(true);
  });
});

describe('FixtureChangeDetector', () => {
  it('reports moved and new fixtures', () => {
    const changes = new FixtureChangeDetector().detect(
      [fx({ id: 'g1' })],
      [fx({ id: 'g1', time: '15:30' }), fx({ id: 'g2', date: '2027-04-11' })],
    );
    expect(changes.map((c) => c.id)).toEqual(['g1', 'g2']);
    expect(changes[0].description).toContain('time 14:00 → 15:30');
  });
});
