/**
 * Last Man Standing (docs/plans/last-man-standing.md): Premier League matchweeks; each entry
 * picks one team a matchweek; a win goes through, a draw or loss is out; no team twice per entry.
 */

export interface PlTeam {
  /** Short code as in the Fantasy Premier League data, e.g. ARS. */
  id: string;
  name: string;
  /** Club colour for the team chip. */
  colour: string;
}

export type FixtureStatus = 'scheduled' | 'live' | 'finished' | 'postponed';

export interface PlFixture {
  id: string;
  matchweek: number;
  home: string;
  away: string;
  kickoff: string;
  status: FixtureStatus;
  homeScore: number;
  awayScore: number;
  minute: number;
  /** 1 (easiest) to 5 (hardest), for each side, as in the FPL fixture difficulty rating. */
  homeDifficulty: number;
  awayDifficulty: number;
}

/** A paid shop order line for the LMS product (from GoDaddy in the real build). */
export interface LmsOrder {
  orderId: string;
  name: string;
  email: string;
  quantity: number;
  paid: boolean;
}

export type EntryStatus = 'in' | 'out' | 'winner';

export interface LmsEntry {
  id: string;
  name: string;
  email: string;
  /** 1, 2, … when one person bought several entries. */
  number: number;
  status: EntryStatus;
  outInMatchweek?: number;
}

export interface LmsPick {
  entryId: string;
  matchweek: number;
  team: string;
  autoAssigned: boolean;
}

export type LmsPhase = 'picking' | 'locked' | 'awaiting-confirm' | 'finished';

export interface LmsSettings {
  entryFee: number;
  /** Share of the entry money that is the prize, e.g. 0.6; the rest goes to the club. */
  prizeShare: number;
}

export interface LmsState {
  settings: LmsSettings;
  phase: LmsPhase;
  startMatchweek: number;
  matchweek: number;
  /** Picks lock at this time (Friday 12 noon before the matchweek). */
  deadline: string;
  entries: LmsEntry[];
  picks: LmsPick[];
  fixtures: PlFixture[];
  /** Shop orders already turned into entries, so no order counts twice. */
  ordersSeen: string[];
  /** Orders that arrived after the first deadline, for the organiser to accept or refund. */
  lateOrders: LmsOrder[];
}

/** Where a pick stands: live (winning or losing right now) or final. */
export type PickOutcome = 'pending' | 'winning' | 'losing' | 'won' | 'lost' | 'postponed';

export function pickOutcome(fixture: PlFixture | undefined, team: string): PickOutcome {
  if (!fixture) return 'pending';
  if (fixture.status === 'postponed') return 'postponed';
  if (fixture.status === 'scheduled') return 'pending';
  const own = fixture.home === team ? fixture.homeScore : fixture.awayScore;
  const other = fixture.home === team ? fixture.awayScore : fixture.homeScore;
  // A draw is out, so level (including 0-0 at kick-off) counts as losing.
  if (fixture.status === 'live') return own > other ? 'winning' : 'losing';
  return own > other ? 'won' : 'lost';
}

/** Rounds a prize share down to the nearest 50p; the rest goes to the club. */
export function roundDownToFifty(pounds: number): number {
  return Math.floor(pounds * 2) / 2;
}

/** The last Friday 12 noon before the first kick-off (UTC in the prototype). */
export function fridayNoonBefore(firstKickoff: string): string {
  const kickoff = new Date(firstKickoff);
  const d = new Date(kickoff);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 7 - 5) % 7));
  d.setUTCHours(12, 0, 0, 0);
  if (d >= kickoff) d.setUTCDate(d.getUTCDate() - 7);
  return d.toISOString();
}
