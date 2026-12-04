import type { FixtureService, FixturesFile } from './FixtureService';

/**
 * Every season the site has data for: the live one (src/data/fixtures.json) plus
 * frozen past seasons (src/data/seasons/<year>.json). Pages use it for the season
 * selector on /fixtures and the "previous seasons" links on team pages.
 */
export class SeasonArchive {
  private readonly bySeason = new Map<number, FixtureService>();

  constructor(
    public readonly current: FixtureService,
    past: FixtureService[] = [],
  ) {
    for (const s of past) if (s.season !== current.season) this.bySeason.set(s.season, s);
    this.bySeason.set(current.season, current);
  }

  /** Newest first, e.g. [2026, 2025, 2024]. */
  seasons(): number[] {
    return [...this.bySeason.keys()].sort((a, b) => b - a);
  }

  /** Past seasons only (each gets its own /fixtures/<year>/ page). */
  pastSeasons(): number[] {
    return this.seasons().filter((s) => s !== this.current.season);
  }

  forSeason(season: number): FixtureService | undefined {
    return this.bySeason.get(season);
  }

  isCurrent(season: number): boolean {
    return season === this.current.season;
  }

  /** Past seasons in which a team played, newest first. */
  pastSeasonsForTeam(teamSlug: string): number[] {
    return this.pastSeasons().filter((s) => this.bySeason.get(s)!.forTeam(teamSlug).length > 0);
  }

  /** The address of a season's page: /fixtures/ for the live season, /fixtures/<year>/ for past ones. */
  url(season: number, teamSlug?: string): string {
    const path = this.isCurrent(season) ? '/fixtures/' : `/fixtures/${season}/`;
    return teamSlug ? `${path}?team=${encodeURIComponent(teamSlug)}` : path;
  }
}

/**
 * Decides whether the sync must archive the season in fixtures.json before
 * overwriting it: when the competitions now belong to a later season and that
 * season hasn't been archived yet. This is what keeps March from losing a year.
 */
export function seasonToArchive(previous: FixturesFile | null, nextSeason: number, archivedSeasons: number[]): number | null {
  if (!previous || !previous.season || previous.fixtures.length === 0) return null;
  if (nextSeason <= previous.season) return null;
  return archivedSeasons.includes(previous.season) ? null : previous.season;
}
