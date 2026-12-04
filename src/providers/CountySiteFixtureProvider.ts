import { CountyFixturePageParser } from './CountyFixturePageParser';
import type { CompetitionConfig, CompetitionData, FixtureProvider } from './FixtureProvider';

export interface CountySiteOptions {
  /** Provider key used in competitions.json, e.g. "antrim-gaa". */
  name: string;
  /** e.g. https://antrim.gaa.ie */
  baseUrl: string;
  clubName: string;
  /** Lets tests and offline runs supply HTML without the network. */
  fetchHtml?: (url: string) => Promise<string>;
}

/**
 * Fetches a competition's fixtures and results pages from a county website
 * (antrim.gaa.ie today; antrimlgfa.ie uses the same page layout) and parses them.
 */
export class CountySiteFixtureProvider implements FixtureProvider {
  readonly name: string;
  private readonly parser: CountyFixturePageParser;
  private readonly fetchHtml: (url: string) => Promise<string>;

  constructor(private readonly options: CountySiteOptions) {
    this.name = options.name;
    this.parser = new CountyFixturePageParser(options.clubName);
    this.fetchHtml = options.fetchHtml ?? CountySiteFixtureProvider.defaultFetch;
  }

  /** The public page for a competition; "results" also includes the league table. */
  urlFor(competition: CompetitionConfig, display: 'results' | 'upcomingfixtures'): string {
    const params = new URLSearchParams({
      comptype: 'club',
      displayoption: display,
      compid: competition.id,
      season: String(competition.season),
    });
    return `${this.options.baseUrl}/fixtures?${params.toString()}`;
  }

  async fetchCompetition(competition: CompetitionConfig): Promise<CompetitionData> {
    const [resultsHtml, upcomingHtml] = await Promise.all([
      this.fetchHtml(this.urlFor(competition, 'results')),
      this.fetchHtml(this.urlFor(competition, 'upcomingfixtures')),
    ]);

    const results = this.parser.parse(resultsHtml, competition);
    const upcoming = this.parser.parse(upcomingHtml, competition);

    // Merge both pages, keyed by match id; a played result wins over an older listing.
    const byId = new Map(upcoming.fixtures.map((f) => [f.id, f]));
    for (const f of results.fixtures) byId.set(f.id, f);

    return {
      fixtures: [...byId.values()],
      tables: results.tables.length ? results.tables : upcoming.tables,
    };
  }

  private static async defaultFetch(url: string): Promise<string> {
    const res = await fetch(url, { headers: { 'user-agent': 'StPatsLisburnClubSite/1.0 (club website fixtures sync)' } });
    if (!res.ok) throw new Error(`${res.status} fetching ${url}`);
    return res.text();
  }
}
