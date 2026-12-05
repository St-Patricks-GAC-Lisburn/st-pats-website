import { readFileSync } from 'node:fs';
import path from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

/** What goes on a share image (the picture shown when a page is shared on Facebook, WhatsApp, X…). */
export interface ShareImage {
  /** The headline, e.g. a story title. */
  title: string;
  /** Small line above the title, e.g. "Match report". */
  kicker?: string;
}

export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;

const NAVY = '#063450';
const YELLOW = '#ffcf51';
const MIST = '#c9d8e6';

type Node = { type: string; props: Record<string, unknown> & { children?: unknown } };
const el = (type: string, style: Record<string, unknown>, children?: unknown, extra: Record<string, unknown> = {}): Node => ({
  type,
  props: { style, children, ...extra },
});

/**
 * Draws club-branded share images (navy, yellow sash, crest, Barlow Condensed headline)
 * as PNGs at build time. Never uses photos of people. Reusable for social graphics.
 */
export class ShareImageRenderer {
  private readonly fonts: { name: string; data: Buffer; weight: 500 | 700; style: 'normal' }[];
  private readonly crest: string;

  constructor(root: string = process.cwd()) {
    const font = (pkg: string, file: string) => readFileSync(path.join(root, 'node_modules', '@fontsource', pkg, 'files', file));
    this.fonts = [
      { name: 'Barlow Condensed', data: font('barlow-condensed', 'barlow-condensed-latin-700-normal.woff'), weight: 700, style: 'normal' },
      { name: 'Inter', data: font('inter', 'inter-latin-500-normal.woff'), weight: 500, style: 'normal' },
    ];
    this.crest = `data:image/png;base64,${readFileSync(path.join(root, 'public', 'images', 'crest-275.png')).toString('base64')}`;
  }

  /** Long headlines get a smaller size so they fit in three lines. */
  static titleSize(title: string): number {
    if (title.length > 90) return 56;
    if (title.length > 60) return 66;
    return 78;
  }

  async svg(image: ShareImage): Promise<string> {
    const tree = el('div', { width: '100%', height: '100%', display: 'flex', backgroundColor: NAVY, position: 'relative', fontFamily: 'Inter' }, [
      el('div', { display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, padding: '64px 40px 80px 72px' }, [
        image.kicker ? el('div', { color: YELLOW, fontSize: 30, marginBottom: 18 }, image.kicker) : null,
        el('div', { color: '#ffffff', fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: ShareImageRenderer.titleSize(image.title), lineHeight: 1.05 }, image.title),
        el('div', { color: MIST, fontSize: 26, marginTop: 28 }, 'St Pats Lisburn GAC · Naomh Pádraig'),
      ].filter(Boolean)),
      el('div', { display: 'flex', alignItems: 'center', paddingRight: 72 }, el('img', { width: 230, height: 220 }, undefined, { src: this.crest, width: 230, height: 220 })),
      el('div', { position: 'absolute', left: 0, bottom: 0, width: '100%', height: 22, backgroundColor: YELLOW }),
    ]);
    return satori(tree as never, { width: SHARE_WIDTH, height: SHARE_HEIGHT, fonts: this.fonts });
  }

  async png(image: ShareImage): Promise<Buffer> {
    const svg = await this.svg(image);
    return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: SHARE_WIDTH } }).render().asPng());
  }
}
