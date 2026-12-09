import { describe, expect, it } from 'vitest';
import { fridayNoonBefore, pickOutcome, roundDownToFifty, type LmsOrder, type PlFixture } from '../../src/domain/lms/LastManStanding';
import { LmsGame } from '../../src/services/LmsGame';
import { mockFixtures, mockOrders, playMinutes, seededRandom } from '../../src/providers/lms/MockLmsData';
import { eightWeeksIn, tenWeeksToAWinner } from '../../src/providers/lms/MockScenario';

const order = (id: string, name: string, quantity = 1): LmsOrder => ({ orderId: id, name, email: `${name.toLowerCase()}@example.com`, quantity, paid: true });

function newGame(orders: LmsOrder[] = [order('1', 'Ann'), order('2', 'Bob'), order('3', 'Cat')]) {
  const game = LmsGame.start({ entryFee: 10, prizeShare: 0.6 }, 21, mockFixtures(21, 4));
  game.syncOrders(orders);
  return game;
}

const beforeDeadline = (g: LmsGame) => new Date(new Date(g.state.deadline).getTime() - 3_600_000);
const afterDeadline = (g: LmsGame) => new Date(new Date(g.state.deadline).getTime() + 60_000);

/** Sets the result for the fixture a team plays in, from that team's side. */
function result(g: LmsGame, team: string, own: number, other: number) {
  const f = g.fixtureFor(team)!;
  const [homeScore, awayScore] = f.home === team ? [own, other] : [other, own];
  g.updateFixture(f.id, { status: 'finished', homeScore, awayScore, minute: 90 });
}

/** Every other match of the matchweek finishes 0-0. */
function finishTheRest(g: LmsGame) {
  for (const f of g.fixturesOf(g.state.matchweek)) if (f.status === 'scheduled' || f.status === 'live') g.updateFixture(f.id, { status: 'finished', minute: 90 });
}

describe('Last Man Standing rules', () => {
  it('a win is through; a draw or loss is out (0-0 counts as losing while live)', () => {
    const f: PlFixture = { ...mockFixtures(1, 1)[0]!, status: 'live', homeScore: 0, awayScore: 0, minute: 1 };
    expect(pickOutcome(f, f.home)).toBe('losing');
    expect(pickOutcome({ ...f, homeScore: 1 }, f.home)).toBe('winning');
    expect(pickOutcome({ ...f, status: 'finished', homeScore: 1 }, f.away)).toBe('lost');
    expect(pickOutcome({ ...f, status: 'finished', homeScore: 2, awayScore: 2 }, f.home)).toBe('lost');
    expect(pickOutcome({ ...f, status: 'finished', awayScore: 1 }, f.away)).toBe('won');
  });

  it('turns paid orders into entries once each; quantity 2 is two entries', () => {
    const g = newGame([order('1', 'Ann', 2), { ...order('2', 'Bob'), paid: false }]);
    g.syncOrders([order('1', 'Ann', 2)]);
    expect(g.state.entries.map((e) => g.label(e))).toEqual(['Ann #1', 'Ann #2']);
  });

  it('orders after the first deadline wait for the organiser', () => {
    const g = newGame();
    g.lock(afterDeadline(g));
    g.syncOrders([order('9', 'Late')]);
    expect(g.state.entries).toHaveLength(3);
    expect(g.state.lateOrders.map((o) => o.name)).toEqual(['Late']);
  });

  it('locks picks at the deadline', () => {
    const g = newGame();
    const ann = g.state.entries[0]!;
    g.pick(ann.id, 'ARS', beforeDeadline(g));
    expect(() => g.pick(ann.id, 'LIV', afterDeadline(g))).toThrow(/locked/);
  });

  it('auto-assigns the unused team with the easiest match to anyone without a pick', () => {
    const g = newGame();
    const [ann, bob] = g.state.entries;
    g.pick(ann!.id, 'COV', beforeDeadline(g));
    const expected = g.easiestTeam(bob!.id)!;
    g.lock(afterDeadline(g));
    expect(g.pickOf(bob!.id)).toMatchObject({ team: expected, autoAssigned: true });
    expect(g.pickOf(ann!.id)).toMatchObject({ team: 'COV', autoAssigned: false });
    const f = g.fixtureFor(expected)!;
    const difficulty = f.home === expected ? f.homeDifficulty : f.awayDifficulty;
    const all = g.fixturesOf(21).flatMap((x) => [x.homeDifficulty, x.awayDifficulty]);
    expect(difficulty).toBe(Math.min(...all));
  });

  it('never lets an entry pick the same team twice', () => {
    const g = newGame([order('1', 'Ann'), order('2', 'Bob')]);
    const [ann, bob] = g.state.entries;
    g.pick(ann!.id, 'ARS', beforeDeadline(g));
    g.pick(bob!.id, 'LIV', beforeDeadline(g));
    g.lock(afterDeadline(g));
    result(g, 'ARS', 2, 0);
    result(g, 'LIV', 1, 0);
    finishTheRest(g);
    g.confirmMatchweek();
    expect(g.state.matchweek).toBe(22);
    expect(g.availableTeams(ann!.id)).not.toContain('ARS');
    expect(() => g.pick(ann!.id, 'ARS', beforeDeadline(g))).toThrow(/already used/);
    // Auto-assign skips used teams too.
    g.lock(afterDeadline(g));
    expect(g.pickOf(ann!.id)!.team).not.toBe('ARS');
  });

  it('hides picks from other entrants until the deadline, and everything from non-entrants', () => {
    const g = newGame();
    const [ann, bob] = g.state.entries;
    g.pick(ann!.id, 'ARS', beforeDeadline(g));
    const bobView = g.view(bob!.email);
    if (bobView.access === 'none') throw new Error('Bob entered');
    expect(bobView.board.find((r) => r.entry.id === ann!.id)).toMatchObject({ hasPicked: true, team: undefined });
    expect(g.view('stranger@example.com')).toEqual({ access: 'none', matchweek: 21, deadline: g.state.deadline, entered: 3 });
    expect(g.view(null).access).toBe('none');
    g.lock(afterDeadline(g));
    const after = g.view(bob!.email);
    if (after.access === 'none') throw new Error('Bob entered');
    expect(after.board.find((r) => r.entry.id === ann!.id)!.team).toBe('ARS');
  });

  it('a postponed match moves its picks to the easiest unused team still to play', () => {
    const g = newGame([order('1', 'Ann')]);
    const ann = g.state.entries[0]!;
    g.pick(ann.id, 'ARS', beforeDeadline(g));
    g.lock(afterDeadline(g));
    const arsenal = g.fixtureFor('ARS')!;
    g.postpone(arsenal.id);
    const moved = g.pickOf(ann.id)!;
    expect(moved.team).not.toBe('ARS');
    expect([arsenal.home, arsenal.away]).not.toContain(moved.team);
    expect(moved.autoAssigned).toBe(true);
  });

  it('a postponed match with nothing left to pick counts as through', () => {
    const g = newGame([order('1', 'Ann'), order('2', 'Bob')]);
    const [ann, bob] = g.state.entries;
    g.pick(ann!.id, 'ARS', beforeDeadline(g));
    g.pick(bob!.id, 'LIV', beforeDeadline(g));
    g.lock(afterDeadline(g));
    result(g, 'LIV', 1, 0);
    for (const f of g.fixturesOf(21)) if (f.status === 'scheduled' && f !== g.fixtureFor('ARS')) g.updateFixture(f.id, { status: 'finished', minute: 90 });
    g.postpone(g.fixtureFor('ARS')!.id);
    g.confirmMatchweek();
    expect(g.state.entries.map((e) => e.status)).toEqual(['in', 'in']);
  });

  it('the last entry standing wins 60% of the entries; the club keeps the rest', () => {
    const g = newGame();
    const [ann, bob, cat] = g.state.entries;
    g.pick(ann!.id, 'ARS', beforeDeadline(g));
    g.pick(bob!.id, 'LIV', beforeDeadline(g));
    g.pick(cat!.id, 'MCI', beforeDeadline(g));
    g.lock(afterDeadline(g));
    result(g, 'ARS', 1, 0);
    result(g, 'LIV', 1, 1);
    result(g, 'MCI', 0, 2);
    finishTheRest(g);
    g.confirmMatchweek();
    expect(g.state.phase).toBe('finished');
    expect(g.prize()).toEqual({ pot: 18, club: 12, winners: ['Ann'], perWinner: 18 });
  });

  it('if everyone left goes out together, they share the prize (the PRO\'s £100 example)', () => {
    const orders = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map((n, i) => order(String(i), n));
    const g = newGame(orders);
    // Four pick home sides that win; the other six get auto-assigned teams that draw.
    const homes = g.fixturesOf(21).slice(0, 4).map((f) => f.home);
    g.state.entries.slice(0, 4).forEach((e, i) => g.pick(e.id, homes[i]!, beforeDeadline(g)));
    g.lock(afterDeadline(g));
    for (const t of homes) result(g, t, 1, 0);
    finishTheRest(g);
    g.confirmMatchweek();
    expect(g.state.entries.filter((e) => e.status === 'in')).toHaveLength(4);
    // Matchweek 22: all four draw.
    g.lock(afterDeadline(g));
    finishTheRest(g);
    g.confirmMatchweek();
    expect(g.prize()).toEqual({ pot: 60, club: 40, winners: ['A', 'B', 'C', 'D'], perWinner: 15 });
  });

  it('rounds prize shares down to 50p and sets the Friday 12 noon deadline', () => {
    expect(roundDownToFifty(13.33)).toBe(13);
    expect(roundDownToFifty(13.6)).toBe(13.5);
    expect(fridayNoonBefore('2027-01-09T12:30:00Z')).toBe('2027-01-08T12:00:00.000Z');
    expect(fridayNoonBefore('2027-01-08T20:00:00Z')).toBe('2027-01-08T12:00:00.000Z');
    expect(fridayNoonBefore('2027-01-08T11:00:00Z')).toBe('2027-01-01T12:00:00.000Z');
  });

  it('the mock data: 10 matches a matchweek, every team once; 16 people with one buying 2', () => {
    const mw = mockFixtures(21, 2).filter((f) => f.matchweek === 22);
    expect(mw).toHaveLength(10);
    expect(new Set(mw.flatMap((f) => [f.home, f.away])).size).toBe(20);
    expect(mockOrders().reduce((n, o) => n + o.quantity, 0)).toBe(17);
    const f = mw[0]!;
    const played = playMinutes(f, 90, seededRandom(1));
    expect(played).toMatchObject({ status: 'finished', minute: 90 });
    expect(playMinutes(f, 90, seededRandom(1))).toEqual(played);
  });
});

describe('the "35 entered, 8 weeks in" scenario', () => {
  const { game } = eightWeeksIn();

  it('has 35 entries, 25 out over matchweeks 21 to 28, 10 left, matchweek 29 open', () => {
    expect(game.state.entries).toHaveLength(35);
    expect(game.state.entries.filter((e) => e.status === 'out')).toHaveLength(25);
    expect(game.state.entries.filter((e) => e.status === 'in')).toHaveLength(10);
    expect(game.state).toMatchObject({ matchweek: 29, phase: 'picking' });
    const outBy = (mw: number) => game.state.entries.filter((e) => e.outInMatchweek === mw).length;
    expect([21, 22, 23, 24, 25, 26, 27, 28].map(outBy)).toEqual([6, 4, 4, 3, 2, 3, 2, 1]);
  });

  it('follows the rules: no entry used a team twice', () => {
    for (const e of game.state.entries) {
      const teams = game.state.picks.filter((p) => p.entryId === e.id).map((p) => p.team);
      expect(new Set(teams).size).toBe(teams.length);
    }
  });

  it('shows everyone every past pick, but this week only your own until the deadline', () => {
    const someone = game.state.entries.find((e) => e.status === 'in' && game.pickOf(e.id))!;
    const other = game.state.entries.find((e) => e.status === 'in' && e.email !== someone.email)!;
    const view = game.view(other.email);
    if (view.access === 'none') throw new Error('entrant');
    expect(view.matchweeks).toEqual([21, 22, 23, 24, 25, 26, 27, 28, 29]);
    const row = view.history.find((r) => r.entry.id === someone.id)!;
    expect(row.cells.slice(0, 8).every((c) => c.result === 'won' && c.team)).toBe(true);
    expect(row.cells[8]!.result).toBe('hidden');
    expect(row.cells[8]!.team).toBeUndefined();
    const own = game.view(someone.email);
    if (own.access === 'none') throw new Error('entrant');
    expect(own.history.find((r) => r.entry.id === someone.id)!.cells[8]).toMatchObject({ result: 'current' });
    // Still in first, then by how long they lasted; survivors after each matchweek.
    expect(view.history.slice(0, 10).every((r) => r.entry.status === 'in')).toBe(true);
    expect(view.survivors.map((s) => s.left)).toEqual([29, 25, 21, 18, 16, 13, 11, 10]);
  });
});

describe('the "35 entered, 10 weeks, a winner" scenario', () => {
  const { game } = tenWeeksToAWinner();

  it('ends after matchweek 30 with one winner, who takes the whole prize', () => {
    expect(game.state).toMatchObject({ matchweek: 30, phase: 'finished' });
    const outBy = (mw: number) => game.state.entries.filter((e) => e.outInMatchweek === mw).length;
    expect([21, 22, 23, 24, 25, 26, 27, 28, 29, 30].map(outBy)).toEqual([6, 5, 4, 4, 3, 3, 3, 2, 2, 2]);
    const winners = game.state.entries.filter((e) => e.status === 'winner');
    expect(winners).toHaveLength(1);
    // 35 x £10 x 60% = £210 to the winner, £140 to the club.
    expect(game.prize()).toMatchObject({ pot: 210, club: 140, perWinner: 210 });
  });

  it("shows the winner first, with all ten matchweeks' picks won", () => {
    const view = game.view(game.state.entries[0]!.email);
    if (view.access === 'none') throw new Error('entrant');
    const top = view.history[0]!;
    expect(top.entry.status).toBe('winner');
    expect(top.cells.map((c) => c.result)).toEqual(Array(10).fill('won'));
    expect(view.survivors.map((s) => s.left)).toEqual([29, 24, 20, 16, 13, 10, 7, 5, 3, 1]);
  });
});
