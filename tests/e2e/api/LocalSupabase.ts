import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Test-only access to the LOCAL Supabase (service key from `npx supabase status`, passed in by
 * playwright.auth.config.ts). Sets up admins and products for the shop tests. Never used by the site.
 */
export class LocalSupabase {
  private readonly db: SupabaseClient;
  /** What this test made, removed again by cleanup(). */
  private readonly made = { products: [] as string[], users: [] as string[], emails: [] as string[] };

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
    this.made.users.push(id);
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
    this.made.products.push(data.id);
    // File it under the category with that slug (the four made by the migration: kit, events, camps, fundraisers).
    const cat = await this.db.from('shop_categories').select('id').eq('slug', p.category).single<{ id: string }>();
    if (cat.data) await this.db.from('shop_product_categories').insert({ product_id: data.id, category_id: cat.data.id });
    const variants: Record<string, string> = {};
    for (const [i, o] of p.options.entries()) {
      const v = await this.db.from('shop_variants').insert({ product_id: data.id, label: o.label, stock: o.stock, sort: i }).select('id').single<{ id: string }>();
      if (v.error) throw v.error;
      variants[o.label] = v.data.id;
    }
    return { id: data.id, variants };
  }

  /** Remembers a guest email used by the test, so its orders are removed at the end. */
  guest(email: string): string {
    this.made.emails.push(email.toLowerCase());
    return email;
  }

  /** Removes the test's orders (for its products or emails), products and accounts. */
  async cleanup(tag?: string): Promise<void> {
    if (tag) {
      // Products made through the admin screens and accounts made by signing up carry the tag.
      const named = await this.db.from('shop_products').select('id').like('slug', `%${tag.toLowerCase()}%`);
      this.made.products.push(...(named.data ?? []).map((p: { id: string }) => p.id));
      const users = await this.db.auth.admin.listUsers({ perPage: 1000 });
      this.made.users.push(...(users.data?.users ?? []).filter((u) => u.email?.includes(tag.toLowerCase())).map((u) => u.id));
      const orders = await this.db.from('shop_orders').select('id').like('email', `%${tag.toLowerCase()}%`);
      const ids = (orders.data ?? []).map((o: { id: string }) => o.id);
      if (ids.length) await this.db.from('shop_orders').delete().in('id', ids);
    }
    if (this.made.products.length) {
      const items = await this.db.from('shop_order_items').select('order_id').in('product_id', this.made.products);
      const ids = [...new Set((items.data ?? []).map((i: { order_id: string }) => i.order_id))];
      if (ids.length) await this.db.from('shop_orders').delete().in('id', ids);
      await this.db.from('shop_products').delete().in('id', this.made.products);
    }
    if (this.made.emails.length) await this.db.from('shop_orders').delete().in('email', this.made.emails);
    for (const id of this.made.users) await this.db.auth.admin.deleteUser(id).catch(() => undefined);
  }

  /** Deletes an account, as if from another device or by an admin. */
  async deleteAccount(userId: string): Promise<void> {
    const { error } = await this.db.auth.admin.deleteUser(userId);
    if (error) throw error;
    this.made.users = this.made.users.filter((u) => u !== userId);
  }

  /** Stock left per option, keyed "Product / Option", for the named products. */
  async stockByProductName(names: string[]): Promise<Record<string, number | null>> {
    const { data, error } = await this.db.from('shop_products').select('name, shop_variants(label, stock)').in('name', names);
    if (error) throw error;
    const out: Record<string, number | null> = {};
    for (const p of data as { name: string; shop_variants: { label: string; stock: number | null }[] }[]) {
      for (const v of p.shop_variants) out[`${p.name} / ${v.label}`] = v.stock;
    }
    return out;
  }

  /** How many orders, and their total, for buyers whose email carries the tag. */
  async ordersByEmailTag(tag: string): Promise<{ count: number; totalPence: number }> {
    const { data, error } = await this.db.from('shop_orders').select('total_pence').like('email', `%${tag.toLowerCase()}%`).neq('status', 'refunded');
    if (error) throw error;
    return { count: data.length, totalPence: (data as { total_pence: number }[]).reduce((n, o) => n + o.total_pence, 0) };
  }

  async stock(variantId: string): Promise<number | null> {
    const { data } = await this.db.from('shop_variants').select('stock').eq('id', variantId).single<{ stock: number | null }>();
    return data?.stock ?? null;
  }
}
