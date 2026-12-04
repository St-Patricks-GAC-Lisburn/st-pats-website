import type { ProductRecord } from '../domain/Product';
import type { ShopCategory, ShopProvider } from './ShopProvider';

/**
 * Uses the primary provider (the Commerce API) and falls back to the link-out
 * provider if it fails, so a GoDaddy outage or an expired token never breaks
 * the build. Results are fetched once per build and shared by every page; the dev
 * server passes maxAgeMs so a long-running local preview picks up store changes.
 */
export class FallbackShopProvider implements ShopProvider {
  private productsPromise?: Promise<ProductRecord[]>;
  private categoriesPromise?: Promise<ShopCategory[]>;
  private fetchedAt = 0;
  private activeName: string;

  constructor(
    private readonly primary: ShopProvider,
    private readonly fallback: ShopProvider,
    private readonly warn: (message: string) => void = console.warn,
    private readonly maxAgeMs = Infinity,
    private readonly now: () => number = Date.now,
  ) {
    this.activeName = primary.name;
  }

  get name(): string {
    return this.activeName;
  }

  /** Live only while the primary provider is working. */
  get live(): boolean {
    return this.activeName === this.primary.name && this.primary.live;
  }

  categories(): Promise<ShopCategory[]> {
    this.expireIfStale();
    this.categoriesPromise ??= this.attempt((p) => p.categories());
    return this.categoriesPromise;
  }

  products(): Promise<ProductRecord[]> {
    this.expireIfStale();
    this.productsPromise ??= this.attempt((p) => p.products());
    return this.productsPromise;
  }

  private expireIfStale(): void {
    if (this.now() - this.fetchedAt < this.maxAgeMs) return;
    this.productsPromise = undefined;
    this.categoriesPromise = undefined;
    this.activeName = this.primary.name;
    this.fetchedAt = this.now();
  }

  private async attempt<T>(call: (p: ShopProvider) => Promise<T>): Promise<T> {
    try {
      return await call(this.primary);
    } catch (err) {
      this.warn(`[shop] ${this.primary.name} failed, using ${this.fallback.name}: ${(err as Error).message}`);
      this.activeName = this.fallback.name;
      return call(this.fallback);
    }
  }
}
