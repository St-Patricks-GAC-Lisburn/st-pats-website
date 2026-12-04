import { Fixture, type FixtureRecord } from '../domain/Fixture';
import { LeagueTable, type LeagueTableRecord } from '../domain/LeagueTable';
import { ClubName } from '../domain/ClubName';
import { FixtureOverrideApplier, type FixtureOverrides } from './FixtureOverrideApplier';

/** Shape of src/data/fixtures.json, written by `npm run sync:fixtures`. */
export interface FixturesFile {
  generatedAt: string | null;
  season: number;
  fixtures: FixtureRecord[];
  tables: LeagueTableRecord[];
}

export interface TeamRecord {
  played: number;
  won: number;
  drawn: number;
  lost: number;
}

/** Fixtures, results and league tables for every team, with the club's overrides applied. */
export class FixtureService {
  private readonly fixtures: Fixture[];
  private readonly tables: LeagueTable[];

  constructor(
    private readonly file: FixturesFile,
    overrides: FixtureOverrides,
    private readonly clubName: string,
    private readonly now: () => Date = () => new Date(),
  ) {
    const club = new ClubName(clubName);
    const applied = new FixtureOverrideApplier(overrides, club).apply(file.fixtures);
    this.fixtures = applied
      .map((r) => new Fixture(r, club))
      .sort((a, b) => a.kickOff.getTime() - b.kickOff.getTime());
    this.tables = file.tables.map((t) => new LeagueTable(t, club));
  }

  get season(): number {
    return this.file.season;
  }

  get lastUpdated(): Date | null {
    return this.file.generatedAt ? new Date(this.file.generatedAt) : null;
  }

  all(): Fixture[] {
    return [...this.fixtures];
  }

  upcoming(limit?: number, teamSlug?: string): Fixture[] {
    const list = this.fixtures.filter((f) => f.isUpcoming(this.now()) && (!teamSlug || f.teamSlug === teamSlug));
    return limit ? list.slice(0, limit) : list;
  }

  /** Most recent results first. */
  results(limit?: number, teamSlug?: string): Fixture[] {
    // Finished games, plus postponed games whose date has passed (listed, never counted).
    const list = this.fixtures
      .filter((f) => (f.hasResult || (f.isPostponed && !f.isUpcoming(this.now()))) && (!teamSlug || f.teamSlug === teamSlug))
      .reverse();
    return limit ? list.slice(0, limit) : list;
  }

  forTeam(teamSlug: string): Fixture[] {
    return this.fixtures.filter((f) => f.teamSlug === teamSlug);
  }

  allTables(): LeagueTable[] {
    return [...this.tables];
  }

  tablesForTeam(teamSlug: string): LeagueTable[] {
    return this.tables.filter((t) => t.record.teamSlug === teamSlug);
  }

  /** Competition names a team played in this season, in fixture order. */
  competitionsForTeam(teamSlug: string): string[] {
    return [...new Set(this.forTeam(teamSlug).map((f) => f.competition))];
  }

  /** The next game for a given team (used for the home-page countdown). */
  next(teamSlug: string): Fixture | undefined {
    return this.upcoming(1, teamSlug)[0];
  }

  /** Win / draw / loss counts for a team's completed games. */
  record(teamSlug: string, side?: string): TeamRecord {
    const results = this.results(undefined, teamSlug).filter((f) => f.hasResult && (side === undefined || f.clubTeamSuffix === side));
    return {
      played: results.length,
      won: results.filter((f) => f.outcome === 'win').length,
      drawn: results.filter((f) => f.outcome === 'draw').length,
      lost: results.filter((f) => f.outcome === 'loss').length,
    };
  }

  /**
   * Records split by side: the first team and, where the club enters one, a second team ("II").
   */
  recordsBySide(teamSlug: string): { label: string; record: TeamRecord }[] {
    const sides = [...new Set(this.results(undefined, teamSlug).filter((f) => f.hasResult).map((f) => f.clubTeamSuffix))].sort();
    return sides.map((side) => ({
      label: side === '' ? (sides.length > 1 ? 'First team' : 'Season') : side === 'II' ? 'Second team' : `Team ${side}`,
      record: this.record(teamSlug, side),
    }));
  }

  get club(): string {
    return this.clubName;
  }
}
