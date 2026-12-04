import type { ProductRecord } from '../domain/Product';

export interface ShopCategory extends CategoryConfig {
  /** Where "Shop now" goes for this category. */
  url: string;
}

/**
 * Where shop data comes from. Products and checkout stay in GoDaddy
 * (orders, Stripe and the accountant's exports unchanged); the site only shows them.
 */
export interface ShopProvider {
  readonly name: string;
  /** True when products() reflects what is really on sale (the Commerce API), false for plain link-outs. */
  readonly live: boolean;
  categories(): Promise<ShopCategory[]>;
  products(): Promise<ProductRecord[]>;
}

export interface CategoryConfig {
  id: string;
  name: string;
  description: string;
  /** Shown greyed out when nothing in this category is on sale, e.g. "Coming 2027: …". Without it, an empty category is hidden. */
  comingSoon?: string;
  /** Always shown, even with nothing on sale in the store (e.g. the lotto, which isn't sold there). */
  alwaysShow?: boolean;
}

/** Shows our own category tiles and sends shoppers to the existing GoDaddy store to buy. */
export class LinkOutShopProvider implements ShopProvider {
  readonly name = 'link-out';
  readonly live = false;

  constructor(
    private readonly categoryConfig: CategoryConfig[],
    private readonly storeUrl: string,
  ) {}

  async categories(): Promise<ShopCategory[]> {
    return this.categoryConfig.map((c) => ({ ...c, url: this.storeUrl }));
  }

  async products(): Promise<ProductRecord[]> {
    return []; // no product list without Commerce API credentials
  }
}
