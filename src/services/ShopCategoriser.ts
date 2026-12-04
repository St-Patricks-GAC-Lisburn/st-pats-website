import { slugify, type StoreCategory } from '../domain/Product';

/** One rule in src/data/shop.json: which products belong to a site category. */
export interface CategoryRule {
  categoryId: string;
  /** Extra GoDaddy category names (slugs or labels) that belong to this site category. */
  lists?: string[];
  /** Fallback for products with no GoDaddy category: matched, case-insensitively, against words in the product name. */
  keywords?: string[];
}

export interface SiteCategoryRef {
  id: string;
  name: string;
}

export interface Placement {
  /** A site category id, "store:<slug>" for a GoDaddy category with its own section, or "other". */
  categoryId: string;
  /** Section heading for a "store:" placement (the GoDaddy category's label). */
  label?: string;
}

export const OTHER_CATEGORY = 'other';
export const STORE_PREFIX = 'store:';

/**
 * Decides which section of /shop a product appears in. GoDaddy categories come first,
 * so volunteers control it from the store:
 *
 * 1. A GoDaddy category that matches a site category (same id or name, e.g. "Golf Day" or
 *    "Club Gear", or listed in that rule's `lists`) puts the product there.
 * 2. Any other GoDaddy category (e.g. "G4MO") gets its own section, named as in GoDaddy.
 * 3. No GoDaddy category: keywords in the product name, then "other".
 */
export class ShopCategoriser {
  private readonly bySlug = new Map<string, string>();

  constructor(
    private readonly rules: CategoryRule[],
    siteCategories: SiteCategoryRef[] = [],
  ) {
    for (const c of siteCategories) {
      this.bySlug.set(slugify(c.id), c.id);
      this.bySlug.set(slugify(c.name), c.id);
    }
    for (const r of rules) for (const l of r.lists ?? []) this.bySlug.set(slugify(l), r.categoryId);
  }

  place(productName: string, storeCategories: StoreCategory[] = []): Placement {
    for (const c of storeCategories) {
      const siteId = this.bySlug.get(slugify(c.slug)) ?? this.bySlug.get(slugify(c.label));
      if (siteId) return { categoryId: siteId };
    }
    const own = storeCategories[0];
    if (own) return { categoryId: `${STORE_PREFIX}${slugify(own.slug)}`, label: own.label };

    const name = productName.toLowerCase();
    const byKeyword = this.rules.find((r) => r.keywords?.some((k) => ShopCategoriser.containsWord(name, k.toLowerCase())));
    return { categoryId: byKeyword?.categoryId ?? OTHER_CATEGORY };
  }

  /** "camp" matches "Summer Camp" but not "Campbell's"; phrases like "club day" work too. */
  private static containsWord(text: string, keyword: string): boolean {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z0-9])${escaped}s?($|[^a-z0-9])`).test(text);
  }
}
