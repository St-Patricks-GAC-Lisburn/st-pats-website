import { Team, type TeamGroup, type TeamRecord } from '../domain/Team';

export interface TeamGroupListing {
  group: TeamGroup;
  label: string;
  teams: Team[];
}

const GROUP_ORDER: TeamGroup[] = ['fundamentals', 'boys', 'girls'];

export class TeamService {
  private readonly teams: Team[];

  constructor(records: TeamRecord[]) {
    this.teams = records.map((r) => new Team(r)).sort((a, b) => a.record.order - b.record.order);
    const slugs = new Set<string>();
    for (const t of this.teams) {
      if (slugs.has(t.slug)) throw new Error(`Duplicate team slug: ${t.slug}`);
      slugs.add(t.slug);
    }
  }

  all(): Team[] {
    return [...this.teams];
  }

  bySlug(slug: string): Team | undefined {
    return this.teams.find((t) => t.slug === slug);
  }

  /** Teams grouped as Fundamentals, Boys / Men, Girls / Ladies. */
  grouped(): TeamGroupListing[] {
    return GROUP_ORDER.map((group) => ({
      group,
      label: Team.groupLabel(group),
      teams: this.teams.filter((t) => t.group === group),
    })).filter((g) => g.teams.length > 0);
  }

  nameFor(slug: string): string {
    return this.bySlug(slug)?.name ?? slug;
  }
}
