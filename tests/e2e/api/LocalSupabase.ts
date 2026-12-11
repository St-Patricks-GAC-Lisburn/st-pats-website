import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Test-only access to the LOCAL Supabase (service key from `npx supabase status`, passed in by
 * playwright.auth.config.ts). Sets up admins and products for the shop tests. Never used by the site.
 */
export class LocalSupabase {
  private readonly db: SupabaseClient;

  constructor() {
    const url = process.env.LOCAL_SUPABASE_URL;
    const key = process.env.LOCAL_SUPABASE_SERVICE_KEY;
    if (!url || !key || !/127\.0\.0\.1|localhost/.test(url)) throw new Error('LocalSupabase is for the local Supabase only.');
    this.db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  /** A confirmed account with a password and a name; optionally a club admin. */
  async account(email: string, password: string, fullName: string, admin = false): Promise<string> {
    const { data, error } = await this.db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error) throw error;
    const id = data.user.id;
    await this.db.from('profiles').update({ full_name: fullName, adult_confirmed_at: new Date().toISOString() }).eq('id', id);
    if (admin) {
      const r = await this.db.from('club_admins').insert({ user_id: id });
      if (r.error) throw r.error;
    }
    return id;
  }

  /** A product with options, on sale; returns its id and the options' ids by label. */
  async product(p: {
    slug: string;
    name: string;
    category: 'kit' | 'events' | 'camps' | 'fundraisers';
    pricePence: number;
    options: { label: string; stock: number | null }[];
    asksAttendeeName?: boolean;
    asksDietary?: boolean;
    asksChild?: boolean;
    salesCloseAt?: string;
  }): Promise<{ id: string; variants: Record<string, string> }> {
    const { data, error } = await this.db
      .from('shop_products')
      .insert({
        slug: p.slug,
        name: p.name,
        category: p.category,
        kind: p.category === 'kit' ? 'item' : 'ticket',
        price_pence: p.pricePence,
        asks_attendee_name: p.asksAttendeeName ?? false,
        asks_dietary: p.asksDietary ?? false,
        asks_child: p.asksChild ?? false,
        sales_close_at: p.salesCloseAt ?? null,
        description: `Test product ${p.name}.`,
      })
      .select('id')
      .single<{ id: string }>();
    if (error) throw error;
    const variants: Record<string, string> = {};
    for (const [i, o] of p.options.entries()) {
      const v = await this.db.from('shop_variants').insert({ product_id: data.id, label: o.label, stock: o.stock, sort: i }).select('id').single<{ id: string }>();
      if (v.error) throw v.error;
      variants[o.label] = v.data.id;
    }
    return { id: data.id, variants };
  }

  async stock(variantId: string): Promise<number | null> {
    const { data } = await this.db.from('shop_variants').select('stock').eq('id', variantId).single<{ stock: number | null }>();
    return data?.stock ?? null;
  }
}
