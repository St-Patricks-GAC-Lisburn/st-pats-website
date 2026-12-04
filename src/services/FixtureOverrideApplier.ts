import type { FixtureRecord } from '../domain/Fixture';
import type { ClubName } from '../domain/ClubName';

/**
 * Identify the match to change either by its county id, or by team + opponent + original date
 * (easier when typing a change by hand or asking an AI agent to do it).
 */
export interface FixtureMatcher {
  fixtureId?: string;
  teamSlug?: string;
  opponent?: string;
  date?: string;
}

export interface FixtureChange {
  match: FixtureMatcher;
  date?: string;
  time?: string;
  venue?: string;
  notes?: string;
  cancelled?: boolean;
}

export type ManualFixture = Omit<FixtureRecord, 'source' | 'id' | 'referee' | 'round' | 'homeScore' | 'awayScore' | 'notes' | 'competitionId'> &
  Partial<Pick<FixtureRecord, 'id' | 'referee' | 'round' | 'homeScore' | 'awayScore' | 'notes' | 'competitionId'>>;

/** Shape of src/data/fixture-overrides.json */
export interface FixtureOverrides {
  changes: FixtureChange[];
  added: ManualFixture[];
}

/**
 * Applies the club's own corrections on top of county data.
 * The override file always wins, so a late change can go live in minutes.
 */
export class FixtureOverrideApplier {
  constructor(
    private readonly overrides: FixtureOverrides,
    private readonly clubName: ClubName,
  ) {}

  apply(fixtures: FixtureRecord[]): FixtureRecord[] {
    const result = fixtures.map((f) => ({ ...f }));

    for (const change of this.overrides.changes) {
      const target = result.find((f) => this.matches(f, change.match));
      if (!target) continue; // stale override: the county may have removed or re-dated the match
      if (change.date) target.date = change.date;
      if (change.time !== undefined) target.time = change.time;
      if (change.venue) target.venue = change.venue;
      if (change.notes !== undefined) target.notes = change.notes;
      if (change.cancelled !== undefined) target.cancelled = change.cancelled;
      target.changed = true;
    }

    for (const added of this.overrides.added) {
      result.push({
        competitionId: 'manual',
        referee: '',
        round: '',
        homeScore: null,
        awayScore: null,
        notes: '',
        ...added,
        id: added.id ?? `manual-${added.teamSlug}-${added.date}-${added.homeTeam}-${added.awayTeam}`,
        source: 'manual',
      });
    }

    return result;
  }

  private matches(f: FixtureRecord, m: FixtureMatcher): boolean {
    if (m.fixtureId) return f.id === m.fixtureId;
    if (m.teamSlug && f.teamSlug !== m.teamSlug) return false;
    if (m.date && f.date !== m.date) return false;
    if (m.opponent) {
      const opponent = this.clubName.matches(f.homeTeam) ? f.awayTeam : f.homeTeam;
      if (!opponent.toLowerCase().includes(m.opponent.toLowerCase())) return false;
    }
    return Boolean(m.teamSlug || m.date || m.opponent);
  }
}
