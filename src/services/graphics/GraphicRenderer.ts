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
  /** A sponsor shown in every footer (logo path under public/ and its pixel size). */
  sponsor?: { name: string; logo: string; width: number; height: number };
}

/** One kind of graphic: turns its data into a layout at a given size. */
export interface GraphicTemplate<T> {
  readonly name: string;
  layout(data: T, size: GraphicSize, ctx: TemplateContext): Node;
}

const longDate = (iso: string) => Format.date(iso, { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = (iso: string) => Format.date(iso, { weekday: 'short', day: 'numeric', month: 'short' });
const range = (start: string, end: string) => `${Format.date(start, { day: 'numeric', month: 'short' })} – ${Format.date(end, { day: 'numeric', month: 'short' })}`;

/** Heavy italic headline type (Barlow Condensed 900 italic). */
const heavy = (fontSize: number, extra: Record<string, unknown> = {}) =>
  ({ fontFamily: 'Barlow Condensed', fontWeight: 900, fontStyle: 'italic', fontSize, textTransform: 'uppercase', lineHeight: 1, ...extra });
const SHADOW = '0 6px 0 rgba(0,0,0,0.35), 0 0 36px rgba(61,143,209,0.55)';
const SKEW = 'skewX(-12deg)';
const DROP = '0 10px 0 rgba(0,0,0,0.35)';

/** A slanted block of colour (labels, outcomes). */
function tag(text: string, fontSize: number, bg: string = COLOURS.yellow, color: string = COLOURS.navy, extra: Record<string, unknown> = {}): Node {
  return el('div', { display: 'flex', alignSelf: 'flex-start', padding: `${Math.round(fontSize * 0.14)}px ${Math.round(fontSize * 0.5)}px`, backgroundColor: bg, transform: SKEW, ...extra }, [
    el('div', { ...heavy(fontSize), color, letterSpacing: 2 }, text),
  ]);
}

/** Club-colour stripes, rotated, for the corners. */
function stripes(style: Record<string, unknown>): Node {
  return el('div', { position: 'absolute', display: 'flex', height: 760, ...style }, [
    el('div', { width: 70, height: '100%', backgroundColor: COLOURS.yellow }),
    el('div', { width: 22, height: '100%', marginLeft: 18, backgroundColor: COLOURS.sky }),
    el('div', { width: 10, height: '100%', marginLeft: 14, backgroundColor: 'rgba(255,255,255,0.85)' }),
  ]);
}

/** Navy page lit from the centre: halftone dots, stripes, a crest watermark and side text behind the content, and a yellow footer with the site address. */
function backdrop(size: GraphicSize, ctx: TemplateContext, content: Node[], footer?: string): Node {
  const { width, height } = SIZES[size];
  const story = size === 'story';
  const dots = (style: Record<string, unknown>) => el('div', {
    position: 'absolute', width: 420, height: 420, opacity: 0.5,
    backgroundImage: 'radial-gradient(circle, rgba(255,207,81,0.55) 0px, rgba(255,207,81,0.55) 3px, rgba(255,207,81,0) 4px)', backgroundSize: '24px 24px', ...style,
  });
  return el('div', {
    position: 'relative', overflow: 'hidden', width, height, display: 'flex', flexDirection: 'column', color: COLOURS.white, fontFamily: 'Inter',
    backgroundColor: COLOURS.navyDeep, backgroundImage: 'linear-gradient(160deg, #0d5a8c 0%, #063450 40%, #021623 100%)',
  }, [
    // Decoration first; the content is positioned too, so it paints on top.
    el('div', { position: 'absolute', top: 0, left: 0, width, height, backgroundImage: `radial-gradient(circle at 50% ${story ? 46 : 52}%, rgba(61,143,209,0.55) 0%, rgba(61,143,209,0) 55%)` }),
    el('div', { position: 'absolute', top: 0, left: 0, width, height, backgroundImage: 'repeating-linear-gradient(118deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 3px, rgba(255,255,255,0) 3px, rgba(255,255,255,0) 34px)' }),
    dots({ top: -60, right: -60, transform: 'rotate(45deg)' }),
    dots({ bottom: 40, left: -140, transform: 'rotate(45deg)' }),
    el('img', { position: 'absolute', right: -300, top: Math.round(height * 0.3), width: 940, height: 899, opacity: 0.06, transform: 'rotate(-14deg)' }, undefined, { src: ctx.kit.crest, width: 940, height: 899 }),
    stripes({ top: -430, right: -40, transform: 'rotate(38deg)' }),
    stripes({ bottom: -520, left: -230, transform: 'rotate(38deg)' }),
    el('div', {
      position: 'absolute', left: width - 34 - height / 2, top: height / 2 - 16, width: height, height: 32, display: 'flex', alignItems: 'center', justifyContent: 'center',
      transform: 'rotate(90deg)', fontSize: 20, fontWeight: 700, letterSpacing: 10, textTransform: 'uppercase', color: 'rgba(201,216,230,0.35)',
    }, 'Naomh Pádraig · St Pats Lisburn GAC · Naomh Pádraig'),
    el('div', { position: 'relative', display: 'flex', flexDirection: 'column', flex: 1, padding: story ? '120px 72px 48px' : '60px 72px 40px' }, content),
    el('div', { position: 'relative', display: 'flex', height: 10, backgroundColor: COLOURS.sky }),
    footerBar(ctx, footer ?? ctx.site),
  ]);
}

/** Yellow footer: the site address, with the sponsor's logo on a white panel when there is one. */
function footerBar(ctx: TemplateContext, text: string): Node {
  const bar = { position: 'relative', display: 'flex', alignItems: 'center', backgroundImage: 'linear-gradient(90deg, #ffd96e 0%, #ffcf51 50%, #ffb81c 100%)' };
  const label = el('div', { ...heavy(ctx.sponsor && text.length > 20 ? 36 : 46), color: COLOURS.navy, letterSpacing: 3 }, text);
  const sp = ctx.sponsor;
  if (!sp) return el('div', { ...bar, justifyContent: 'center', height: 100 }, [label]);
  const logoH = 128;
  const logoW = Math.round((sp.width / sp.height) * logoH);
  return el('div', { ...bar, justifyContent: 'space-between', height: 136, paddingRight: 56 }, [
    el('div', { display: 'flex', alignItems: 'center', height: '100%', padding: '0 44px 0 56px', marginLeft: -20, backgroundColor: COLOURS.white, transform: SKEW, boxShadow: '6px 0 0 rgba(6,52,80,0.25)' }, [
      el('div', { display: 'flex', flexDirection: 'column', marginRight: 14, transform: 'skewX(12deg)' }, [
        el('div', { fontSize: 16, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase', color: COLOURS.navy }, 'Supported'),
        el('div', { fontSize: 16, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase', color: COLOURS.navy }, 'by'),
      ]),
      el('img', { width: logoW, height: logoH, transform: 'skewX(12deg)' }, undefined, { src: ctx.kit.imageData(sp.logo), width: logoW, height: logoH }),
    ]),
    label,
  ]);
}

function header(ctx: TemplateContext): Node {
  return el('div', { display: 'flex', alignItems: 'center' }, [
    el('img', { width: 92, height: 88 }, undefined, { src: ctx.kit.crest, width: 92, height: 88 }),
    el('div', { display: 'flex', flexDirection: 'column', marginLeft: 22 }, [
      el('div', { ...heavy(40), letterSpacing: 1 }, 'St Pats Lisburn GAC'),
      el('div', { fontSize: 22, color: COLOURS.mist, letterSpacing: 4, textTransform: 'uppercase', marginTop: 4 }, 'Naomh Pádraig'),
    ]),
  ]);
}

/** The standard page: header, a slanted kicker, a big title, then the body. */
function frame(size: GraphicSize, ctx: TemplateContext, kicker: string, title: string, body: Node | Node[], footer?: string): Node {
  const story = size === 'story';
  const titleSize = title.length > 18 ? 104 : title.length > 12 ? 128 : 150;
  return backdrop(size, ctx, [
    header(ctx),
    tag(kicker, 40, COLOURS.yellow, COLOURS.navy, { marginTop: story ? 72 : 44, marginLeft: 6 }),
    el('div', { ...heavy(titleSize, { lineHeight: 0.92 }), marginTop: 18, textShadow: SHADOW }, title),
    el('div', { display: 'flex', flexDirection: 'column', flex: 1, marginTop: 28 }, body),
  ], footer);
}

/** Giant stacked two-word headline ("MATCH" / "DAY") with an outlined echo behind it. */
function hero(top: string, bottom: string, fontSize: number): Node {
  const word = (text: string, color: string) => el('div', { position: 'relative', display: 'flex', height: Math.round(fontSize * 0.86) }, [
    el('div', { ...heavy(fontSize, { lineHeight: 0.86 }), position: 'absolute', left: 12, top: 12, color: 'rgba(0,0,0,0)', WebkitTextStroke: '3px rgba(61,143,209,0.9)' }, text),
    el('div', { ...heavy(fontSize, { lineHeight: 0.86 }), color, textShadow: '0 8px 0 rgba(0,0,0,0.35)' }, text),
  ]);
  return el('div', { display: 'flex', flexDirection: 'column' }, [word(top, COLOURS.white), word(bottom, COLOURS.yellow)]);
}

/** Our crest, or the opponent's logo, or the opponent's initials, on a glowing disc. */
function badge(ctx: TemplateContext, opponent: string | null, px: number): Node {
  const disc = (style: Record<string, unknown>, children: unknown) =>
    el('div', { width: px, height: px, borderRadius: px / 2, display: 'flex', alignItems: 'center', justifyContent: 'center', ...style }, children);
  if (opponent === null) {
    return disc({ boxShadow: '0 0 70px rgba(255,207,81,0.65)' }, [
      el('img', { width: px, height: Math.round(px * 0.956) }, undefined, { src: ctx.kit.crest, width: px, height: Math.round(px * 0.956) }),
    ]);
  }
  const glow = { border: `10px solid ${COLOURS.sky}`, boxShadow: '0 0 70px rgba(61,143,209,0.9)' };
  // On a white disc: many crests are dark or have white backgrounds, and vanish on navy.
  // An amalgamation shows its two clubs' crests side by side.
  const logos = ctx.logos.logosFor(opponent).slice(0, 2);
  if (logos.length) {
    const inner = Math.round(logos.length === 1 ? px * 0.72 : px * 0.4);
    return disc({ backgroundColor: COLOURS.white, ...glow },
      logos.map((logo) => el('img', { width: inner, height: inner, objectFit: 'contain', margin: logos.length === 1 ? 0 : 4 }, undefined, { src: ctx.kit.imageData(logo), width: inner, height: inner })));
  }
  return disc({ backgroundImage: `linear-gradient(160deg, ${COLOURS.navyLight} 0%, ${COLOURS.navyDeep} 100%)`, ...glow },
    [el('div', { ...heavy(px * 0.36), color: COLOURS.white }, OpponentLogoLibrary.initials(opponent))]);
}

function venueLine(g: GraphicGame): string {
  return [g.home ? 'Home' : 'Away', g.venue].filter(Boolean).join(' · ');
}

/** Monday post: every team's games this week (one page of a busy week). */
export class FixturesWeekTemplate implements GraphicTemplate<WeekPage> {
  readonly name = 'fixtures-week';

  layout(week: WeekPage, size: GraphicSize, ctx: TemplateContext): Node {
    const rows = week.games.map((g) =>
      el('div', { display: 'flex', alignItems: 'center', padding: '14px 0', borderBottom: '2px solid rgba(255,255,255,0.12)' }, [
        el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: 190, padding: '8px 0', backgroundColor: COLOURS.yellow, transform: SKEW, marginRight: 32 }, [
          el('div', { ...heavy(34), color: COLOURS.navy }, shortDate(g.date)),
          el('div', { ...heavy(40), color: COLOURS.navy }, g.time ? Format.time(g.time) : 'TBC'),
        ]),
        el('div', { display: 'flex', flexDirection: 'column', flex: 1 }, [
          el('div', { ...heavy(48) }, g.team),
          el('div', { fontSize: 28, fontWeight: 700, color: COLOURS.white, marginTop: 4 }, `v ${g.opponent}`),
          el('div', { fontSize: 22, color: COLOURS.mist, marginTop: 4, textTransform: 'uppercase', letterSpacing: 2 }, venueLine(g)),
        ]),
      ]),
    );
    const kicker = week.pages > 1 ? `${range(week.start, week.end)} · ${week.page} of ${week.pages}` : range(week.start, week.end);
    return frame(size, ctx, kicker, 'Games this week', rows);
  }
}

/** One poster per game: giant "Match day", both crests on a split bar, and date | throw-in | venue. */
export class MatchDayTemplate implements GraphicTemplate<GraphicGame> {
  readonly name = 'match-day';

  layout(g: GraphicGame, size: GraphicSize, ctx: TemplateContext): Node {
    const story = size === 'story';
    const px = story ? 280 : 230;
    const barH = story ? 230 : 190;
    const panel = (side: 'left' | 'right', crest: Node) => el('div', {
      display: 'flex', flex: 1, alignItems: 'center', justifyContent: 'center', height: barH, transform: SKEW, boxShadow: DROP,
      backgroundImage: side === 'left' ? `linear-gradient(90deg, ${COLOURS.navyLight} 0%, ${COLOURS.sky} 100%)` : `linear-gradient(90deg, ${COLOURS.sky} 0%, #e8f0f7 100%)`,
    }, [crest]);
    const name = (text: string, align: 'left' | 'right') =>
      el('div', { ...heavy(text.length > 24 ? 36 : 46, { lineHeight: 1 }), flex: 1, textAlign: align, padding: '0 10px', textShadow: '0 4px 0 rgba(0,0,0,0.35)' }, text);
    const info = (label: string, value: string, highlight = false) => el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, padding: '0 10px' }, [
      el('div', { fontSize: 20, fontWeight: 700, letterSpacing: 4, textTransform: 'uppercase', color: COLOURS.mist }, label),
      el('div', { ...heavy(highlight ? (story ? 104 : 92) : (story ? 52 : 46)), marginTop: 6, textAlign: 'center', color: highlight ? COLOURS.yellow : COLOURS.white, textShadow: highlight ? SHADOW : 'none' }, value),
    ]);
    const divider = () => el('div', { width: 6, alignSelf: 'stretch', backgroundColor: COLOURS.yellow, transform: SKEW });
    return backdrop(size, ctx, [
      header(ctx),
      el('div', { display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-evenly' }, [
      el('div', { display: 'flex', alignItems: 'center' }, [
        hero('Match', 'Day', story ? 270 : 230),
        el('div', { display: 'flex', flexDirection: 'column', flex: 1, marginLeft: 36 }, [
          tag(g.team, g.team.length > 12 ? 44 : 54),
          el('div', { fontSize: 22, fontWeight: 700, color: COLOURS.mist, marginTop: 18, textTransform: 'uppercase', letterSpacing: 3, lineHeight: 1.3 }, g.competition),
        ]),
      ]),
      el('div', { display: 'flex', flexDirection: 'column' }, [
      el('div', { position: 'relative', display: 'flex', alignItems: 'center', margin: '0 -40px' }, [
        panel('left', badge(ctx, null, px)),
        el('div', { width: 30 }),
        panel('right', badge(ctx, g.opponent, px)),
        el('div', {
          position: 'absolute', left: 498 - 65, top: barH / 2 - 65, width: 130, height: 130, borderRadius: 65, display: 'flex', alignItems: 'center', justifyContent: 'center',
          backgroundColor: COLOURS.yellow, border: `8px solid ${COLOURS.navyDeep}`, boxShadow: '0 0 40px rgba(255,207,81,0.8)',
        }, [el('div', { ...heavy(64), color: COLOURS.navy }, 'VS')]),
      ]),
      el('div', { display: 'flex', alignItems: 'flex-start', marginTop: px / 2 - barH / 2 + 26 }, [name('St Pats', 'left'), el('div', { width: 130 }), name(g.opponent, 'right')]),
      ]),
      el('div', { display: 'flex', alignItems: 'center' }, [
        info('Date', shortDate(g.date)),
        divider(),
        info('Throw-in', g.time ? Format.time(g.time) : 'TBC', true),
        divider(),
        info(g.home ? 'Home' : 'Away', g.venue || 'Venue TBC'),
      ]),
      ]),
    ]);
  }
}

/** Full time: scoreboard-style score, or a walkover. */
export class ResultTemplate implements GraphicTemplate<GraphicResult> {
  readonly name = 'result';

  layout(r: GraphicResult, size: GraphicSize, ctx: TemplateContext): Node {
    const outcome = { win: ['Win', COLOURS.win], loss: ['Loss', COLOURS.loss], draw: ['Draw', COLOURS.draw] }[r.outcome];
    const side = (name: string, score: string | null, ours: boolean) =>
      el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', width: 440 }, [
        el('div', {
          display: 'flex', alignItems: 'center', justifyContent: 'center', width: 420, height: 230, transform: SKEW, boxShadow: DROP,
          backgroundImage: ours ? 'linear-gradient(160deg, #ffd96e 0%, #ffb81c 100%)' : `linear-gradient(160deg, ${COLOURS.navyLight} 0%, ${COLOURS.navyDeep} 100%)`,
          border: ours ? 'none' : `4px solid ${COLOURS.sky}`,
        }, [el('div', { ...heavy(150), color: ours ? COLOURS.navy : COLOURS.white }, score ?? '–')]),
        el('div', { ...heavy(36), marginTop: 22, textAlign: 'center' }, name),
      ]);
    const scores = r.walkover
      ? el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center' }, [
          el('div', { ...heavy(130), textShadow: SHADOW }, 'Walkover'),
          el('div', { fontSize: 32, fontWeight: 700, color: COLOURS.mist, marginTop: 12 }, r.outcome === 'win' ? `${r.opponent} conceded` : 'St Pats conceded'),
        ])
      : el('div', { display: 'flex', justifyContent: 'space-between', width: '100%' }, [side('St Pats', r.ourScore, true), side(r.opponent, r.theirScore, false)]);
    const body = el('div', { display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1, justifyContent: 'center' }, [
      el('div', { fontSize: 26, fontWeight: 700, color: COLOURS.mist, marginBottom: 40, textTransform: 'uppercase', letterSpacing: 3, textAlign: 'center' }, `${r.competition} · ${shortDate(r.date)}`),
      scores,
      tag(outcome[0], 64, outcome[1], COLOURS.white, { alignSelf: 'center', marginTop: 56, boxShadow: DROP }),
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
      el('div', { ...heavy(60), textShadow: SHADOW }, `v ${g.opponent}`),
      el('div', { fontSize: 24, fontWeight: 700, color: COLOURS.mist, marginTop: 12, textTransform: 'uppercase', letterSpacing: 3 }, g.competition),
      c.before && c.kind === 'moved'
        ? el('div', { display: 'flex', flexDirection: 'column', marginTop: 56 }, [
            tag('Was', 32, COLOURS.navyLight, COLOURS.mist),
            el('div', { fontSize: 40, fontWeight: 700, color: COLOURS.mist, textDecoration: 'line-through', marginTop: 14 }, `${when(c.before)}${c.before.venue && c.before.venue !== g.venue ? ` · ${c.before.venue}` : ''}`),
          ])
        : null,
      el('div', { display: 'flex', flexDirection: 'column', marginTop: 52 }, [
        tag(c.kind === 'removed' ? 'Was due' : 'Now', 32),
        el('div', { ...heavy(80), marginTop: 18, textDecoration: c.kind === 'removed' ? 'line-through' : 'none' }, longDate(g.date)),
        el('div', { ...heavy(120), color: COLOURS.yellow, textShadow: SHADOW }, g.time ? Format.time(g.time) : 'Time TBC'),
        el('div', { fontSize: 28, fontWeight: 700, color: COLOURS.white, marginTop: 16, textTransform: 'uppercase', letterSpacing: 3 }, venueLine(g)),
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
      el('div', { ...heavy(52), marginBottom: 32 }, 'Could you help with:'),
      ...data.areas.map((a) =>
        el('div', { display: 'flex', alignItems: 'center', marginBottom: size === 'story' ? 30 : 20 }, [
          el('div', { width: 34, height: 34, backgroundColor: COLOURS.yellow, transform: SKEW, marginRight: 26 }),
          el('div', { fontSize: 36, fontWeight: 700, flex: 1 }, a),
        ]),
      ),
      el('div', { fontSize: 30, color: COLOURS.mist, marginTop: 28 }, 'An hour a week makes a real difference.'),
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
