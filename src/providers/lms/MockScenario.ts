import type { LmsOrder, PlFixture } from '../../domain/lms/LastManStanding';
import { LmsGame } from '../../services/LmsGame';
import { mockFixtures, seededRandom, strength } from './MockLmsData';

const FIRST_NAMES = [
  'Aoife', 'Brendan', 'Ciarán', 'Deirdre', 'Eoin', 'Fionnuala', 'Gearóid', 'Hannah', 'Íde', 'Jamie', 'Kevin', 'Laoise',
  'Mark', 'Niamh', 'Oisín', 'Pádraig', 'Róisín', 'Seán', 'Tomás', 'Úna', 'Conor', 'Siobhán', 'Declan', 'Orla',
  'Ruairí', 'Clodagh', 'Darragh', 'Méabh', 'Cathal', 'Gráinne', 'Lorcan', 'Sorcha', 'Fiachra', 'Ailbhe',
];
const INITIALS = 'KMDOFRTBCWLNSPGHAEJ';

/** Invented orders: 34 people, one of them with 2 entries, so 35 entries. */
export function scenarioOrders(): LmsOrder[] {
  return FIRST_NAMES.map((first, i) => {
    const name = `${first} ${INITIALS[i % INITIALS.length]}`;
    return {
      orderId: `scenario-${2001 + i}`,
      name,
      email: `${name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(' ', '.')}@example.com`,
      quantity: i === 4 ? 2 : 1,
      paid: true,
    };
  });
}

/** How many go out each matchweek: 25 over 8 matchweeks, leaving 10. */
const EIGHT_WEEKS = [6, 4, 4, 3, 2, 3, 2, 1];
/** 34 over 10 matchweeks, leaving 1 winner. */
const TEN_WEEKS_TO_A_WINNER = [6, 5, 4, 4, 3, 3, 3, 2, 2, 2];

/** Final scores for a matchweek: mostly wins for the stronger side, a few draws. */
function results(fixtures: PlFixture[], random: () => number): Map<string, [number, number]> {
  const scores = new Map<string, [number, number]>();
  for (const f of fixtures) {
    const r = random();
    if (r < 0.15) scores.set(f.id, [1, 1]);
    else {
      const homeChance = 0.5 + (strength(f.away) - strength(f.home)) * 0.08 + 0.05;
      scores.set(f.id, random() < homeChance ? [2, 1] : [0, 1]);
    }
  }
  return scores;
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** One attempt at playing the scenario; undefined if the random picks paint themselves into a corner. */
function attempt(seed: number, outPerWeek: number[]): LmsGame | undefined {
  const random = seededRandom(seed);
  const start = 21;
  const game = LmsGame.start({ entryFee: 10, prizeShare: 0.6 }, start, mockFixtures(start, 12));
  game.syncOrders(scenarioOrders());

  for (const outCount of outPerWeek) {
    const mw = game.state.matchweek;
    const before = new Date(new Date(game.state.deadline).getTime() - 3_600_000);
    const fixtures = game.fixturesOf(mw);
    const scores = results(fixtures, random);
    const winners = new Set<string>();
    for (const f of fixtures) {
      const [h, a] = scores.get(f.id)!;
      if (h > a) winners.add(f.home);
      if (a > h) winners.add(f.away);
    }
    const stillIn = shuffle(game.state.entries.filter((e) => e.status === 'in'), random);
    const goingOut = new Set(stillIn.slice(0, outCount).map((e) => e.id));
    for (const entry of stillIn) {
      const wanted = game.availableTeams(entry.id).filter((t) => winners.has(t) !== goingOut.has(entry.id));
      if (!wanted.length) return undefined;
      // About one in eight forgot to pick and was auto-assigned at the deadline.
      if (random() < 0.12 && !goingOut.has(entry.id) && winners.has(game.easiestTeam(entry.id) ?? '')) continue;
      game.pick(entry.id, wanted[Math.floor(random() * wanted.length)]!, before);
    }
    game.lock(new Date(new Date(game.state.deadline).getTime() + 60_000));
    // An auto-assigned pick must match the plan too.
    for (const entry of stillIn) {
      const team = game.pickOf(entry.id)?.team;
      if (!team || winners.has(team) === goingOut.has(entry.id)) return undefined;
    }
    for (const f of fixtures) {
      const [homeScore, awayScore] = scores.get(f.id)!;
      game.updateFixture(f.id, { status: 'finished', homeScore, awayScore, minute: 90 });
    }
    game.confirmMatchweek();
  }

  if (game.state.phase === 'finished') return game;
  // The next matchweek is open: six of those left have picked so far.
  const before = new Date(new Date(game.state.deadline).getTime() - 2 * 86_400_000);
  for (const entry of game.state.entries.filter((e) => e.status === 'in').slice(0, 6)) {
    const teams = game.availableTeams(entry.id);
    game.pick(entry.id, teams[Math.floor(random() * teams.length)]!, before);
  }
  return game;
}

/**
 * The prototype's "35 entered, 8 weeks in" scenario: 35 entries from matchweek 21, 25 out over
 * eight matchweeks (6, 4, 4, 3, 2, 3, 2, 1), 10 left, matchweek 29 picks open. Played through
 * the real rules (LmsGame), so the history is one the rules allow.
 */
export function eightWeeksIn(): { game: LmsGame; now: string } {
  return play(EIGHT_WEEKS);
}

/**
 * The "35 entered, 10 weeks, a winner" scenario: 34 out over matchweeks 21 to 30
 * (6, 5, 4, 4, 3, 3, 3, 2, 2, 2), one entry left, who wins the prize.
 */
export function tenWeeksToAWinner(): { game: LmsGame; now: string } {
  return play(TEN_WEEKS_TO_A_WINNER);
}

function play(outPerWeek: number[]): { game: LmsGame; now: string } {
  for (let seed = 35; seed < 1035; seed++) {
    const game = attempt(seed, outPerWeek);
    if (!game) continue;
    // Finished: the clock is just after the last match; otherwise two days before the deadline.
    const last = game.fixturesOf(game.state.matchweek).map((f) => f.kickoff).sort().at(-1)!;
    const now = game.state.phase === 'finished' ? new Date(new Date(last).getTime() + 3 * 3_600_000) : new Date(new Date(game.state.deadline).getTime() - 2 * 86_400_000);
    return { game, now: now.toISOString() };
  }
  throw new Error('Could not build the scenario.');
}
