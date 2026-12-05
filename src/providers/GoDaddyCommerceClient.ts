/**
 * Minimal client for GoDaddy's Commerce API catalog (GraphQL), read-only.
 * Docs: https://developer.godaddy.com/docs/api-users/commerce
 *
 * Needs a Personal Access Token with commerce.product:read. The token is only
 * used at build time and must never be committed or sent to the browser.
 */
export interface GoDaddyCommerceOptions {
  token: string;
  storeId: string;
  baseUrl?: string;
  /** Lets tests supply responses without the network. */
  fetch?: typeof fetch;
  /** Lets tests skip real waiting after a 429. */
  sleep?: (ms: number) => Promise<void>;
}

/** The SKU group (product) fields the site uses. Field names checked against the live API, Nov 2026. */
export interface SkuGroupNode {
  id: string;
  /** URL slug, e.g. "golf-day---4-ball-entry". */
  name: string;
  /** Display name. */
  label: string;
  /** "ACTIVE" (on sale) or "DRAFT" (hidden in the store). */
  status: string;
  description: string | null;
  /** Lowest and highest SKU price, in minor units (pence). */
  priceRange: { min: number; max: number } | null;
  /** The store's categories ("lists" in the API): name is a slug, label is what volunteers see. */
  lists: { edges: { node: { name: string; label: string } }[] };
  mediaObjects: { edges: { node: { url: string; type: string; position: number | null } }[] };
  /** The choices a buyer makes, e.g. Size with values Size 8, Size 10… (store order in `position`). */
  attributes: { edges: { node: { label: string; position: number | null; values: { edges: { node: { label: string; position: number | null } }[] } } }[] };
  /** One SKU per combination of choices, with its price. */
  skus: {
    edges: {
      node: {
        status: string;
        attributeValues: { edges: { node: { label: string; attribute: { label: string } } }[] };
        prices: { edges: { node: { value: { value: number; currencyCode: string } } }[] };
      };
    }[];
  };
}

const SKU_GROUPS_QUERY = `
  query SkuGroups($first: Int!, $after: String) {
    skuGroups(first: $first, after: $after) {
      edges { node {
        id name label status description
        priceRange { min max }
        lists { edges { node { name label } } }
        mediaObjects { edges { node { url type position } } }
        attributes { edges { node { label position values { edges { node { label position } } } } } }
        skus { edges { node { status attributeValues { edges { node { label attribute { label } } } } prices { edges { node { value { value currencyCode } } } } } } }
      } }
      pageInfo { hasNextPage endCursor }
    }
  }`;

export class GoDaddyCommerceClient {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: GoDaddyCommerceOptions) {
    this.baseUrl = options.baseUrl ?? 'https://api.godaddy.com';
    this.fetchFn = options.fetch ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  /** Every SKU group in the store, all pages. */
  async skuGroups(pageSize = 50): Promise<SkuGroupNode[]> {
    const all: SkuGroupNode[] = [];
    let after: string | null = null;
    for (let page = 0; page < 100; page++) {
      const data: { skuGroups: { edges: { node: SkuGroupNode }[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } } } =
        await this.catalogQuery(SKU_GROUPS_QUERY, { first: pageSize, after });
      all.push(...data.skuGroups.edges.map((e) => e.node));
      if (!data.skuGroups.pageInfo.hasNextPage) return all;
      after = data.skuGroups.pageInfo.endCursor;
    }
    throw new Error('GoDaddy catalog: too many pages');
  }

  async catalogQuery<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    const { storeId } = this.options;
    const url = `${this.baseUrl}/v2/commerce/stores/${storeId}/catalog-subgraph`;
    const init: RequestInit = {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.options.token}`,
        'Content-Type': 'application/json',
        'x-store-id': storeId,
      },
      body: JSON.stringify({ query, variables }),
    };

    let res = await this.fetchFn(url, init);
    if (res.status === 429) {
      // Rate-limited: wait as the API asks (capped at a minute), then try once more.
      const wait = Number(res.headers.get('ratelimit-reset') ?? res.headers.get('retry-after') ?? 5);
      await this.sleep(Math.min(Number.isFinite(wait) ? wait : 5, 60) * 1000);
      res = await this.fetchFn(url, init);
    }
    if (!res.ok) throw new Error(`GoDaddy catalog: HTTP ${res.status}`);

    const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
    if (body.errors?.length) throw new Error(`GoDaddy catalog: ${body.errors.map((e) => e.message).join('; ')}`);
    if (!body.data) throw new Error('GoDaddy catalog: empty response');
    return body.data;
  }
}
