import type { Fixture } from '../domain/Fixture';
import type { LeagueTable } from '../domain/LeagueTable';

/** The Senior Men's second team, shown as its own choice in the fixtures filter. */
export const SENIOR_RESERVES = 'senior-reserves';

export interface TeamFilterOption {
  value: string;
  label: string;
}

export interface TeamFilterGroup {
  label: string;
  options: TeamFilterOption[];
}

/** src/data/team-filter.json */
export interface TeamFilterConfig {
  groups: TeamFilterGroup[];
}

/** Reserve competitions have been named "Reserves", "Reserve F Shield", "ACFL Div 2 Res", "Res Football Shield" … */
const RESERVE_COMPETITION = /\bres(erves?)?\b/i;

/**
 * The "Select team" dropdown on the fixtures pages: which choice each game and league
 * table belongs to, and the choices in groups (men and boys, then ladies and girls).
 * The Senior Men's reserves get their own choice, worked out from the county data:
 * our team named "… II", or a reserve competition.
 */
export class TeamFilter {
  private readonly labels = new Map<string, string>();

  constructor(
    private readonly config: TeamFilterConfig,
    /** Team name for a slug that isn't in the config (e.g. a new team). */
    private readonly nameFor: (slug: string) => string,
  ) {
    for (const group of config.groups) {
      for (const option of group.options) {
        if (this.labels.has(option.value)) throw new Error(`team-filter.json lists ${option.value} twice`);
        this.labels.set(option.value, option.label);
      }
    }
  }

  /** The filter choice a game belongs to: its team, or the reserves. */
  keyForFixture(fixture: Fixture): string {
    return this.isReserves(fixture.teamSlug, fixture.competition, fixture.clubTeamSuffix) ? SENIOR_RESERVES : fixture.teamSlug;
  }

  /** The filter choice a league table belongs to. */
  keyForTable(table: LeagueTable): string {
    const suffix = table.clubTeamName?.match(/\s(II)$/)?.[1] ?? '';
    return this.isReserves(table.record.teamSlug, table.competition, suffix) ? SENIOR_RESERVES : table.record.teamSlug;
  }

  /** The label shown for a choice, e.g. "Senior Reserves" or "Boys U16". */
  labelFor(key: string): string {
    return this.labels.get(key) ?? this.nameFor(key);
  }

  /** The dropdown: the configured groups in order, keeping only choices that have games; anything unlisted at the end. */
  groups(keysWithGames: Iterable<string>): TeamFilterGroup[] {
    const present = new Set(keysWithGames);
    const groups = this.config.groups
      .map((g) => ({ label: g.label, options: g.options.filter((o) => present.has(o.value)) }))
      .filter((g) => g.options.length > 0);
    const others = [...present].filter((key) => !this.labels.has(key)).map((key) => ({ value: key, label: this.nameFor(key) }));
    if (others.length) groups.push({ label: 'Other teams', options: others });
    return groups;
  }

  private isReserves(teamSlug: string, competition: string, clubTeamSuffix: string): boolean {
    return teamSlug === 'senior-men' && (clubTeamSuffix === 'II' || RESERVE_COMPETITION.test(competition));
  }
}
