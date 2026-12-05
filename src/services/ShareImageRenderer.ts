import { BrandKit, COLOURS, el } from './graphics/BrandKit';

/** What goes on a share image (the picture shown when a page is shared on Facebook, WhatsApp, X…). */
export interface ShareImage {
  /** The headline, e.g. a story title. */
  title: string;
  /** Small line above the title, e.g. "Match report". */
  kicker?: string;
}

export const SHARE_WIDTH = 1200;
export const SHARE_HEIGHT = 630;

/**
 * Draws club-branded share images (navy, yellow sash, crest, Barlow Condensed headline)
 * as PNGs at build time. Never uses photos of people.
 */
export class ShareImageRenderer {
  private readonly kit: BrandKit;

  constructor(root: string = process.cwd()) {
    this.kit = new BrandKit(root);
  }

  /** Long headlines get a smaller size so they fit in three lines. */
  static titleSize(title: string): number {
    if (title.length > 90) return 56;
    if (title.length > 60) return 66;
    return 78;
  }

  async png(image: ShareImage): Promise<Buffer> {
    const tree = el('div', { width: '100%', height: '100%', display: 'flex', backgroundColor: COLOURS.navy, position: 'relative', fontFamily: 'Inter' }, [
      el('div', { display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, padding: '64px 40px 80px 72px' }, [
        image.kicker ? el('div', { color: COLOURS.yellow, fontSize: 30, marginBottom: 18 }, image.kicker) : null,
        el('div', { color: COLOURS.white, fontFamily: 'Barlow Condensed', fontWeight: 700, fontSize: ShareImageRenderer.titleSize(image.title), lineHeight: 1.05 }, image.title),
        el('div', { color: COLOURS.mist, fontSize: 26, marginTop: 28 }, 'St Pats Lisburn GAC · Naomh Pádraig'),
      ]),
      el('div', { display: 'flex', alignItems: 'center', paddingRight: 72 }, el('img', { width: 230, height: 220 }, undefined, { src: this.kit.crest, width: 230, height: 220 })),
      el('div', { position: 'absolute', left: 0, bottom: 0, width: '100%', height: 22, backgroundColor: COLOURS.yellow }),
    ]);
    return this.kit.png(tree, SHARE_WIDTH, SHARE_HEIGHT);
  }
}
