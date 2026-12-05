import { Product } from '../domain/Product';
import type { ShopCategory, ShopProvider } from '../providers/ShopProvider';
import { OTHER_CATEGORY, STORE_PREFIX, type ShopCategoriser } from './ShopCategoriser';

/**
 * - "on-sale": products from the store are listed
 * - "coming": nothing on sale yet; shown greyed out with the category's comingSoon note
 * - "info": always shown (e.g. the lotto), or every category when the store can't be read
 */
export type ShopSectionState = 'on-sale' | 'coming' | 'info';

export interface ShopSection {
  category: ShopCategory;
  products: Product[];
  state: ShopSectionState;
}

export class ShopService {
  constructor(
    private readonly provider: ShopProvider,
    private readonly categoriser: ShopCategoriser,
    public readonly storeUrl: string,
    public readonly kitUrl: string,
  ) {}

  async categories(): Promise<ShopCategory[]> {
    return this.provider.categories();
  }

  /** Products on sale in the store, each placed in a site category, sorted by name. */
  async products(): Promise<Product[]> {
    const records = await this.provider.products();
    return records
      .map((r) => {
        const placement = this.categoriser.place(r.name, r.storeCategories);
        return new Product({ ...r, categoryId: placement.categoryId, categoryLabel: placement.label });
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /** A product on sale, by its GoDaddy name (the /shop/<slug>/ page). */
  async productBySlug(slug: string): Promise<Product | undefined> {
    return (await this.products()).find((p) => p.slug === slug);
  }

  /**
   * The categories to show on /shop, in shop.json order.
   * With live store data, a category appears only if something in it is on sale,
   * it has a "coming soon" note, or it is marked alwaysShow. Products that fit no
   * category go in a final "More from the club shop" section. Without live data
   * (no token, or GoDaddy unreachable) every category is shown as a link to the store.
   */
  async sections(): Promise<ShopSection[]> {
    const [categories, products] = await Promise.all([this.categories(), this.products()]);

    if (!this.provider.live) {
      return categories.map((category) => ({ category, products: [], state: 'info' }));
    }

    const sections: ShopSection[] = [];
    for (const category of categories) {
      const inCategory = products.filter((p) => p.categoryId === category.id);
      if (inCategory.length) sections.push({ category, products: inCategory, state: 'on-sale' });
      else if (category.comingSoon) sections.push({ category, products: [], state: 'coming' });
      else if (category.alwaysShow) sections.push({ category, products: [], state: 'info' });
    }

    // GoDaddy categories with no matching site category get a section of their own, A–Z.
    const storeSections = new Map<string, ShopSection>();
    for (const p of products.filter((p) => p.categoryId.startsWith(STORE_PREFIX))) {
      const section = storeSections.get(p.categoryId) ?? {
        category: { id: p.categoryId, name: p.record.categoryLabel ?? p.categoryId.slice(STORE_PREFIX.length), description: '', url: this.storeUrl },
        products: [],
        state: 'on-sale' as const,
      };
      section.products.push(p);
      storeSections.set(p.categoryId, section);
    }
    sections.push(...[...storeSections.values()].sort((a, b) => a.category.name.localeCompare(b.category.name)));

    const other = products.filter(
      (p) => p.categoryId === OTHER_CATEGORY || (!p.categoryId.startsWith(STORE_PREFIX) && !categories.some((c) => c.id === p.categoryId)),
    );
    if (other.length) {
      sections.push({
        category: { id: OTHER_CATEGORY, name: 'More from the club shop', description: 'Everything else on sale in the club shop.', url: this.storeUrl },
        products: other,
        state: 'on-sale',
      });
    }

    // On-sale categories first, then "coming soon", then always-shown ones like the lotto.
    const order: Record<ShopSectionState, number> = { 'on-sale': 0, coming: 1, info: 2 };
    return sections.sort((a, b) => order[a.state] - order[b.state]);
  }

  /** Names of the categories with something on sale right now, e.g. ["Club gear"]; empty without live data. */
  async onSaleNow(): Promise<string[]> {
    const sections = await this.sections();
    return sections.filter((s) => s.state === 'on-sale').map((s) => s.category.name);
  }

  /** True when the page shows real store data (check after sections() has run). */
  get live(): boolean {
    return this.provider.live;
  }

  get providerName(): string {
    return this.provider.name;
  }
}
