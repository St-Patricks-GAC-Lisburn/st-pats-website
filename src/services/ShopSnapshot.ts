import type { ShopSection } from './ShopService';

/** A product as it appears in /api/shop.json (Product.toJSON). */
interface SnapshotProduct {
  id: string;
  name: string;
  priceLabel: string;
  url: string;
  imageUrl: string | null;
  description?: string;
  options?: { name: string; values: { label: string; minPricePence: number }[] }[];
}

/** One line per product: everything its list entry and its page show. */
function productLine(sectionId: string, p: SnapshotProduct): string {
  const options = (p.options ?? []).map((o) => `${o.name}: ${o.values.map((v) => `${v.label}=${v.minPricePence}`).join('/')}`).join('; ');
  return `product ${sectionId} ${p.id} ${p.name} ${p.priceLabel} ${p.url} ${p.imageUrl ?? '-'} [${options}] ${p.description ?? ''}`;
}

/** The parts of /api/shop.json that the check compares. */
export interface ShopApiJson {
  source: string;
  sections: {
    id: string;
    name: string;
    products: SnapshotProduct[];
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
        ...s.products.map((p) => productLine(s.category.id, p.toJSON())),
      ]),
    );
  }

  /** From the live site's /api/shop.json. */
  static fromApi(json: ShopApiJson): ShopSnapshot {
    return new ShopSnapshot(
      json.source,
      json.sections.flatMap((s) => [
        `section ${s.id} ${s.name}`,
        ...s.products.map((p) => productLine(s.id, p)),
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
