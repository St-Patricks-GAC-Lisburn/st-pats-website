import type { ProductRecord } from '../domain/Product';
import { LinkOutShopProvider, type CategoryConfig, type ShopCategory, type ShopProvider } from './ShopProvider';

/**
 * Products from a fixed list instead of GoDaddy. Used for end-to-end tests
 * (tests/e2e/data/shop.json), so the shop always shows the same products.
 * It behaves like live store data: categories only show when something is on sale.
 */
export class StaticShopProvider implements ShopProvider {
  readonly name = 'static';
  readonly live = true;
  private readonly linkOut: LinkOutShopProvider;

  constructor(
    categories: CategoryConfig[],
    storeUrl: string,
    private readonly records: ProductRecord[],
  ) {
    this.linkOut = new LinkOutShopProvider(categories, storeUrl);
  }

  categories(): Promise<ShopCategory[]> {
    return this.linkOut.categories();
  }

  async products(): Promise<ProductRecord[]> {
    return this.records.map((r) => ({ ...r, storeCategories: [...r.storeCategories] }));
  }
}
