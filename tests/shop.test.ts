import { describe, expect, it, vi } from 'vitest';
import { Product, type ProductRecord } from '../src/domain/Product';
import { GoDaddyCommerceClient, type SkuGroupNode } from '../src/providers/GoDaddyCommerceClient';
import { GoDaddyCommerceShopProvider } from '../src/providers/GoDaddyCommerceShopProvider';
import { FallbackShopProvider } from '../src/providers/FallbackShopProvider';
import { LinkOutShopProvider, type ShopProvider } from '../src/providers/ShopProvider';
import { ShopCategoriser } from '../src/services/ShopCategoriser';
import { ShopService } from '../src/services/ShopService';
import { ShopSnapshot } from '../src/services/ShopSnapshot';
import shop from '../src/data/shop.json';

const storeUrl = 'https://naomh-padraig.com/club-online-shop';
const categories = [
  { id: 'camps', name: 'Camps', description: 'Summer camps.' },
  { id: 'gear', name: 'Club gear', description: 'Gear.' },
];

/** Same shape as the live catalog API response (Nov 2026), with made-up products. */
function group(over: Partial<SkuGroupNode> & { prices?: number[]; categories?: string[] }): SkuGroupNode {
  const { prices = [1500], categories: cats = [], ...rest } = over;
  return {
    id: 'g1', name: 'summer-camp---1-child', label: 'Summer Camp - 1 Child', status: 'ACTIVE',
    description: 'Fun &amp; football <b>for all</b>', priceRange: { min: Math.min(...prices), max: Math.max(...prices) },
    lists: { edges: cats.map((label) => ({ node: { name: label.toLowerCase().replace(/[^a-z0-9]+/g, '-'), label } })) },
    mediaObjects: { edges: [{ node: { url: 'https://img1.wsimg.com/camp.jpg', type: 'IMAGE', position: 0 } }] },
    attributes: { edges: [] },
    skus: { edges: prices.map((p) => ({ node: { status: 'ACTIVE', attributeValues: { edges: [] }, prices: { edges: [{ node: { value: { value: p, currencyCode: 'GBP' } } }] } } })) },
    ...rest,
  };
}

function apiResponse(nodes: SkuGroupNode[], hasNextPage = false, endCursor: string | null = null) {
  return new Response(JSON.stringify({ data: { skuGroups: { edges: nodes.map((node) => ({ node })), pageInfo: { hasNextPage, endCursor } } } }), { status: 200 });
}

function record(over: Partial<ProductRecord>): ProductRecord {
  return {
    id: 'p', slug: 'thing', name: 'Thing', description: '', minPricePence: 1000, maxPricePence: 1000, currency: 'GBP',
    categoryId: '', storeCategories: [], url: `${storeUrl}/ols/products/thing`, imageUrl: null, options: [], ...over,
  };
}

describe('Product', () => {
  it('shows prices in pounds from pence, with "From" for a range', () => {
    expect(new Product(record({ minPricePence: 3420, maxPricePence: 3420 })).priceLabel).toBe('£34.20');
    expect(new Product(record({ minPricePence: 1000, maxPricePence: 2500 })).priceLabel).toBe('From £10.00');
  });

  it('shortens long descriptions at a word', () => {
    const p = new Product(record({ description: 'Naomh Pádraig summer camp for ages five to eleven with coaching, games and plenty of fun every day' }));
    expect(p.summary(40)).toBe('Naomh Pádraig summer camp for ages five…');
  });
});

describe('ShopCategoriser', () => {
  const c = new ShopCategoriser(shop.rules, shop.categories);
  const cat = (label: string) => ({ slug: label.toLowerCase().replace(/[^a-z0-9]+/g, '-'), label });

  it('uses the GoDaddy category when it matches a site category by name', () => {
    expect(c.place('Christmas Social', [cat('Events')])).toEqual({ categoryId: 'events' });
    expect(c.place('Fourball', [cat('Golf Day')])).toEqual({ categoryId: 'golf-day' });
    expect(c.place('Hoodie', [cat('Club Gear')])).toEqual({ categoryId: 'gear' });
    expect(c.place('Weekly draw', [cat('Draws')])).toEqual({ categoryId: 'draws' });
  });

  it('gives any other GoDaddy category its own section, named as in GoDaddy', () => {
    expect(c.place('G4MO Jersey', [cat('G4MO')])).toEqual({ categoryId: 'store:g4mo', label: 'G4MO' });
  });

  it('falls back to whole-word keywords for products with no GoDaddy category, else "other"', () => {
    expect(c.place('Summer Camp #2 - *2 Children Only*').categoryId).toBe('camps');
    expect(c.place('Golf Day - 4 Ball Entry').categoryId).toBe('golf-day');
    expect(c.place('G4MO Jersey').categoryId).toBe('gear');
    expect(c.place('Last Man Standing Fundrasier').categoryId).toBe('draws');
    expect(c.place('U10 & U12 Girls End of Season Party').categoryId).toBe('events');
    expect(c.place('Campbell Cup Programme').categoryId).toBe('other');
  });

  it('only uses categories that exist in shop.json', () => {
    const ids = new Set(shop.categories.map((x) => x.id));
    expect(shop.rules.every((r) => ids.has(r.categoryId))).toBe(true);
  });
});

describe('GoDaddyCommerceClient', () => {
  it('sends the token and store id, and follows page cursors', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(apiResponse([group({ id: 'a' })], true, 'cursor-1'))
      .mockResolvedValueOnce(apiResponse([group({ id: 'b' })]));
    const client = new GoDaddyCommerceClient({ token: 'secret', storeId: 'store-1', fetch });

    const groups = await client.skuGroups();

    expect(groups.map((g) => g.id)).toEqual(['a', 'b']);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://api.godaddy.com/v2/commerce/stores/store-1/catalog-subgraph');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer secret', 'x-store-id': 'store-1' });
    expect(JSON.parse(fetch.mock.calls[1][1].body).variables.after).toBe('cursor-1');
  });

  it('waits once when rate-limited, as the API asks', async () => {
    const sleep = vi.fn().mockResolvedValue(undefined);
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'RateLimit-Reset': '3' } }))
      .mockResolvedValueOnce(apiResponse([group({})]));
    await new GoDaddyCommerceClient({ token: 't', storeId: 's', fetch, sleep }).skuGroups();
    expect(sleep).toHaveBeenCalledWith(3000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('turns GraphQL errors into a clear error without the token', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ errors: [{ message: 'Unauthorized' }] }), { status: 200 }));
    await expect(new GoDaddyCommerceClient({ token: 'secret', storeId: 's', fetch }).skuGroups()).rejects.toThrow(/^GoDaddy catalog: Unauthorized$/);
  });
});

describe('GoDaddyCommerceShopProvider', () => {
  const live = (nodes: SkuGroupNode[], imageAllowlist: string[] = []) =>
    new GoDaddyCommerceShopProvider({
      client: new GoDaddyCommerceClient({ token: 't', storeId: 's', fetch: vi.fn().mockResolvedValue(apiResponse(nodes)) }),
      categories, storeUrl, imageAllowlist, photoCategory: 'Website photo OK',
    });

  it('shows a photo when the product is in the "Website photo OK" category, and hides that category', async () => {
    const [p] = await live([group({ categories: ['G4MO', 'Website photo OK'] })]).products();
    expect(p.imageUrl).toBe('https://img1.wsimg.com/camp.jpg');
    expect(p.storeCategories).toEqual([{ slug: 'g4mo', label: 'G4MO' }]);
  });

  it('lists only products on sale, linking each to its GoDaddy store page', async () => {
    const products = await live([group({}), group({ id: 'g2', name: 'old-camp', status: 'DRAFT' })]).products();
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({
      name: 'Summer Camp - 1 Child',
      description: 'Fun & football for all',
      minPricePence: 1500,
      currency: 'GBP',
      url: 'https://naomh-padraig.com/club-online-shop/ols/products/summer-camp---1-child',
    });
  });

  it('never shows store images unless the product is on the allowlist (no player photos)', async () => {
    const nodes = [group({}), group({ id: 'j', name: 'club-jersey', label: 'Club Jersey' })];
    const products = await live(nodes, ['club-jersey']).products();
    expect(products.find((p) => p.id === 'g1')!.imageUrl).toBeNull();
    expect(products.find((p) => p.id === 'j')!.imageUrl).toBe('https://img1.wsimg.com/camp.jpg');
  });
});

describe('FallbackShopProvider', () => {
  it('uses the link-out shop when the API fails, so the build never breaks', async () => {
    const broken: ShopProvider = {
      name: 'godaddy-commerce',
      live: true,
      categories: async () => [],
      products: async () => { throw new Error('GoDaddy catalog: HTTP 401'); },
    };
    const warn = vi.fn();
    const p = new FallbackShopProvider(broken, new LinkOutShopProvider(categories, storeUrl), warn);
    expect(await p.products()).toEqual([]);
    expect(p.name).toBe('link-out');
    expect(p.live).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('HTTP 401'));
  });
});

describe('FallbackShopProvider caching', () => {
  it('fetches once per build, but again after maxAgeMs (dev server)', async () => {
    let clock = 0;
    const products = vi.fn().mockResolvedValue([]);
    const live: ShopProvider = { name: 'godaddy-commerce', live: true, categories: async () => [], products };
    const p = new FallbackShopProvider(live, new LinkOutShopProvider(categories, storeUrl), vi.fn(), 30_000, () => clock);
    await p.products();
    await p.products();
    expect(products).toHaveBeenCalledTimes(1);
    clock = 31_000;
    await p.products();
    expect(products).toHaveBeenCalledTimes(2);
  });
});

describe('ShopService', () => {
  const cats = [
    { id: 'events', name: 'Events and tickets', description: '' },
    { id: 'camps', name: 'Camps', description: '', comingSoon: 'Coming 2027: Easter and summer camps.' },
    { id: 'golf-day', name: 'Golf day', description: '' },
    { id: 'gear', name: 'Club gear', description: '' },
    { id: 'lotto', name: 'Club lotto', description: '', alwaysShow: true },
  ];
  const service = (live: boolean, products: ProductRecord[]) =>
    new ShopService(
      { name: 'fake', live, categories: () => new LinkOutShopProvider(cats, storeUrl).categories(), products: async () => products },
      new ShopCategoriser(shop.rules, cats),
      storeUrl,
      '',
    );

  it('shows only what is on sale, then "coming soon" categories, then the lotto; leftovers go in "other"', async () => {
    const sections = await service(true, [record({ id: '2', name: 'Club Jersey' }), record({ id: '3', name: 'Mystery item' })]).sections();
    expect(sections.map((s) => [s.category.id, s.state, s.products.map((p) => p.id)])).toEqual([
      ['gear', 'on-sale', ['2']],
      ['other', 'on-sale', ['3']],
      ['camps', 'coming', []],
      ['lotto', 'info', []],
    ]);
  });

  it('puts products in a GoDaddy-only category in their own section after the site categories', async () => {
    const sections = await service(true, [
      record({ id: 'j', name: 'G4MO Jersey', storeCategories: [{ slug: 'g4mo', label: 'G4MO' }] }),
      record({ id: 'h', name: 'Hoodie', storeCategories: [{ slug: 'club-gear', label: 'Club Gear' }] }),
    ]).sections();
    expect(sections.map((s) => [s.category.id, s.category.name, s.products.map((p) => p.id)])).toEqual([
      ['gear', 'Club gear', ['h']],
      ['store:g4mo', 'G4MO', ['j']],
      ['camps', 'Camps', []],
      ['lotto', 'Club lotto', []],
    ]);
  });

  it('hides a finished event category like golf day once nothing is on sale', async () => {
    const ids = (await service(true, []).sections()).map((s) => s.category.id);
    expect(ids).toEqual(['camps', 'lotto']);
  });

  it('shows every category as a store link when the store cannot be read', async () => {
    const sections = await service(false, []).sections();
    expect(sections.map((s) => s.category.id)).toEqual(['events', 'camps', 'golf-day', 'gear', 'lotto']);
    expect(sections.every((s) => s.state === 'info')).toBe(true);
  });

  it('names the categories on sale for the home page', async () => {
    expect(await service(true, [record({ name: 'Golf Day - 4 Ball Entry' }), record({ name: 'Club Jersey' })]).onSaleNow()).toEqual(['Golf day', 'Club gear']);
    expect(await service(false, []).onSaleNow()).toEqual([]);
  });
});

describe('ShopSnapshot', () => {
  const api = (products: { id: string; name: string; priceLabel: string }[], source = 'godaddy-commerce') => ({
    source,
    sections: [{ id: 'gear', name: 'Club gear', products: products.map((p) => ({ ...p, url: `${storeUrl}/ols/products/${p.id}`, imageUrl: null })) }],
  });
  const sections = (products: ProductRecord[]) => [
    { category: { id: 'gear', name: 'Club gear', description: '', url: storeUrl }, state: 'on-sale' as const, products: products.map((r) => new Product(r)) },
  ];
  const jersey = record({ id: 'jersey', name: 'Club Jersey', minPricePence: 3420, maxPricePence: 3420, url: `${storeUrl}/ols/products/jersey` });

  it('matches when the live site shows the same products', () => {
    const live = ShopSnapshot.fromApi(api([{ id: 'jersey', name: 'Club Jersey', priceLabel: '£34.20' }]));
    expect(ShopSnapshot.fromSections('godaddy-commerce', sections([jersey])).diff(live)).toEqual([]);
  });

  it('reports a new product, a price change and a removed product', () => {
    const live = ShopSnapshot.fromApi(api([{ id: 'jersey', name: 'Club Jersey', priceLabel: '£30.00' }, { id: 'old', name: 'Old Raffle', priceLabel: '£5.00' }]));
    const now = ShopSnapshot.fromSections('godaddy-commerce', sections([jersey, record({ id: 'camp', name: 'Easter Camp', url: `${storeUrl}/ols/products/camp` })]));
    const diff = now.diff(live);
    expect(diff.filter((l) => l.startsWith('+'))).toHaveLength(2);
    expect(diff.filter((l) => l.startsWith('-'))).toHaveLength(2);
    expect(diff.some((l) => l.includes('Easter Camp'))).toBe(true);
    expect(diff.some((l) => l.startsWith('- ') && l.includes('Old Raffle'))).toBe(true);
  });
});

describe('product options and pages', () => {
  /** A product with sizes, shaped like the live API (Dry Robe: kids' sizes cheaper than adults'). */
  const robe: SkuGroupNode = {
    ...group({ id: 'robe', name: 'dry-robe', label: 'Dry Robe', prices: [3300, 4200] }),
    attributes: { edges: [{ node: { label: 'Size', position: 0, values: { edges: [
      { node: { label: 'L-XL', position: 2 } },
      { node: { label: '5-9', position: 0 } },
      { node: { label: 'S-M', position: 1 } },
      { node: { label: '2XL', position: 3 } },
    ] } } }] },
    skus: { edges: [
      ['5-9', 3300, 'ACTIVE'], ['S-M', 4200, 'ACTIVE'], ['L-XL', 4200, 'ACTIVE'], ['2XL', 4200, 'DRAFT'],
    ].map(([size, price, status]) => ({ node: {
      status: status as string,
      attributeValues: { edges: [{ node: { label: size as string, attribute: { label: 'Size' } } }] },
      prices: { edges: [{ node: { value: { value: price as number, currencyCode: 'GBP' } } }] },
    } })) },
  };

  it('reads options in store order with each choice’s price, leaving out choices nobody can buy', () => {
    expect(GoDaddyCommerceShopProvider.options(robe)).toEqual([{ name: 'Size', values: [
      { label: '5-9', minPricePence: 3300, maxPricePence: 3300 },
      { label: 'S-M', minPricePence: 4200, maxPricePence: 4200 },
      { label: 'L-XL', minPricePence: 4200, maxPricePence: 4200 },
    ] }]);
  });

  it('shows a price per choice only when choices cost different amounts', () => {
    const p = new Product(record({ minPricePence: 3300, maxPricePence: 4200 }));
    expect(p.optionPriceLabel({ label: '5-9', minPricePence: 3300, maxPricePence: 3300 })).toBe('£33.00');
    const same = new Product(record({ minPricePence: 3420, maxPricePence: 3420 }));
    expect(same.optionPriceLabel({ label: 'Small', minPricePence: 3420, maxPricePence: 3420 })).toBeNull();
    expect(same.pageUrl).toBe('/shop/thing/');
    expect(new Product(record({ name: 'G4MO Jersey', description: 'G4MO jersey' })).description).toBe('');
  });

  it('says on the button that the choice is made on the GoDaddy store, and lists choices as text', () => {
    const robeOptions = [{ name: 'Size', values: [{ label: '5-9', minPricePence: 3300, maxPricePence: 3300 }, { label: 'S-M', minPricePence: 4200, maxPricePence: 4200 }] }];
    const robe = new Product(record({ minPricePence: 3300, maxPricePence: 4200, options: robeOptions }));
    expect(robe.buyLabel).toBe('Choose your size and buy');
    expect(robe.optionSummary(robeOptions[0])).toBe('5-9 (£33.00), S-M (£42.00)');
    expect(new Product(record({})).buyLabel).toBe('Buy on the club shop');
  });

  it('finds a product by its GoDaddy name for its page', async () => {
    const provider: ShopProvider = { name: 'fake', live: true, categories: async () => [], products: async () => [record({ slug: 'dry-robe', name: 'Dry Robe' })] };
    const service = new ShopService(provider, new ShopCategoriser(shop.rules), storeUrl, '');
    expect((await service.productBySlug('dry-robe'))?.name).toBe('Dry Robe');
    expect(await service.productBySlug('nope')).toBeUndefined();
  });

  it('the hourly check notices a changed option', () => {
    const product = (sizes: string[]) => ({ id: 'r', name: 'Dry Robe', priceLabel: '£42.00', url: 'u', imageUrl: null, description: '', options: [{ name: 'Size', values: sizes.map((label) => ({ label, minPricePence: 4200 })) }] });
    const live = ShopSnapshot.fromApi({ source: 'godaddy-commerce', sections: [{ id: 'gear', name: 'Club gear', products: [product(['S-M', 'L-XL'])] }] });
    const now = ShopSnapshot.fromApi({ source: 'godaddy-commerce', sections: [{ id: 'gear', name: 'Club gear', products: [product(['S-M', 'L-XL', '2XL'])] }] });
    expect(now.diff(live)).toHaveLength(2);
  });
});
