import type { ShopSection } from './ShopService';

/** The parts of /api/shop.json that the check compares. */
export interface ShopApiJson {
  source: string;
  sections: {
    id: string;
    name: string;
    products: { id: string; name: string; priceLabel: string; url: string; imageUrl: string | null }[];
  }[];
}

/**
 * What /shop shows, reduced to comparable lines: which sections appear, and each
 * product's name, price, link and photo. Two snapshots are equal when the page
 * would look the same, so the hourly check only rebuilds the site when it wouldn't.
 */
export class ShopSnapshot {
  private constructor(
    public readonly source: string,
    public readonly lines: string[],
  ) {}

  static fromSections(source: string, sections: ShopSection[]): ShopSnapshot {
    return new ShopSnapshot(
      source,
      sections.flatMap((s) => [
        `section ${s.category.id} ${s.category.name}`,
        ...s.products.map((p) => `product ${s.category.id} ${p.id} ${p.name} ${p.priceLabel} ${p.url} ${p.imageUrl ?? '-'}`),
      ]),
    );
  }

  /** From the live site's /api/shop.json. */
  static fromApi(json: ShopApiJson): ShopSnapshot {
    return new ShopSnapshot(
      json.source,
      json.sections.flatMap((s) => [
        `section ${s.id} ${s.name}`,
        ...s.products.map((p) => `product ${s.id} ${p.id} ${p.name} ${p.priceLabel} ${p.url} ${p.imageUrl ?? '-'}`),
      ]),
    );
  }

  /** Lines in one snapshot but not the other, for the job log ("+" new on GoDaddy, "-" only on the site). */
  diff(live: ShopSnapshot): string[] {
    const theirs = new Set(live.lines);
    const ours = new Set(this.lines);
    return [
      ...this.lines.filter((l) => !theirs.has(l)).map((l) => `+ ${l}`),
      ...live.lines.filter((l) => !ours.has(l)).map((l) => `- ${l}`),
    ];
  }
}
