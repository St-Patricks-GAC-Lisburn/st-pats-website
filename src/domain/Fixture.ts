import { GaaScore } from './GaaScore';
import type { ClubName } from './ClubName';

/** Plain, serialisable shape stored in src/data/fixtures.json and the overrides file. */
export interface FixtureRecord {
  id: string;
  competitionId: string;
  competitionName: string;
  teamSlug: string;
  /** ISO date, yyyy-mm-dd */
  date: string;
  /** 24h time, HH:mm, or empty when not set */
  time: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: string | null;
  awayScore: string | null;
  venue: string;
  round: string;
  referee: string;
  notes: string;
  /** Set by the override file when a fixture was moved or changed by hand. */
  changed?: boolean;
  cancelled?: boolean;
  /** Where the record came from: the county site or the club's manual entries. */
  source: 'county' | 'manual';
}

export type MatchOutcome = 'win' | 'loss' | 'draw';

/**
 * What the county site's listing says about a match:
 * - played: both scores given
 * - conceded: a walkover; "(C)" sits next to the team that conceded (checked against league tables)
 * - postponed: "(P)" against both teams
 * - bye: no real opponent ("" or "TBC")
 * - scheduled: not played yet (or no result entered)
 * A "0-0 v 0-0" score is a real (if unusual) draw: the county's league tables count it as one.
 */
export type FixtureState = 'played' | 'conceded' | 'postponed' | 'bye' | 'scheduled';

const CONCEDED = /^\(?c\)?$/i;
const POSTPONED = /^\(?p\)?$/i;

/** A single match involving one of the club's teams. */
export class Fixture {
  readonly homeScore: GaaScore | null;
  readonly awayScore: GaaScore | null;

  constructor(
    public readonly record: FixtureRecord,
    private readonly clubName: ClubName,
  ) {
    this.homeScore = GaaScore.parse(record.homeScore);
    this.awayScore = GaaScore.parse(record.awayScore);
  }

  get id(): string {
    return this.record.id;
  }

  get teamSlug(): string {
    return this.record.teamSlug;
  }

  get competition(): string {
    return this.record.competitionName;
  }

  /** Kick-off as a Date in UK local time (approximation is fine for display/sorting). */
  get kickOff(): Date {
    const time = this.record.time || '12:00';
    return new Date(`${this.record.date}T${time}:00`);
  }

  get isHome(): boolean {
    return this.clubName.matches(this.record.homeTeam);
  }

  /** "II" when this is the club's second team, "" for the first team. */
  get clubTeamSuffix(): string {
    return this.clubName.suffix(this.isHome ? this.record.homeTeam : this.record.awayTeam) ?? '';
  }

  get opponent(): string {
    return this.isHome ? this.record.awayTeam : this.record.homeTeam;
  }

  get state(): FixtureState {
    const home = (this.record.homeScore ?? '').trim();
    const away = (this.record.awayScore ?? '').trim();
    const opponent = this.opponent.trim();
    if (!opponent || /^tbc$/i.test(opponent)) return 'bye';
    if (CONCEDED.test(home) !== CONCEDED.test(away)) return 'conceded';
    if (POSTPONED.test(home) || POSTPONED.test(away)) return 'postponed';
    if (this.homeScore && this.awayScore) return 'played';
    return 'scheduled';
  }

  /** For a walkover: which side conceded, from the club's point of view. */
  get concededBy(): 'us' | 'them' | null {
    if (this.state !== 'conceded') return null;
    const homeConceded = CONCEDED.test((this.record.homeScore ?? '').trim());
    return homeConceded === this.isHome ? 'us' : 'them';
  }

  get isPostponed(): boolean {
    return this.state === 'postponed';
  }

  /** A finished game that counts: played, or decided by a walkover. */
  get hasResult(): boolean {
    return this.state === 'played' || this.state === 'conceded';
  }

  get isCancelled(): boolean {
    return this.record.cancelled === true;
  }

  get isChanged(): boolean {
    return this.record.changed === true;
  }

  /** Our score and theirs, from the club's point of view. */
  get clubScore(): GaaScore | null {
    return this.isHome ? this.homeScore : this.awayScore;
  }

  get opponentScore(): GaaScore | null {
    return this.isHome ? this.awayScore : this.homeScore;
  }

  get outcome(): MatchOutcome | null {
    if (this.state === 'conceded') return this.concededBy === 'us' ? 'loss' : 'win';
    if (this.state !== 'played') return null;
    const ours = this.clubScore;
    const theirs = this.opponentScore;
    if (!ours || !theirs) return null;
    if (ours.total > theirs.total) return 'win';
    if (ours.total < theirs.total) return 'loss';
    return 'draw';
  }

  isUpcoming(now: Date = new Date()): boolean {
    const open = this.state === 'scheduled' || this.state === 'postponed';
    return open && !this.isCancelled && this.kickOff.getTime() >= startOfDay(now).getTime();
  }

  toJSON() {
    return {
      ...this.record,
      isHome: this.isHome,
      opponent: this.opponent,
      outcome: this.outcome,
      state: this.state,
      concededBy: this.concededBy,
    };
  }
}

function startOfDay(d: Date): Date {
  const copy = new Date(d);
  copy.setHours(0, 0, 0, 0);
  return copy;
}
