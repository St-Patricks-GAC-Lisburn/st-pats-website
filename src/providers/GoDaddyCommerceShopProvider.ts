import { slugify, type ProductOption, type ProductRecord, type StoreCategory } from '../domain/Product';
import type { GoDaddyCommerceClient, SkuGroupNode } from './GoDaddyCommerceClient';
import { LinkOutShopProvider, type CategoryConfig, type ShopCategory, type ShopProvider } from './ShopProvider';

export interface GoDaddyShopOptions {
  client: GoDaddyCommerceClient;
  categories: CategoryConfig[];
  /** The store's public shop page, e.g. https://naomh-padraig.com/club-online-shop */
  storeUrl: string;
  /**
   * Product names (GoDaddy slugs) whose store image may appear on the site.
   * Empty by default: store images can be photos of players, which the site never shows.
   */
  imageAllowlist: string[];
  /**
   * A GoDaddy category that marks a product's photo as fine for the website
   * (a product shot, no people), e.g. "Website photo OK". Never shown as a section.
   */
  photoCategory?: string;
}

/**
 * Live products from the club's GoDaddy store via the Commerce API.
 * Only products that are on sale (status ACTIVE) are listed; each links to its
 * page on the GoDaddy store, where checkout, Stripe and order reports stay.
 */
export class GoDaddyCommerceShopProvider implements ShopProvider {
  readonly name = 'godaddy-commerce';
  readonly live = true;
  private readonly linkOut: LinkOutShopProvider;

  constructor(private readonly options: GoDaddyShopOptions) {
    this.linkOut = new LinkOutShopProvider(options.categories, options.storeUrl);
  }

  categories(): Promise<ShopCategory[]> {
    return this.linkOut.categories();
  }

  async products(): Promise<ProductRecord[]> {
    const groups = await this.options.client.skuGroups();
    return groups.filter((g) => g.status === 'ACTIVE').map((g) => this.toRecord(g));
  }

  /** Public product page: <store page>/ols/products/<slug> (checked against the live store). */
  productUrl(slug: string): string {
    return `${this.options.storeUrl.replace(/\/$/, '')}/ols/products/${encodeURIComponent(slug)}`;
  }

  private toRecord(g: SkuGroupNode): ProductRecord {
    const prices = g.skus.edges.flatMap((s) => s.node.prices.edges.map((p) => p.node.value));
    const amounts = prices.map((p) => p.value);
    const photoKey = this.options.photoCategory ? slugify(this.options.photoCategory) : null;
    const isPhoto = (c: StoreCategory) => photoKey !== null && (c.slug === photoKey || slugify(c.label) === photoKey);
    const all = g.lists.edges.map((e) => ({ slug: e.node.name, label: e.node.label || e.node.name }));
    const photoApproved = all.some(isPhoto);
    const categories = all.filter((c) => !isPhoto(c));
    const image = [...g.mediaObjects.edges]
      .map((e) => e.node)
      .filter((m) => m.type === 'IMAGE')
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0];

    return {
      id: g.id,
      slug: g.name,
      name: g.label || g.name,
      description: plainText(g.description ?? ''),
      minPricePence: g.priceRange?.min ?? (amounts.length ? Math.min(...amounts) : 0),
      maxPricePence: g.priceRange?.max ?? (amounts.length ? Math.max(...amounts) : 0),
      currency: prices[0]?.currencyCode ?? 'GBP',
      categoryId: '',
      storeCategories: categories,
      url: this.productUrl(g.name),
      imageUrl: image && (photoApproved || this.options.imageAllowlist.includes(g.name)) ? image.url : null,
      options: GoDaddyCommerceShopProvider.options(g),
    };
  }

  /** Each choice (e.g. Size) with its values in store order and what each costs; values no active SKU offers are left out. */
  static options(g: SkuGroupNode): ProductOption[] {
    const byPosition = <T extends { position: number | null }>(a: T, b: T) => (a.position ?? 0) - (b.position ?? 0);
    const skus = g.skus.edges.map((e) => e.node).filter((s) => s.status === 'ACTIVE');
    return [...g.attributes.edges.map((e) => e.node)].sort(byPosition).map((attr) => ({
      name: attr.label,
      values: [...attr.values.edges.map((e) => e.node)].sort(byPosition).flatMap((value) => {
        const prices = skus
          .filter((s) => s.attributeValues.edges.some((a) => a.node.attribute.label === attr.label && a.node.label === value.label))
          .flatMap((s) => s.prices.edges.map((p) => p.node.value.value));
        return prices.length ? [{ label: value.label, minPricePence: Math.min(...prices), maxPricePence: Math.max(...prices) }] : [];
      }),
    })).filter((o) => o.values.length > 0);
  }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x26': '&' };

/** Store descriptions can carry HTML entities or tags; the site shows plain text. */
function plainText(html: string): string {
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&([a-z0-9#]+);/gi, (m, e: string) => ENTITIES[e.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}
