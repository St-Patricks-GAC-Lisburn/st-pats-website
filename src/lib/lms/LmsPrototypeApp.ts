import type { PickOutcome, PlFixture } from '../../domain/lms/LastManStanding';
import { LmsError, LmsGame, type BoardRow, type LmsView } from '../../services/LmsGame';
import { LocalLmsStore, type PastCompetition, type PrototypeSave } from '../../providers/lms/LocalLmsStore';
import { mockFixtures, mockOrders, playMinutes, seededRandom, teamById } from '../../providers/lms/MockLmsData';
import { eightWeeksIn, tenWeeksToAWinner } from '../../providers/lms/MockScenario';

const START_MATCHWEEK = 21;
const ORGANISER = 'organiser';

type Tab = 'week' | 'history' | 'organiser';
const TAB_LABEL: Record<Tab, string> = { week: 'This week', history: 'Every pick', organiser: 'Organiser' };

const OUTCOME_LABEL: Record<PickOutcome, string> = {
  pending: 'Not started',
  winning: 'Winning: going through',
  losing: 'Drawing or losing: going out',
  won: 'Won: through',
  lost: 'Out',
  postponed: 'Postponed: through',
};

const PHASE_LABEL: Record<string, string> = {
  picking: 'Picks open',
  locked: 'Picks locked: matches on',
  'awaiting-confirm': 'All matches finished: waiting for the organiser to confirm',
  finished: 'Competition over',
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const gbp = (n: number) => `£${n.toFixed(2).replace(/\.00$/, '')}`;
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });

/** Black or white text, whichever reads better on the club colour. */
function chipText(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.18 ? '#0b2236' : '#ffffff';
}

function chip(team: string): string {
  const t = teamById(team);
  const bg = t?.colour ?? '#4a5d6e';
  return `<span class="team-chip" style="background:${bg};color:${chipText(bg)}" title="${esc(t?.name ?? team)}">${esc(team)}</span>`;
}

function newSave(): PrototypeSave {
  const game = LmsGame.start({ entryFee: 10, prizeShare: 0.6 }, START_MATCHWEEK, mockFixtures(START_MATCHWEEK, 8));
  return { game: game.state, now: '2027-01-04T10:00:00.000Z', seed: 2027, viewer: null, closed: true, past: [] };
}

/**
 * The Last Man Standing prototype in the browser: the real rules (LmsGame) on made-up data,
 * with a pretend sign-in, a pretend clock and a match simulator in place of the live feed.
 */
export class LmsPrototypeApp {
  private data: PrototypeSave;
  private game: LmsGame;
  private tab: Tab = 'week';

  constructor(
    private readonly root: HTMLElement,
    private readonly viewerSelect: HTMLSelectElement,
    private readonly message: HTMLElement,
    private readonly store = new LocalLmsStore(),
  ) {
    this.data = store.load() ?? newSave();
    this.game = new LmsGame(this.data.game);
  }

  start(): void {
    this.viewerSelect.addEventListener('change', () => {
      this.data.viewer = this.viewerSelect.value || null;
      this.saveAndRender();
    });
    document.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLButtonElement>('button[role="tab"]');
      if (tab) return this.showTab(tab.dataset.tab as Tab);
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (button) this.run(button);
    });
    // Arrow keys move between tabs, as screen reader users expect.
    this.root.addEventListener('keydown', (e) => {
      const current = (e.target as HTMLElement).closest<HTMLButtonElement>('button[role="tab"]');
      if (!current || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      const tabs = [...this.root.querySelectorAll<HTMLButtonElement>('button[role="tab"]')];
      const next = tabs[(tabs.indexOf(current) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]!;
      this.showTab(next.dataset.tab as Tab);
    });
    this.render();
  }

  private showTab(tab: Tab): void {
    this.tab = tab;
    this.render();
    this.root.querySelector<HTMLButtonElement>(`#tab-${tab}`)?.focus();
  }

  private get now(): Date {
    return new Date(this.data.now);
  }

  private run(button: HTMLButtonElement): void {
    const action = button.dataset.action!;
    const g = this.game;
    try {
      const organiserOnly = ['start', 'start-next', 'close'];
      if (this.data.closed && !organiserOnly.includes(action) && !action.startsWith('scenario') && action !== 'reset') {
        throw new LmsError("Last Man Standing isn't running: the organiser starts it first.");
      }
      switch (action) {
        case 'start':
          // Opens the competition prepared on load (or after "Hide"): entries and picks from now.
          this.data.closed = false;
          this.say(`Last Man Standing is open: starts matchweek ${g.state.startMatchweek}, picks close ${when(g.state.deadline)}.`);
          break;
        case 'start-next': {
          // Archive the finished competition and set up the next one from the following matchweek.
          this.archive();
          const start = g.state.matchweek + 1;
          this.game = LmsGame.start(g.state.settings, start, mockFixtures(start, 12));
          this.data.now = new Date(new Date(this.game.state.deadline).getTime() - 5 * 86_400_000).toISOString();
          this.data.closed = false;
          this.say(`New competition open from matchweek ${start}. Entries come in from the shop again.`);
          break;
        }
        case 'close': {
          // Finished and hidden: the page says "not running" until the organiser starts the next one.
          this.archive();
          const start = g.state.matchweek + 1;
          this.game = LmsGame.start(g.state.settings, start, mockFixtures(start, 12));
          this.data.closed = true;
          this.say('Hidden until the next competition.');
          break;
        }
        case 'sync-orders': {
          const added = g.syncOrders(mockOrders());
          this.say(added.length ? `${added.length} entries added from the shop orders.` : 'No new shop orders.');
          break;
        }
        case 'late-order': {
          const n = g.state.ordersSeen.length + 1;
          g.syncOrders([{ orderId: `mock-late-${n}`, name: `Late Buyer ${n}`, email: `late${n}@example.com`, quantity: 1, paid: true }]);
          this.say(g.isOpenForEntries() ? `Late Buyer ${n} entered.` : `Late Buyer ${n} paid after entries closed: see the organiser screen.`);
          break;
        }
        case 'accept-late':
          g.acceptLateOrder(button.dataset.order!);
          break;
        case 'pick': {
          const select = this.root.querySelector<HTMLSelectElement>(`select[data-entry="${CSS.escape(button.dataset.entry!)}"]`)!;
          g.pick(button.dataset.entry!, select.value, this.now);
          this.say(`Saved: ${teamById(select.value)?.name}.`);
          break;
        }
        case 'random-picks': {
          // Stands in for entrants picking on their phones: a random unused team for anyone without a pick.
          if (g.state.phase !== 'picking') throw new LmsError('Picks are locked.');
          const random = seededRandom(this.data.seed++);
          let n = 0;
          for (const e of g.state.entries.filter((x) => x.status === 'in' && !g.pickOf(x.id))) {
            const teams = g.availableTeams(e.id);
            g.pick(e.id, teams[Math.floor(random() * teams.length)]!, this.now);
            n++;
          }
          this.say(`${n} entrants made their picks.`);
          break;
        }
        case 'pass-deadline':
          this.data.now = new Date(new Date(g.state.deadline).getTime() + 60_000).toISOString();
          g.lock(this.now);
          this.say('Deadline passed: picks locked, missing picks auto-assigned, picks revealed.');
          break;
        case 'play':
        case 'play-full': {
          if (g.state.phase !== 'locked') throw new LmsError('Pass the deadline first.');
          const random = seededRandom(this.data.seed++);
          const minutes = action === 'play' ? 15 : 90;
          for (const f of g.fixturesOf(g.state.matchweek)) g.updateFixture(f.id, playMinutes(f, minutes, random));
          break;
        }
        case 'save-score': {
          const id = button.dataset.fixture!;
          const row = button.closest('.score-row')!;
          const num = (role: string) => Number(row.querySelector<HTMLInputElement>(`[data-role="${role}"]`)!.value);
          const status = row.querySelector<HTMLSelectElement>('[data-role="status"]')!.value as PlFixture['status'];
          g.updateFixture(id, { homeScore: num('home'), awayScore: num('away'), status, minute: status === 'finished' ? 90 : num('minute') });
          break;
        }
        case 'postpone':
          g.postpone(button.dataset.fixture!);
          this.say('Match postponed: its picks moved to the easiest unused team still to play.');
          break;
        case 'confirm': {
          const mw = g.state.matchweek;
          g.confirmMatchweek();
          if (g.state.phase === 'picking') this.data.now = new Date(new Date(g.state.deadline).getTime() - 3 * 86_400_000).toISOString();
          this.say(`Matchweek ${mw} confirmed.`);
          break;
        }
        case 'scenario':
        case 'scenario-winner': {
          const { game, now } = action === 'scenario' ? eightWeeksIn() : tenWeeksToAWinner();
          this.game = game;
          this.data = { game: game.state, now, seed: 2027, viewer: this.data.viewer, closed: false, past: this.data.past ?? [] };
          this.say(
            action === 'scenario'
              ? 'Loaded: 35 entered, 8 matchweeks played, 25 out, 10 left; matchweek 29 picks open.'
              : `Loaded: 35 entered, 10 matchweeks played, one winner: ${game.prize().winners.join(', ')}.`,
          );
          break;
        }
        case 'reset':
          this.store.clear();
          this.data = newSave();
          this.game = new LmsGame(this.data.game);
          this.say('Started again.');
          break;
      }
    } catch (err) {
      this.say(err instanceof Error ? err.message : String(err), true);
    }
    this.saveAndRender();
  }

  private archive(): void {
    const s = this.game.state;
    if (s.phase !== 'finished') throw new LmsError('Only a finished competition can be closed.');
    const prize = this.game.prize();
    const past: PastCompetition = { startMatchweek: s.startMatchweek, endMatchweek: s.matchweek, entered: s.entries.length, winners: prize.winners, prizePerWinner: prize.perWinner };
    this.data.past = [past, ...(this.data.past ?? [])];
  }

  private say(text: string, problem = false): void {
    this.message.textContent = text;
    this.message.classList.toggle('lms-message--problem', problem);
  }

  private saveAndRender(): void {
    this.data.game = this.game.state;
    this.store.save(this.data);
    this.render();
  }

  private render(): void {
    const g = this.game;
    const viewer = this.data.viewer;
    this.renderViewerOptions();
    const clockLine = `<p class="lms-clock">Prototype clock: <strong>${when(this.data.now)}</strong></p>`;
    if (this.data.closed) {
      this.root.innerHTML = clockLine + this.closedView(viewer === ORGANISER);
      return;
    }
    const view = g.view(viewer === ORGANISER ? null : viewer, viewer === ORGANISER);
    const clock = clockLine;
    if (view.access === 'none') {
      this.root.innerHTML = `${clock}
        <section class="lms-card" aria-labelledby="enter-title">
          <h2 id="enter-title">Enter Last Man Standing</h2>
          <p>${viewer ? "You're signed in, but you haven't entered this competition." : 'Sign in to see the board.'} Only people who have entered can see who's in, who's out and the picks.</p>
          <p>${view.entered} entered so far. Entry is ${gbp(g.state.settings.entryFee)} on the club shop; you'll then get an email with a sign-in link.</p>
          <p><a class="btn btn--navy" href="/shop/">Enter on the club shop</a></p>
        </section>`;
      return;
    }
    const tabs: Tab[] = view.access === 'organiser' ? ['week', 'history', 'organiser'] : ['week', 'history'];
    if (!tabs.includes(this.tab)) this.tab = 'week';
    const panel =
      this.tab === 'week' ? `${this.mine(view)}${this.board(view)}` : this.tab === 'history' ? this.historySection(view) : this.organiser(view);
    const tabList = tabs
      .map((t) => `<button type="button" role="tab" id="tab-${t}" data-tab="${t}" aria-controls="lms-panel" aria-selected="${t === this.tab}" tabindex="${t === this.tab ? 0 : -1}">${TAB_LABEL[t]}</button>`)
      .join('');
    this.root.innerHTML = `${clock}${this.status(view)}
      <div class="lms-tabs" role="tablist" aria-label="Last Man Standing">${tabList}</div>
      <div id="lms-panel" class="lms-panel" role="tabpanel" aria-labelledby="tab-${this.tab}">${panel}</div>`;
  }

  private renderViewerOptions(): void {
    const people = [...new Map(this.game.state.entries.map((e) => [e.email, e.name])).entries()];
    const late = this.game.state.lateOrders.map((o) => [o.email, `${o.name} (late, not entered)`] as const);
    const options: [string, string][] = [
      ['', 'Not signed in'],
      ['visitor@example.com', 'Someone who has not entered'],
      ...people.map(([email, name]) => [email, name] as [string, string]),
      ...late.map(([e, n]) => [e, n] as [string, string]),
      [ORGANISER, 'Organiser'],
    ];
    const html = options.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('');
    if (this.viewerSelect.innerHTML !== html) this.viewerSelect.innerHTML = html;
    this.viewerSelect.value = this.data.viewer ?? '';
  }

  /** No competition running: a short notice, the last winners, and for the organiser a Start button. */
  private closedView(organiser: boolean): string {
    const s = this.game.state;
    const past = this.data.past ?? [];
    const pastList = past.length
      ? `<h3>Past competitions</h3><ul class="lms-past">${past
          .map((p) => `<li>Matchweeks ${p.startMatchweek} to ${p.endMatchweek}, ${p.entered} entered: ${p.winners.length > 1 ? 'winners' : 'winner'} ${p.winners.map(esc).join(', ')} (${gbp(p.prizePerWinner)}${p.winners.length > 1 ? ' each' : ''})</li>`)
          .join('')}</ul>`
      : '';
    const start = organiser
      ? `<section class="lms-card lms-organiser" aria-labelledby="org-title"><h2 id="org-title">Organiser</h2>
          <p>Nobody can see or enter Last Man Standing until you start it. Put the entry product on the club shop first.</p>
          <p>Next competition: starts <strong>matchweek ${s.startMatchweek}</strong>, picks close <strong>${when(s.deadline)}</strong>.</p>
          <p><button class="btn btn--yellow" type="button" data-action="start">Start Last Man Standing</button></p>
        </section>`
      : '';
    return `<section class="lms-card" aria-labelledby="closed-title"><h2 id="closed-title">Last Man Standing isn't running right now</h2>
        <p>The next competition will be announced on the club's news and social media. Entry will be on the club shop.</p>
        ${pastList}
      </section>${start}`;
  }

  private status(v: Extract<LmsView, { access: 'entrant' | 'organiser' }>): string {
    const winners = v.prize.winners.length
      ? `<p class="lms-winners"><strong>${v.prize.winners.length > 1 ? 'Winners, sharing the prize' : 'Winner'}:</strong> ${v.prize.winners.map(esc).join(', ')}: ${gbp(v.prize.perWinner)}${v.prize.winners.length > 1 ? ' each' : ''}.</p>`
      : '';
    const inShare = v.counts.entered ? (v.counts.in / v.counts.entered) * 100 : 0;
    return `<section class="lms-card lms-status" aria-labelledby="status-title">
      <h2 id="status-title">Matchweek ${v.matchweek}</h2>
      <p class="lms-phase" data-phase="${v.phase}">${esc(PHASE_LABEL[v.phase] ?? v.phase)}${v.phase === 'picking' ? `: picks close <strong>${when(v.deadline)}</strong>` : ''}</p>
      <p class="lms-counts"><strong>${v.counts.in}</strong> in · <strong>${v.counts.out}</strong> out · ${v.counts.entered} entered</p>
      <div class="lms-bar" role="img" aria-label="${v.counts.in} of ${v.counts.entered} still in"><span style="width:${inShare}%"></span></div>
      <p class="lms-prize">Prize pot <strong>${gbp(v.prize.pot)}</strong></p>
      ${winners}
    </section>`;
  }

  private mine(v: Extract<LmsView, { access: 'entrant' | 'organiser' }>): string {
    if (!v.mine.length) return '';
    const open = v.phase === 'picking';
    const items = v.mine
      .map(({ entry, pick, available, used }) => {
        const label = esc(this.game.label(entry));
        const state =
          entry.status === 'winner' ? 'Winner' : entry.status === 'out' ? `Out in matchweek ${entry.outInMatchweek}` : pick ? `Your pick: ${chip(pick.team)} ${esc(teamById(pick.team)?.name ?? '')}${pick.autoAssigned ? ' (auto-assigned)' : ''}` : 'No pick yet';
        const form =
          open && entry.status === 'in'
            ? `<div class="lms-pick">
                <label for="pick-${esc(entry.id)}">Pick a team for matchweek ${v.matchweek}</label>
                <select id="pick-${esc(entry.id)}" data-entry="${esc(entry.id)}">${available
                  .map((t) => `<option value="${t}"${pick?.team === t ? ' selected' : ''}>${esc(teamById(t)?.name ?? t)}${this.opponent(t)}</option>`)
                  .join('')}</select>
                <button class="btn btn--yellow" type="button" data-action="pick" data-entry="${esc(entry.id)}">Save pick</button>
              </div>`
            : '';
        const usedHtml = used.length ? `<p class="lms-used">Used: ${used.map(chip).join(' ')}</p>` : '';
        return `<li class="lms-entry" data-entry-id="${esc(entry.id)}"><h3>${label}</h3><p>${state}</p>${form}${usedHtml}</li>`;
      })
      .join('');
    return `<section class="lms-card" aria-labelledby="mine-title"><h2 id="mine-title">Your entries</h2><ul class="lms-entries">${items}</ul></section>`;
  }

  private opponent(team: string): string {
    const f = this.game.fixtureFor(team);
    if (!f) return '';
    const home = f.home === team;
    return ` (${home ? 'v' : 'at'} ${teamById(home ? f.away : f.home)?.name})`;
  }

  private board(v: Extract<LmsView, { access: 'entrant' | 'organiser' }>): string {
    if (!v.picksRevealed) {
      const rows = v.board
        .filter((r) => r.entry.status === 'in')
        .map((r) => `<li>${r.hasPicked ? '<span class="tick" aria-hidden="true">✓</span>' : '<span class="tick tick--no" aria-hidden="true">…</span>'} ${esc(this.game.label(r.entry))} <span class="visually-hidden">${r.hasPicked ? 'has picked' : 'not picked yet'}</span></li>`)
        .join('');
      return `<section class="lms-card" aria-labelledby="board-title"><h2 id="board-title">Who has picked</h2>
        <p class="muted">Picks stay hidden until the deadline. Anyone without a pick then gets the unused team with the easiest match.</p>
        <ul class="lms-picked">${rows}</ul></section>`;
    }
    const score = (f: PlFixture) =>
      f.status === 'scheduled' ? `<span class="muted">${when(f.kickoff)}</span>` : f.status === 'postponed' ? '<strong>Postponed</strong>' : `<strong>${f.homeScore}–${f.awayScore}</strong> <span class="lms-minute">${f.status === 'finished' ? 'FT' : `${f.minute}'`}</span>`;
    const picked = (f: PlFixture) => v.board.some((r) => r.team === f.home || r.team === f.away);
    // A card for each match someone picked; the other matches in one short list.
    const cards = v.fixtures
      .filter(picked)
      .map((f) => {
        const side = (team: string) => {
          const rows = v.board.filter((r) => r.team === team);
          if (!rows.length) return '';
          const names = rows.map((r) => `<li class="lms-name" data-outcome="${r.outcome}">${esc(this.game.label(r.entry))}${r.autoAssigned ? ' <small>(auto)</small>' : ''}</li>`).join('');
          return `<div class="lms-side">${chip(team)}<ul>${names}</ul></div>`;
        };
        return `<li class="lms-match" data-fixture="${f.id}"><p class="lms-match__head">${esc(teamById(f.home)?.name ?? f.home)} v ${esc(teamById(f.away)?.name ?? f.away)} · ${score(f)}</p>${side(f.home)}${side(f.away)}</li>`;
      })
      .join('');
    const others = v.fixtures.filter((f) => !picked(f));
    const otherList = others.length
      ? `<h3>Other matches</h3><ul class="lms-others">${others.map((f) => `<li>${chip(f.home)} v ${chip(f.away)} ${score(f)}</li>`).join('')}</ul>`
      : '';
    const all = v.board.map((r) => this.boardRow(r)).join('');
    const byTeam = this.byTeam(v.board);
    return `<section class="lms-card" aria-labelledby="board-title"><h2 id="board-title">The board</h2>
      <p class="lms-key"><span data-outcome="winning">Going through</span><span data-outcome="losing">Going out</span><span data-outcome="pending">Not started</span><span data-outcome="out">Already out</span></p>
      <ul class="lms-matches">${cards}</ul>
      ${otherList}
      <h3>Everyone, A to Z</h3><ul class="lms-all">${all}</ul>
      ${byTeam}</section>`;
  }

  private boardRow(r: BoardRow): string {
    const label = esc(this.game.label(r.entry));
    if (r.entry.status === 'out') return `<li class="lms-row" data-outcome="out">${label} <span>out in matchweek ${r.entry.outInMatchweek}</span></li>`;
    if (r.entry.status === 'winner') return `<li class="lms-row" data-outcome="won">${label} <span>winner</span></li>`;
    if (!r.team) return `<li class="lms-row" data-outcome="pending">${label} <span>no pick</span></li>`;
    const f = r.fixture;
    const score = f && f.status !== 'scheduled' && f.status !== 'postponed' ? ` ${f.homeScore}–${f.awayScore} ${f.status === 'finished' ? 'FT' : `${f.minute}'`}` : '';
    return `<li class="lms-row" data-outcome="${r.outcome}">${label} ${chip(r.team)}<span>${OUTCOME_LABEL[r.outcome!]}${score}</span></li>`;
  }

  /** Everyone's picks, matchweek by matchweek, and where each went out. */
  private historySection(v: Extract<LmsView, { access: 'entrant' | 'organiser' }>): string {
    const head = v.matchweeks.map((mw) => `<th scope="col">MW${mw}</th>`).join('');
    const cell = (c: (typeof v.history)[number]['cells'][number]) => {
      if (c.result === 'hidden') return '<td data-result="hidden"><span aria-label="picked, hidden until the deadline">✓</span></td>';
      if (c.result === 'none') return '<td data-result="none"></td>';
      const label = c.result === 'out' ? 'out' : c.result === 'current' ? 'this week' : 'won';
      return `<td data-result="${c.result}">${c.team ? chip(c.team) : '–'}<span class="visually-hidden"> ${label}${c.autoAssigned ? ', auto-assigned' : ''}</span>${c.autoAssigned ? '<sup aria-hidden="true">A</sup>' : ''}</td>`;
    };
    const rows = v.history
      .map((r) => {
        const status = r.entry.status === 'winner' ? '🏆 Winner' : r.entry.status === 'out' ? `Out MW${r.entry.outInMatchweek}` : 'Still in';
        return `<tr data-status="${r.entry.status}"><th scope="row">${esc(this.game.label(r.entry))}</th><td class="lms-history__status">${status}</td>${r.cells.map(cell).join('')}</tr>`;
      })
      .join('');
    const max = Math.max(1, v.counts.entered);
    const bars = v.survivors
      .map((s) => `<li><span class="lms-survivors__mw">MW${s.matchweek}</span><span class="lms-teambar"><span style="width:${(s.left / max) * 100}%"></span></span><span>${s.left}</span></li>`)
      .join('');
    return `<section class="lms-card" aria-labelledby="history-title"><h2 id="history-title">Every pick so far</h2>
      <p class="muted">Green: won, through. Red: the week they went out. <sup>A</sup> = auto-assigned. This week's picks show after the deadline.</p>
      <div class="lms-history-wrap" tabindex="0" role="region" aria-label="Every pick so far, scrolls sideways">
        <table class="lms-history"><thead><tr><th scope="col">Entry</th><th scope="col">Status</th>${head}</tr></thead><tbody>${rows}</tbody></table>
      </div>
      ${bars ? `<h3>Still in after each matchweek</h3><ul class="lms-survivors">${bars}</ul>` : ''}
    </section>`;
  }

  private byTeam(board: BoardRow[]): string {
    const counts = new Map<string, number>();
    for (const r of board) if (r.team) counts.set(r.team, (counts.get(r.team) ?? 0) + 1);
    if (!counts.size) return '';
    const max = Math.max(...counts.values());
    const bars = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([team, n]) => `<li>${chip(team)}<span class="lms-teambar"><span style="width:${(n / max) * 100}%"></span></span><span>${n}</span></li>`)
      .join('');
    return `<h3>Picks by team</h3><ul class="lms-byteam">${bars}</ul>`;
  }

  private organiser(v: Extract<LmsView, { access: 'entrant' | 'organiser' }>): string {
    const s = this.game.state;
    const late = s.lateOrders.length
      ? `<h3>Late orders</h3><ul>${s.lateOrders
          .map((o) => `<li>${esc(o.name)} (${o.quantity})${this.game.isOpenForEntries() ? ` <button class="btn btn--navy" type="button" data-action="accept-late" data-order="${o.orderId}">Accept</button>` : ' <span class="muted">entries closed: refund in GoDaddy</span>'}</li>`)
          .join('')}</ul>`
      : '';
    const scores = v.fixtures
      .map(
        (f) => `<li class="score-row">
          <span class="score-row__teams">${chip(f.home)} v ${chip(f.away)}</span>
          <label>${esc(f.home)} <input type="number" min="0" inputmode="numeric" data-role="home" value="${f.homeScore}"></label>
          <label>${esc(f.away)} <input type="number" min="0" inputmode="numeric" data-role="away" value="${f.awayScore}"></label>
          <label>Minute <input type="number" min="0" max="90" inputmode="numeric" data-role="minute" value="${f.minute}"></label>
          <label>Status <select data-role="status">${(['scheduled', 'live', 'finished'] as const).map((st) => `<option${f.status === st ? ' selected' : ''}>${st}</option>`).join('')}</select></label>
          <button class="btn btn--navy" type="button" data-action="save-score" data-fixture="${f.id}">Save score</button>
          <button class="btn btn--ghost-dark" type="button" data-action="postpone" data-fixture="${f.id}"${f.status !== 'scheduled' ? ' disabled' : ''}>Postpone</button>
        </li>`,
      )
      .join('');
    return `<section class="lms-card lms-organiser" aria-labelledby="org-title"><h2 id="org-title">Organiser</h2>
      <p>${s.entries.length} entries from ${s.ordersSeen.length} shop orders. Entries ${this.game.isOpenForEntries() ? 'open' : 'closed'}.</p>
      ${
        v.phase === 'finished'
          ? `<p>The competition is over. Start the next one straight away, or hide Last Man Standing until you're ready.</p>
             <p class="lms-buttons"><button class="btn btn--yellow" type="button" data-action="start-next">Start the next competition (from matchweek ${v.matchweek + 1})</button>
             <button class="btn btn--ghost-dark" type="button" data-action="close">Hide until the next one</button></p>`
          : `<p><button class="btn btn--yellow" type="button" data-action="confirm"${v.phase === 'awaiting-confirm' ? '' : ' disabled'}>Confirm matchweek ${v.matchweek}</button></p>`
      }
      ${late}
      <details><summary>Type a score by hand (if the feed is wrong or down)</summary><ul class="lms-scores">${scores}</ul></details>
    </section>`;
  }
}
