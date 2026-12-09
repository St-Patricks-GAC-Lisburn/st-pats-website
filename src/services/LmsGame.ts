import {
  fridayNoonBefore,
  pickOutcome,
  roundDownToFifty,
  type LmsEntry,
  type LmsOrder,
  type LmsPick,
  type LmsSettings,
  type LmsState,
  type PickOutcome,
  type PlFixture,
} from '../domain/lms/LastManStanding';

/** What one viewer may see. Non-entrants get no names, picks or results. */
export type LmsView =
  | { access: 'none'; matchweek: number; deadline: string; entered: number }
  | {
      access: 'entrant' | 'organiser';
      phase: LmsState['phase'];
      matchweek: number;
      deadline: string;
      picksRevealed: boolean;
      counts: { entered: number; in: number; out: number };
      prize: { pot: number; club: number; winners: string[]; perWinner: number };
      mine: { entry: LmsEntry; pick?: LmsPick; available: string[]; used: string[] }[];
      board: BoardRow[];
      fixtures: PlFixture[];
      /** Every matchweek so far, start to current. */
      matchweeks: number[];
      history: HistoryRow[];
      /** Entries still in after each confirmed matchweek. */
      survivors: { matchweek: number; left: number }[];
    };

/** One entry's picks, matchweek by matchweek: past ones for everyone, the current one once revealed. */
export interface HistoryRow {
  entry: LmsEntry;
  cells: { matchweek: number; team?: string; result: 'won' | 'out' | 'through' | 'current' | 'hidden' | 'none'; autoAssigned: boolean }[];
}

export interface BoardRow {
  entry: LmsEntry;
  /** Undefined while picks are hidden, or when there is no pick yet. */
  team?: string;
  hasPicked: boolean;
  autoAssigned: boolean;
  outcome?: PickOutcome;
  fixture?: PlFixture;
}

export class LmsError extends Error {}

/**
 * The Last Man Standing rules, on a plain state object (saved by a store). Every change takes
 * the time as `now` so the rules can be tested at any moment of a matchweek.
 */
export class LmsGame {
  constructor(readonly state: LmsState) {}

  static start(settings: LmsSettings, startMatchweek: number, fixtures: PlFixture[]): LmsGame {
    const game = new LmsGame({
      settings,
      phase: 'picking',
      startMatchweek,
      matchweek: startMatchweek,
      deadline: '',
      entries: [],
      picks: [],
      fixtures,
      ordersSeen: [],
      lateOrders: [],
    });
    game.state.deadline = game.deadlineFor(startMatchweek);
    return game;
  }

  // Entries

  /** Turns new paid shop orders into entries: quantity 2 is two entries. */
  syncOrders(orders: LmsOrder[]): LmsEntry[] {
    const added: LmsEntry[] = [];
    for (const order of orders) {
      if (!order.paid || this.state.ordersSeen.includes(order.orderId)) continue;
      this.state.ordersSeen.push(order.orderId);
      if (!this.isOpenForEntries()) {
        this.state.lateOrders.push(order);
        continue;
      }
      added.push(...this.addEntries(order));
    }
    return added;
  }

  acceptLateOrder(orderId: string): void {
    if (!this.isOpenForEntries()) throw new LmsError('Entries are closed: the first deadline has passed.');
    const i = this.state.lateOrders.findIndex((o) => o.orderId === orderId);
    if (i < 0) throw new LmsError('No such late order.');
    this.addEntries(this.state.lateOrders.splice(i, 1)[0]!);
  }

  isOpenForEntries(): boolean {
    return this.state.phase === 'picking' && this.state.matchweek === this.state.startMatchweek;
  }

  private addEntries(order: LmsOrder): LmsEntry[] {
    const email = order.email.trim().toLowerCase();
    const added: LmsEntry[] = [];
    for (let i = 0; i < order.quantity; i++) {
      const number = this.state.entries.filter((e) => e.email === email).length + 1;
      const entry: LmsEntry = { id: `${email}#${number}`, name: order.name, email, number, status: 'in' };
      this.state.entries.push(entry);
      added.push(entry);
    }
    return added;
  }

  entriesFor(email: string): LmsEntry[] {
    const e = email.trim().toLowerCase();
    return this.state.entries.filter((x) => x.email === e);
  }

  /** "Seán M" or "Seán M #2" when the person has more than one entry. */
  label(entry: LmsEntry): string {
    return this.entriesFor(entry.email).length > 1 ? `${entry.name} #${entry.number}` : entry.name;
  }

  // Picks

  fixturesOf(matchweek: number): PlFixture[] {
    return this.state.fixtures.filter((f) => f.matchweek === matchweek);
  }

  fixtureFor(team: string, matchweek = this.state.matchweek): PlFixture | undefined {
    return this.fixturesOf(matchweek).find((f) => f.home === team || f.away === team);
  }

  pickOf(entryId: string, matchweek = this.state.matchweek): LmsPick | undefined {
    return this.state.picks.find((p) => p.entryId === entryId && p.matchweek === matchweek);
  }

  /** Teams this entry picked in earlier matchweeks: never again in this competition. */
  usedTeams(entryId: string): string[] {
    return this.state.picks.filter((p) => p.entryId === entryId && p.matchweek < this.state.matchweek).map((p) => p.team);
  }

  /** Teams this entry may pick now: playing a match not yet started, and not used before. */
  availableTeams(entryId: string): string[] {
    const used = new Set(this.usedTeams(entryId));
    return this.fixturesOf(this.state.matchweek)
      .filter((f) => f.status === 'scheduled')
      .flatMap((f) => [f.home, f.away])
      .filter((t) => !used.has(t))
      .sort();
  }

  pick(entryId: string, team: string, now: Date): void {
    const entry = this.entry(entryId);
    if (entry.status !== 'in') throw new LmsError('This entry is out.');
    if (this.state.phase !== 'picking' || now >= new Date(this.state.deadline)) throw new LmsError('Picks are locked.');
    if (!this.availableTeams(entryId).includes(team)) throw new LmsError(`${team} can't be picked: already used or not playing.`);
    this.setPick(entryId, team, false);
  }

  /** At the deadline: picks lock, missing picks are auto-assigned, and everyone's picks show. */
  lock(now: Date): void {
    if (this.state.phase !== 'picking') return;
    if (now < new Date(this.state.deadline)) throw new LmsError('The deadline has not passed yet.');
    for (const entry of this.inEntries()) {
      if (!this.pickOf(entry.id)) {
        const team = this.easiestTeam(entry.id, this.availableTeams(entry.id));
        if (team) this.setPick(entry.id, team, true);
      }
    }
    this.state.phase = 'locked';
  }

  /** The unused team with the easiest match: lowest difficulty, then home side, then A to Z. */
  easiestTeam(entryId: string, candidates = this.availableTeams(entryId)): string | undefined {
    const ranked = candidates.map((team) => {
      const f = this.fixtureFor(team)!;
      const home = f.home === team;
      return { team, difficulty: home ? f.homeDifficulty : f.awayDifficulty, home: home ? 0 : 1 };
    });
    ranked.sort((a, b) => a.difficulty - b.difficulty || a.home - b.home || a.team.localeCompare(b.team));
    return ranked[0]?.team;
  }

  private setPick(entryId: string, team: string, autoAssigned: boolean): void {
    this.state.picks = this.state.picks.filter((p) => !(p.entryId === entryId && p.matchweek === this.state.matchweek));
    this.state.picks.push({ entryId, matchweek: this.state.matchweek, team, autoAssigned });
  }

  // Scores and results

  /** Saves a score update from the feed (or typed by the organiser). */
  updateFixture(id: string, change: Partial<Pick<PlFixture, 'status' | 'homeScore' | 'awayScore' | 'minute'>>): void {
    const f = this.state.fixtures.find((x) => x.id === id);
    if (!f) throw new LmsError('No such fixture.');
    Object.assign(f, change);
    this.checkMatchweekDone();
  }

  /** A postponed match: its entries get the easiest unused team still to play, or go through if none. */
  postpone(id: string): void {
    const f = this.state.fixtures.find((x) => x.id === id);
    if (!f) throw new LmsError('No such fixture.');
    f.status = 'postponed';
    for (const entry of this.inEntries()) {
      const pick = this.pickOf(entry.id);
      if (!pick || (pick.team !== f.home && pick.team !== f.away)) continue;
      const team = this.easiestTeam(entry.id, this.availableTeams(entry.id).filter((t) => t !== f.home && t !== f.away));
      if (team) this.setPick(entry.id, team, true);
    }
    this.checkMatchweekDone();
  }

  private checkMatchweekDone(): void {
    if (this.state.phase !== 'locked') return;
    const done = this.fixturesOf(this.state.matchweek).every((f) => f.status === 'finished' || f.status === 'postponed');
    if (done) this.state.phase = 'awaiting-confirm';
  }

  outcomeFor(entryId: string): PickOutcome | undefined {
    const pick = this.pickOf(entryId);
    return pick ? pickOutcome(this.fixtureFor(pick.team), pick.team) : undefined;
  }

  /** The organiser confirms the results: losers and draws go out, then the next matchweek opens. */
  confirmMatchweek(): void {
    if (this.state.phase !== 'awaiting-confirm') throw new LmsError('Not every match in this matchweek has finished.');
    const mw = this.state.matchweek;
    const stillIn = this.inEntries();
    const goingOut = stillIn.filter((e) => {
      const outcome = this.outcomeFor(e.id);
      // Through on a win, or when the picked match was postponed with nothing left to pick.
      return !(outcome === 'won' || outcome === 'postponed');
    });
    for (const e of goingOut) Object.assign(e, { status: 'out', outInMatchweek: mw });
    const left = this.inEntries();
    const nextFixtures = this.fixturesOf(mw + 1);

    if (left.length === 0) {
      // Everyone left went out together: they share the prize.
      for (const e of goingOut) e.status = 'winner';
      this.state.phase = 'finished';
    } else if (left.length === 1 || nextFixtures.length === 0) {
      for (const e of left) e.status = 'winner';
      this.state.phase = 'finished';
    } else {
      this.state.matchweek = mw + 1;
      this.state.deadline = this.deadlineFor(mw + 1);
      this.state.phase = 'picking';
    }
  }

  deadlineFor(matchweek: number): string {
    const first = this.fixturesOf(matchweek).map((f) => f.kickoff).sort()[0];
    if (!first) throw new LmsError(`No fixtures for matchweek ${matchweek}.`);
    return fridayNoonBefore(first);
  }

  // Prize

  prize(): { pot: number; club: number; winners: string[]; perWinner: number } {
    const takings = this.state.entries.length * this.state.settings.entryFee;
    const winners = this.state.entries.filter((e) => e.status === 'winner');
    const pot = roundDownToFifty(takings * this.state.settings.prizeShare);
    const perWinner = winners.length ? roundDownToFifty(pot / winners.length) : 0;
    const paidOut = winners.length ? perWinner * winners.length : pot;
    return { pot, club: takings - paidOut, winners: winners.map((w) => this.label(w)), perWinner };
  }

  // What a viewer sees

  view(viewerEmail: string | null, organiser = false): LmsView {
    const s = this.state;
    const mine = viewerEmail ? this.entriesFor(viewerEmail) : [];
    if (!organiser && mine.length === 0) {
      return { access: 'none', matchweek: s.matchweek, deadline: s.deadline, entered: s.entries.length };
    }
    const picksRevealed = s.phase !== 'picking';
    const board: BoardRow[] = s.entries.map((entry) => {
      const pick = this.pickOf(entry.id);
      const own = entry.email === viewerEmail?.trim().toLowerCase();
      const show = Boolean(pick) && (picksRevealed || own || organiser) && entry.status === 'in';
      const fixture = show ? this.fixtureFor(pick!.team) : undefined;
      return {
        entry,
        hasPicked: Boolean(pick),
        team: show ? pick!.team : undefined,
        autoAssigned: show ? pick!.autoAssigned : false,
        outcome: show ? pickOutcome(fixture, pick!.team) : undefined,
        fixture,
      };
    });
    board.sort((a, b) => this.label(a.entry).localeCompare(this.label(b.entry)));
    return {
      access: organiser ? 'organiser' : 'entrant',
      phase: s.phase,
      matchweek: s.matchweek,
      deadline: s.deadline,
      picksRevealed,
      counts: {
        entered: s.entries.length,
        in: s.entries.filter((e) => e.status !== 'out').length,
        out: s.entries.filter((e) => e.status === 'out').length,
      },
      prize: this.prize(),
      mine: mine.map((entry) => ({
        entry,
        pick: this.pickOf(entry.id),
        available: entry.status === 'in' ? this.availableTeams(entry.id) : [],
        used: this.usedTeams(entry.id),
      })),
      board,
      fixtures: this.fixturesOf(s.matchweek),
      ...this.history(viewerEmail, organiser),
    };
  }

  private history(viewerEmail: string | null, organiser: boolean): { matchweeks: number[]; history: HistoryRow[]; survivors: { matchweek: number; left: number }[] } {
    const s = this.state;
    const matchweeks: number[] = [];
    for (let mw = s.startMatchweek; mw <= s.matchweek; mw++) matchweeks.push(mw);
    const viewer = viewerEmail?.trim().toLowerCase();
    // The current matchweek still counts as played once the competition is over.
    const current = s.phase === 'finished' ? undefined : s.matchweek;
    const history: HistoryRow[] = s.entries.map((entry) => ({
      entry,
      cells: matchweeks.map((mw) => {
        const pick = this.pickOf(entry.id, mw);
        const wentOut = entry.outInMatchweek === mw;
        if (entry.outInMatchweek !== undefined && mw > entry.outInMatchweek) return { matchweek: mw, result: 'none' as const, autoAssigned: false };
        if (mw === current) {
          const visible = s.phase !== 'picking' || organiser || entry.email === viewer;
          if (!pick) return { matchweek: mw, result: 'none' as const, autoAssigned: false };
          return visible ? { matchweek: mw, team: pick.team, result: 'current' as const, autoAssigned: pick.autoAssigned } : { matchweek: mw, result: 'hidden' as const, autoAssigned: false };
        }
        if (!pick) return { matchweek: mw, result: wentOut ? ('out' as const) : ('none' as const), autoAssigned: false };
        const outcome = pickOutcome(this.fixtureFor(pick.team, mw), pick.team);
        const result = wentOut ? 'out' : outcome === 'postponed' ? 'through' : 'won';
        return { matchweek: mw, team: pick.team, result, autoAssigned: pick.autoAssigned };
      }),
    }));
    // Still in first, then by how long they lasted.
    const lasted = (e: LmsEntry) => (e.status === 'out' ? e.outInMatchweek! : Infinity);
    history.sort((a, b) => lasted(b.entry) - lasted(a.entry) || this.label(a.entry).localeCompare(this.label(b.entry)));
    const survivors = matchweeks
      .filter((mw) => mw !== current)
      .map((mw) => ({ matchweek: mw, left: s.entries.filter((e) => e.outInMatchweek === undefined || e.outInMatchweek > mw).length }));
    return { matchweeks, history, survivors };
  }

  private inEntries(): LmsEntry[] {
    return this.state.entries.filter((e) => e.status === 'in');
  }

  private entry(id: string): LmsEntry {
    const e = this.state.entries.find((x) => x.id === id);
    if (!e) throw new LmsError('No such entry.');
    return e;
  }
}
