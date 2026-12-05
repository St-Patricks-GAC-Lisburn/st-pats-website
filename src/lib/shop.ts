/**
 * Builds the shop service. Shared by the site (src/lib/services.ts) and the hourly
 * store check (scripts/check-shop.ts), so both see exactly the same products and sections.
 * No Astro imports here, so plain Node scripts can use it.
 */
import club from '../data/club.json';
import shop from '../data/shop.json';
import { LinkOutShopProvider, type ShopProvider } from '../providers/ShopProvider';
import { GoDaddyCommerceClient } from '../providers/GoDaddyCommerceClient';
import { GoDaddyCommerceShopProvider } from '../providers/GoDaddyCommerceShopProvider';
import { FallbackShopProvider } from '../providers/FallbackShopProvider';
import { StaticShopProvider } from '../providers/StaticShopProvider';
import type { ProductRecord } from '../domain/Product';
import { ShopCategoriser, type CategoryRule } from '../services/ShopCategoriser';
import { ShopService } from '../services/ShopService';

export interface ShopEnv {
  /** GoDaddy Personal Access Token (read-only). Without it the shop shows plain store links. */
  token?: string;
  storeId?: string;
  /** Re-read the store after this long (the dev server); builds read it once. */
  maxAgeMs?: number;
  /** Fixed products instead of GoDaddy (end-to-end tests). */
  fixture?: ProductRecord[];
}

/**
 * Live products come from GoDaddy's Commerce API when a token is given. Without it,
 * or if the API fails, the shop shows category links to the GoDaddy store instead,
 * so the build never breaks.
 */
export function createShopService(env: ShopEnv): ShopService {
  const linkOut = new LinkOutShopProvider(shop.categories, club.shop.storeUrl);
  let provider: ShopProvider = linkOut;
  if (env.fixture) {
    provider = new StaticShopProvider(shop.categories, club.shop.storeUrl, env.fixture);
  } else if (env.token) {
    const live = new GoDaddyCommerceShopProvider({
      client: new GoDaddyCommerceClient({ token: env.token, storeId: env.storeId ?? club.shop.storeId }),
      categories: shop.categories,
      storeUrl: club.shop.storeUrl,
      imageAllowlist: shop.imageAllowlist,
      photoCategory: shop.photoCategory,
    });
    provider = new FallbackShopProvider(live, linkOut, console.warn, env.maxAgeMs);
  }
  return new ShopService(provider, new ShopCategoriser(shop.rules as CategoryRule[], shop.categories), club.shop.storeUrl, club.shop.kitUrl);
}
