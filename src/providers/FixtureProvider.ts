import type { FixtureRecord } from '../domain/Fixture';
import type { LeagueTableRecord } from '../domain/LeagueTable';

/** One county competition the club has a team in (src/data/competitions.json). */
export interface CompetitionConfig {
  /** The county site's competition id (the `compid` in its fixtures URL). */
  id: string;
  name: string;
  /** Which of our team pages this competition belongs to. */
  teamSlug: string;
  /** Which provider fetches it, e.g. "antrim-gaa" or "antrim-lgfa". */
  provider: string;
  season: number;
}

export interface CompetitionData {
  fixtures: FixtureRecord[];
  tables: LeagueTableRecord[];
}

/** Anything that can supply fixtures, results and tables for a competition. */
export interface FixtureProvider {
  readonly name: string;
  fetchCompetition(competition: CompetitionConfig): Promise<CompetitionData>;
}
