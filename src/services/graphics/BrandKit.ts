import { readFileSync } from 'node:fs';
import path from 'node:path';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

/** Club colours for images (match the site tokens in src/styles/global.css). */
export const COLOURS = {
  navy: '#063450',
  navyDeep: '#04263b',
  navyLight: '#0d4a70',
  yellow: '#ffcf51',
  sky: '#3d8fd1',
  mist: '#c9d8e6',
  white: '#ffffff',
  win: '#1f7a4d',
  loss: '#b3372b',
  draw: '#6b7785',
} as const;

/** A satori element: plain objects instead of JSX, so no build step is needed. */
export type Node = { type: string; props: Record<string, unknown> & { children?: unknown } };

export function el(type: string, style: Record<string, unknown>, children?: unknown, extra: Record<string, unknown> = {}): Node {
  return { type, props: { style, children: Array.isArray(children) ? children.filter((c) => c !== null && c !== undefined && c !== false) : children, ...extra } };
}

/**
 * Fonts and crest for club images, loaded once. Everything is drawn at build time or
 * on a PC (never in the browser), with Barlow Condensed and Inter from Fontsource.
 */
export class BrandKit {
  readonly fonts: { name: string; data: Buffer; weight: 500 | 700 | 900; style: 'normal' | 'italic' }[];
  readonly crest: string;

  constructor(readonly root: string = process.cwd()) {
    const font = (pkg: string, file: string) => readFileSync(path.join(root, 'node_modules', '@fontsource', pkg, 'files', file));
    this.fonts = [
      { name: 'Barlow Condensed', data: font('barlow-condensed', 'barlow-condensed-latin-700-normal.woff'), weight: 700, style: 'normal' },
      { name: 'Barlow Condensed', data: font('barlow-condensed', 'barlow-condensed-latin-900-italic.woff'), weight: 900, style: 'italic' },
      { name: 'Inter', data: font('inter', 'inter-latin-500-normal.woff'), weight: 500, style: 'normal' },
      { name: 'Inter', data: font('inter', 'inter-latin-700-normal.woff'), weight: 700, style: 'normal' },
    ];
    this.crest = this.imageData('/images/crest-275.png');
  }

  /** A file under public/ as a data URI, for use in an image. */
  imageData(publicPath: string): string {
    return this.dataUri(path.join(this.root, 'public', publicPath));
  }

  /** A source image under assets/ (not published with the site), e.g. a full-size opponent crest. */
  assetData(assetPath: string): string {
    return this.dataUri(path.join(this.root, 'assets', assetPath));
  }

  private dataUri(file: string): string {
    const ext = path.extname(file).slice(1).toLowerCase();
    const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : ext === 'svg' ? 'image/svg+xml' : 'image/png';
    return `data:${mime};base64,${readFileSync(file).toString('base64')}`;
  }

  /** Draws a tree at the given size and returns a PNG. */
  async png(tree: Node, width: number, height: number): Promise<Buffer> {
    const svg = await satori(tree as never, { width, height, fonts: this.fonts });
    return Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng());
  }
}
