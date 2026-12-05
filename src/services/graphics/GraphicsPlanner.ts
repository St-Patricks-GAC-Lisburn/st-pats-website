import type { Fixture, FixtureRecord } from '../../domain/Fixture';
import type { ClubName } from '../../domain/ClubName';
import type { FixtureService } from '../FixtureService';
import type { DetectedChange } from '../FixtureChangeDetector';

/** One game as a graphic shows it, always from St Pats' point of view. */
export interface GraphicGame {
  id: string;
  /** e.g. "Senior Men II" */
  team: string;
  opponent: string;
  home: boolean;
  competition: string;
  date: string;
  time: string;
  venue: string;
}

export interface GraphicResult extends GraphicGame {
  /** "2-10" (ours) and "1-08" (theirs); null for a walkover. */
  ourScore: string | null;
  theirScore: string | null;
  outcome: 'win' | 'loss' | 'draw';
  walkover: boolean;
}

export interface GraphicChange {
  game: GraphicGame;
  /** How it was before; null for a newly added game. */
  before: { date: string; time: string; venue: string } | null;
  kind: 'new' | 'moved' | 'removed';
}

export interface WeekPage {
  /** Monday and Sunday of the week, yyyy-mm-dd. */
  start: string;
  end: string;
  games: GraphicGame[];
  page: number;
  pages: number;
}

/** Games per image before a busy week splits into "1 of 2", "2 of 2". */
export const GAMES_PER_PAGE = { feed: 6, story: 8 } as const;

/** Picks and shapes the fixtures for each graphic. No drawing here. */
export class GraphicsPlanner {
  constructor(
    private readonly fixtures: FixtureService,
    private readonly teamName: (slug: string) => string,
    private readonly club: ClubName,
  ) {}

  /** Monday of the week containing the date (yyyy-mm-dd). */
  static weekStart(isoDate: string): string {
    const d = new Date(`${isoDate}T12:00:00`);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }

  static addDays(isoDate: string, days: number): string {
    const d = new Date(`${isoDate}T12:00:00`);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  }

  /** Every game, all teams, Monday to Sunday of the given week, in kick-off order. */
  weekGames(anyDayInWeek: string): { start: string; end: string; games: GraphicGame[] } {
    const start = GraphicsPlanner.weekStart(anyDayInWeek);
    const end = GraphicsPlanner.addDays(start, 6);
    const games = this.fixtures
      .all()
      .filter((f) => f.record.date >= start && f.record.date <= end && !f.isCancelled && f.state !== 'bye')
      .map((f) => this.game(f));
    return { start, end, games };
  }

  /** The week's games split into images of at most `perPage` games. */
  weekPages(anyDayInWeek: string, perPage: number): WeekPage[] {
    const { start, end, games } = this.weekGames(anyDayInWeek);
    if (!games.length) return [];
    const pages = Math.ceil(games.length / perPage);
    return Array.from({ length: pages }, (_, i) => ({ start, end, games: games.slice(i * perPage, (i + 1) * perPage), page: i + 1, pages }));
  }

  /** Results from the 7 days up to and including the given date, newest first. */
  results(upTo: string): GraphicResult[] {
    const from = GraphicsPlanner.addDays(upTo, -6);
    return this.fixtures
      .results()
      .filter((f) => f.hasResult && f.record.date >= from && f.record.date <= upTo)
      .map((f) => ({
        ...this.game(f),
        ourScore: f.clubScore?.toString() ?? null,
        theirScore: f.opponentScore?.toString() ?? null,
        outcome: f.outcome!,
        walkover: f.state === 'conceded',
      }));
  }

  /** Moved, new or removed games from the last fixtures sync (fixture-changes.json). */
  changes(detected: DetectedChange[]): GraphicChange[] {
    return detected.map((c) => ({
      game: this.gameFromRecord(c.fixture),
      before: c.previous ? { date: c.previous.date, time: c.previous.time, venue: c.previous.venue } : null,
      kind: c.kind,
    }));
  }

  private game(f: Fixture): GraphicGame {
    return this.gameFromRecord(f.record);
  }

  private gameFromRecord(r: FixtureRecord): GraphicGame {
    const home = this.club.matches(r.homeTeam);
    const ours = home ? r.homeTeam : r.awayTeam;
    const suffix = this.club.suffix(ours);
    return {
      id: r.id,
      team: this.teamName(r.teamSlug) + (suffix ? ` ${suffix}` : ''),
      opponent: (home ? r.awayTeam : r.homeTeam).replace(/\s*\/\s*/g, ' / ').trim(),
      home,
      competition: r.competitionName,
      date: r.date,
      time: r.time,
      venue: r.venue,
    };
  }
}
