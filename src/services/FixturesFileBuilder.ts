import type { CompetitionConfig, CompetitionData } from '../providers/FixtureProvider';
import type { FixturesFile } from './FixtureService';

/**
 * Builds the new src/data/fixtures.json during a sync.
 *
 * - A competition that fails to fetch keeps its data from the previous sync,
 *   so one county-site blip doesn't wipe a team's results from the website.
 * - When nothing changed, the previous `generatedAt` is kept, so the file is
 *   byte-identical and the scheduled job has nothing to commit.
 */
export class FixturesFileBuilder {
  private readonly next: FixturesFile = { generatedAt: null, season: 0, fixtures: [], tables: [] };

  constructor(private readonly previous: FixturesFile | null) {}

  /** Adds a competition fetched in this sync. */
  add(competition: CompetitionConfig, data: CompetitionData): void {
    this.next.fixtures.push(...data.fixtures);
    this.next.tables.push(...data.tables);
    this.next.season = Math.max(this.next.season, competition.season);
  }

  /** Keeps the previous sync's data for a competition that failed this time. Returns how many matches were kept. */
  carryOver(competition: CompetitionConfig): number {
    if (!this.previous) return 0;
    const fixtures = this.previous.fixtures.filter((f) => f.competitionId === competition.id);
    const tables = this.previous.tables.filter((t) => t.competitionId === competition.id);
    this.add(competition, { fixtures, tables });
    return fixtures.length;
  }

  get fixtureCount(): number {
    return this.next.fixtures.length;
  }

  build(now: Date = new Date()): FixturesFile {
    const fixtures = [...this.next.fixtures].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const data = { season: this.next.season, fixtures, tables: this.next.tables };
    const unchanged = this.previous !== null && FixturesFileBuilder.sameData(this.previous, data);
    return {
      generatedAt: unchanged ? this.previous!.generatedAt : now.toISOString(),
      ...data,
    };
  }

  private static sameData(a: Omit<FixturesFile, 'generatedAt'>, b: Omit<FixturesFile, 'generatedAt'>): boolean {
    const strip = ({ season, fixtures, tables }: Omit<FixturesFile, 'generatedAt'>) => JSON.stringify({ season, fixtures, tables });
    return strip(a) === strip(b);
  }
}
