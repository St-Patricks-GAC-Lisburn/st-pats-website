import { Format } from '../../lib/format';
import { BrandKit, COLOURS, el, type Node } from './BrandKit';
import { OpponentLogoLibrary } from './OpponentLogoLibrary';
import type { GraphicChange, GraphicGame, GraphicResult, WeekPage } from './GraphicsPlanner';

/** Instagram/Facebook feed post (4:5) and story (9:16). */
export type GraphicSize = 'feed' | 'story';
export const SIZES: Record<GraphicSize, { width: number; height: number }> = {
  feed: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
};

/** Shared context every template can use. */
export interface TemplateContext {
  kit: BrandKit;
  logos: OpponentLogoLibrary;
  /** The site's address for the footer, e.g. "stpatsgac.com". */
  site: string;
}

/** One kind of graphic: turns its data into a layout at a given size. */
export interface GraphicTemplate<T> {
  readonly name: string;
  layout(data: T, size: GraphicSize, ctx: TemplateContext): Node;
}

const longDate = (iso: string) => Format.date(iso, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = (iso: string) => Format.date(iso, { weekday: 'short', day: 'numeric', month: 'short' });
const range = (start: string, end: string) => `${Format.date(start, { day: 'numeric', month: 'short' })} – ${Format.date(end, { day: 'numeric', month: 'short' })}`;

/** Navy page with crest and club name at the top, the title, and a yellow footer with the site address. */
function frame(size: GraphicSize, ctx: TemplateContext, kicker: string, title: string, body: Node | Node[], footer?: string): Node {
  const { width, height } = SIZES[size];
  return el('div', { width, height, display: 'flex', flexDirection: 'column', backgroundColor: COLOURS.navy, fontFamily: 'Inter', color: COLOURS.white }, [
    el('div', { display: 'flex', flexDirection: 'column', flex: 1, padding: size === 'story' ? '120px 72px 40px' : '64px 72px 40px' }, [
      el('div', { display: 'flex', alignItems: 'center' }, [
        el('img', { width: 96, height: 92 }, undefined, { src: ctx.kit.crest, width: 96, height: 92 }),
        el('div', { display: 'flex', flexDirection: 'column', marginLeft: 24 }, [
          el('div', { fontSize: 30, color: COLOURS.white }, 'St Pats Lisburn GAC'),
          el('div', { fontSize: 24, color: COLOURS.mist }, 'Naomh Pádraig'),
        ]),
      ]),
      el('div', { fontSize: 36, color: COLOURS.yellow, marginTop: size === 'story' ? 72 : 48 }, kicker),
      el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: title.length > 22 ? 84 : 104, lineHeight: 1, marginTop: 8 }, title),
      el('div', { display: 'flex', flexDirection: 'column', flex: 1, marginTop: 36 }, body),
    ]),
    el('div', { display: 'flex', alignItems: 'center', justifyContent: 'center', height: 96, backgroundColor: COLOURS.yellow, color: COLOURS.navy, fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 36 }, footer ?? ctx.site),
  ]);
}

/** Our crest, or the opponent's logo, or the opponent's initials on a badge. */
function badge(ctx: TemplateContext, opponent: string | null, px: number): Node {
  if (opponent === null) return el('img', { width: px, height: px * 0.956 }, undefined, { src: ctx.kit.crest, width: px, height: Math.round(px * 0.956) });
  // On a white disc: many crests are dark or have white backgrounds, and vanish on navy.
  // An amalgamation shows its two clubs' crests side by side.
  const logos = ctx.logos.logosFor(opponent).slice(0, 2);
  if (logos.length) {
    const inner = Math.round(logos.length === 1 ? px * 0.74 : px * 0.42);
    return el('div', {
      width: px, height: px, borderRadius: px / 2, display: 'flex', alignItems: 'center', justifyContent: 'center',
      backgroundColor: COLOURS.white, border: `8px solid ${COLOURS.mist}`,
    }, logos.map((logo) => el('img', { width: inner, height: inner, objectFit: 'contain', margin: logos.length === 1 ? 0 : 4 }, undefined, { src: ctx.kit.imageData(logo), width: inner, height: inner })));
  }
  return el('div', {
    width: px, height: px, borderRadius: px / 2, display: 'flex', alignItems: 'center', justifyContent: 'center',
    backgroundColor: COLOURS.navyLight, border: `8px solid ${COLOURS.mist}`, color: COLOURS.white,
    fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: px * 0.36,
  }, OpponentLogoLibrary.initials(opponent));
}

function venueLine(g: GraphicGame): string {
  return [g.home ? 'Home' : 'Away', g.venue].filter(Boolean).join(' · ');
}

/** Monday post: every team's games this week (one page of a busy week). */
export class FixturesWeekTemplate implements GraphicTemplate<WeekPage> {
  readonly name = 'fixtures-week';

  layout(week: WeekPage, size: GraphicSize, ctx: TemplateContext): Node {
    const rows = week.games.map((g) =>
      el('div', { display: 'flex', padding: '18px 0', borderBottom: '2px solid rgba(255,255,255,0.15)' }, [
        el('div', { display: 'flex', flexDirection: 'column', width: 220 }, [
          el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 40 }, shortDate(g.date)),
          el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 38, color: COLOURS.yellow }, Format.time(g.time)),
        ]),
        el('div', { display: 'flex', flexDirection: 'column', flex: 1 }, [
          el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 44 }, g.team),
          el('div', { fontSize: 28, color: COLOURS.mist }, `v ${g.opponent}`),
          el('div', { fontSize: 22, color: COLOURS.mist, marginTop: 4 }, venueLine(g)),
        ]),
      ]),
    );
    const kicker = week.pages > 1 ? `${range(week.start, week.end)} · ${week.page} of ${week.pages}` : range(week.start, week.end);
    return frame(size, ctx, kicker, 'Games this week', rows);
  }
}

/** One poster per game: both crests, date, throw-in time and venue. */
export class MatchDayTemplate implements GraphicTemplate<GraphicGame> {
  readonly name = 'match-day';

  layout(g: GraphicGame, size: GraphicSize, ctx: TemplateContext): Node {
    const px = size === 'story' ? 300 : 250;
    const body = el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, justifyContent: 'center' }, [
      el('div', { display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%' }, [
        badge(ctx, null, px),
        el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 96, color: COLOURS.yellow, margin: '0 44px' }, 'v'),
        badge(ctx, g.opponent, px),
      ]),
      el('div', { fontSize: 36, marginTop: 36, textAlign: 'center' }, g.opponent),
      el('div', { fontSize: 28, color: COLOURS.mist, marginTop: 10, textAlign: 'center' }, g.competition),
      el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 64, marginTop: size === 'story' ? 88 : 48 }, longDate(g.date)),
      el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 110, color: COLOURS.yellow, lineHeight: 1 }, g.time ? Format.time(g.time) : 'Time TBC'),
      el('div', { fontSize: 30, color: COLOURS.mist, marginTop: 16 }, venueLine(g)),
    ]);
    return frame(size, ctx, 'Match day', g.team, body);
  }
}

/** Full time: scoreboard-style score, or a walkover. */
export class ResultTemplate implements GraphicTemplate<GraphicResult> {
  readonly name = 'result';

  layout(r: GraphicResult, size: GraphicSize, ctx: TemplateContext): Node {
    const outcome = { win: ['Win', COLOURS.win], loss: ['Loss', COLOURS.loss], draw: ['Draw', COLOURS.draw] }[r.outcome];
    const side = (name: string, score: string | null) =>
      el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', width: 420 }, [
        el('div', { display: 'flex', alignItems: 'center', justifyContent: 'center', width: 400, height: 220, backgroundColor: COLOURS.navyDeep, border: `4px solid ${COLOURS.navyLight}`, borderRadius: 16, fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 150 }, score ?? '–'),
        el('div', { fontSize: 30, marginTop: 18, textAlign: 'center', color: COLOURS.mist }, name),
      ]);
    const scores = r.walkover
      ? el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center' }, [
          el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 110 }, 'Walkover'),
          el('div', { fontSize: 32, color: COLOURS.mist }, r.outcome === 'win' ? `${r.opponent} conceded` : 'St Pats conceded'),
        ])
      : el('div', { display: 'flex', justifyContent: 'space-between', width: '100%' }, [side('St Pats', r.ourScore), side(r.opponent, r.theirScore)]);
    const body = el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, justifyContent: 'center' }, [
      el('div', { fontSize: 30, color: COLOURS.mist, marginBottom: 36 }, `${r.competition} · ${shortDate(r.date)}`),
      scores,
      el('div', { display: 'flex', marginTop: 48, padding: '10px 36px', borderRadius: 999, backgroundColor: outcome[1], fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 48 }, outcome[0]),
    ]);
    return frame(size, ctx, 'Full time', r.team, body);
  }
}

/** A game that moved, was added, or is off. */
export class FixtureChangeTemplate implements GraphicTemplate<GraphicChange> {
  readonly name = 'fixture-change';

  layout(c: GraphicChange, size: GraphicSize, ctx: TemplateContext): Node {
    const g = c.game;
    const when = (d: { date: string; time: string }) => `${longDate(d.date)}, ${Format.time(d.time)}`;
    const kicker = c.kind === 'new' ? 'New fixture' : c.kind === 'removed' ? 'Game off' : 'Fixture change';
    const body = el('div', { display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }, [
      el('div', { fontSize: 38 }, `v ${g.opponent}`),
      el('div', { fontSize: 28, color: COLOURS.mist, marginTop: 8 }, g.competition),
      c.before && c.kind === 'moved'
        ? el('div', { display: 'flex', flexDirection: 'column', marginTop: 56 }, [
            el('div', { fontSize: 28, color: COLOURS.mist }, 'Was'),
            el('div', { fontSize: 40, color: COLOURS.mist, textDecoration: 'line-through' }, `${when(c.before)}${c.before.venue && c.before.venue !== g.venue ? ` · ${c.before.venue}` : ''}`),
          ])
        : null,
      el('div', { display: 'flex', flexDirection: 'column', marginTop: 48 }, [
        el('div', { fontSize: 28, color: COLOURS.yellow }, c.kind === 'removed' ? 'Was due' : 'Now'),
        el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 72, lineHeight: 1.05, textDecoration: c.kind === 'removed' ? 'line-through' : 'none' }, longDate(g.date)),
        el('div', { fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: 96, color: COLOURS.yellow, lineHeight: 1 }, g.time ? Format.time(g.time) : 'Time TBC'),
        el('div', { fontSize: 30, color: COLOURS.mist, marginTop: 12 }, venueLine(g)),
      ]),
    ]);
    return frame(size, ctx, kicker, g.team, body);
  }
}

/** Weekly "Volunteers wanted" (story first). */
export class VolunteersTemplate implements GraphicTemplate<{ areas: string[] }> {
  readonly name = 'volunteers';

  layout(data: { areas: string[] }, size: GraphicSize, ctx: TemplateContext): Node {
    const body = el('div', { display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }, [
      el('div', { fontSize: 36, marginBottom: 32 }, 'Could you help with:'),
      ...data.areas.map((a) =>
        el('div', { display: 'flex', alignItems: 'center', marginBottom: size === 'story' ? 34 : 24 }, [
          el('div', { width: 22, height: 22, backgroundColor: COLOURS.yellow, marginRight: 24 }),
          el('div', { fontSize: 38, flex: 1 }, a),
        ]),
      ),
      el('div', { fontSize: 32, color: COLOURS.mist, marginTop: 28 }, 'An hour a week makes a real difference.'),
    ]);
    return frame(size, ctx, 'The club runs on volunteers', 'Volunteers wanted', body, `Sign up: ${ctx.site}/volunteer`);
  }
}

/** Draws any template to a PNG at feed or story size. */
export class GraphicRenderer {
  constructor(private readonly ctx: TemplateContext) {}

  render<T>(template: GraphicTemplate<T>, data: T, size: GraphicSize): Promise<Buffer> {
    const { width, height } = SIZES[size];
    return this.ctx.kit.png(template.layout(data, size, this.ctx), width, height);
  }
}
