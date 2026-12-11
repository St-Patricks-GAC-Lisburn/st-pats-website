import type { SupabaseClient } from '@supabase/supabase-js';
import type { BasketLine, Buyer, Delivery, OrderStatus, ShopCategory, ShopOrder, ShopProduct, ShopVariant } from '../../domain/shop/ClubShop';

export class ShopError extends Error {}

interface ProductRow {
  id: string;
  slug: string;
  name: string;
  description: string;
  kind: 'item' | 'ticket';
  price_pence: number;
  active: boolean;
  image_url: string | null;
  event_starts_at: string | null;
  venue: string | null;
  sales_close_at: string | null;
  asks_attendee_name: boolean;
  asks_dietary: boolean;
  asks_child: boolean;
  shop_variants: { id: string; label: string; price_pence: number | null; stock: number | null; sort: number }[];
  shop_product_categories: { shop_categories: ShopCategory | null }[];
}

/** A product as the admin form edits it (new products have no id yet). */
export type ProductDraft = Omit<ShopProduct, 'id' | 'variants'> & { id?: string; variants: (Omit<ShopVariant, 'id'> & { id?: string })[] };

export interface AdminEntry {
  userId: string;
  email: string;
  fullName: string | null;
}

function toProduct(r: ProductRow): ShopProduct {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    categories: (r.shop_product_categories ?? [])
      .map((c) => c.shop_categories)
      .filter((c): c is ShopCategory => Boolean(c))
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)),
    kind: r.kind,
    pricePence: r.price_pence,
    active: r.active,
    imageUrl: r.image_url,
    eventStartsAt: r.event_starts_at,
    venue: r.venue,
    salesCloseAt: r.sales_close_at,
    asksAttendeeName: r.asks_attendee_name,
    asksDietary: r.asks_dietary,
    asksChild: r.asks_child,
    variants: [...(r.shop_variants ?? [])]
      .sort((a, b) => a.sort - b.sort)
      .map((v) => ({ id: v.id, label: v.label, pricePence: v.price_pence, stock: v.stock, sort: v.sort })),
  };
}

function fail(error: { message?: string } | null): never {
  throw new ShopError(error?.message || 'Something went wrong. Try again, or contact the club.');
}

/** The club shop's data in Supabase. The database rules decide who may do what. */
export class SupabaseShopProvider {
  constructor(private readonly db: SupabaseClient) {}

  /** Products on sale (everyone), or all products (admins). */
  async products(): Promise<ShopProduct[]> {
    const { data, error } = await this.db.from('shop_products').select('*, shop_variants(*), shop_product_categories(shop_categories(*))').order('name');
    if (error) fail(error);
    return (data as ProductRow[]).map(toProduct);
  }

  async categories(): Promise<ShopCategory[]> {
    const { data, error } = await this.db.from('shop_categories').select('*').order('sort').order('name');
    if (error) fail(error);
    return data as ShopCategory[];
  }

  async addCategory(name: string): Promise<void> {
    const clean = name.trim();
    if (!clean) fail({ message: 'Give the category a name.' });
    const slug = clean.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!slug) fail({ message: 'Use some letters or numbers in the category name.' });
    const { error } = await this.db.from('shop_categories').insert({ name: clean, slug, sort: 50 });
    if (error) fail(error.code === '23505' ? { message: 'There is already a category with that name.' } : error);
  }

  /** Deletes a product for good. Orders keep its name, option and price, so reports still show its sales. */
  async deleteProduct(id: string): Promise<void> {
    const { error } = await this.db.from('shop_products').delete().eq('id', id);
    if (error) fail(error);
  }

  async removeCategory(id: string): Promise<void> {
    const { error } = await this.db.from('shop_categories').delete().eq('id', id);
    if (error) fail(error);
  }

  async resendReceipt(orderId: string): Promise<void> {
    const { error } = await this.db.rpc('admin_resend_receipt', { order_id: orderId });
    if (error) fail(error);
  }

  async postage(): Promise<number> {
    const { data } = await this.db.from('shop_settings').select('postage_pence').maybeSingle<{ postage_pence: number }>();
    return data?.postage_pence ?? 350;
  }

  async placeOrder(lines: BasketLine[], buyer: Buyer, delivery: Delivery, card: string): Promise<{ number: number; totalPence: number }> {
    const { data, error } = await this.db.rpc('place_order', {
      items: lines.map((l) => ({
        variant_id: l.variantId,
        quantity: l.quantity,
        tickets: l.tickets.map((t) => ({ attendee_name: t.attendeeName, dietary: t.dietary, child_name: t.childName, child_age_group: t.childAgeGroup })),
      })),
      buyer: { full_name: buyer.fullName, email: buyer.email, phone: buyer.phone },
      delivery,
      card,
    });
    if (error) fail(error);
    const result = data as { number: number; total_pence: number };
    return { number: result.number, totalPence: result.total_pence };
  }

  /** Orders the signed-in person may see: their own (members) or all (admins). */
  async orders(): Promise<ShopOrder[]> {
    const { data, error } = await this.db
      .from('shop_orders')
      .select('*, shop_order_items(*), shop_receipts(created_at, kind)')
      .order('created_at', { ascending: false })
      .order('line_no', { referencedTable: 'shop_order_items' });
    if (error) fail(error);
    return (data as Record<string, unknown>[]).map((o) => ({
      id: o.id as string,
      userId: (o.user_id as string | null) ?? null,
      number: o.number as number,
      email: o.email as string,
      fullName: o.full_name as string,
      phone: (o.phone as string | null) ?? null,
      delivery: o.delivery as Delivery,
      postagePence: o.postage_pence as number,
      totalPence: o.total_pence as number,
      refundedPence: (o.refunded_pence as number | undefined) ?? 0,
      status: o.status as OrderStatus,
      createdAt: o.created_at as string,
      // The confirmation email (not refund emails): when it last went out.
      receiptSentAt:
        ((o.shop_receipts as { created_at: string; kind?: string }[] | null) ?? [])
          .filter((r) => (r.kind ?? 'receipt') === 'receipt')
          .map((r) => r.created_at)
          .sort()
          .at(-1) ?? null,
      items: ((o.shop_order_items as Record<string, unknown>[]) ?? []).map((i) => ({
        id: i.id as string,
        productId: (i.product_id as string | null) ?? null,
        productName: i.product_name as string,
        variantLabel: i.variant_label as string,
        kind: i.kind as 'item' | 'ticket',
        unitPence: i.unit_pence as number,
        quantity: i.quantity as number,
        attendeeName: (i.attendee_name as string | null) ?? null,
        dietary: (i.dietary as string | null) ?? null,
        childName: (i.child_name as string | null) ?? null,
        childAgeGroup: (i.child_age_group as string | null) ?? null,
        refundedQuantity: (i.refunded_quantity as number | undefined) ?? 0,
      })),
    }));
  }

  // Admin ------------------------------------------------------------------------------------------

  async isAdmin(): Promise<boolean> {
    const { data } = await this.db.rpc('is_club_admin');
    return data === true;
  }

  async saveProduct(draft: ProductDraft): Promise<string> {
    const row = {
      slug: draft.slug,
      name: draft.name,
      description: draft.description,
      kind: draft.kind,
      price_pence: draft.pricePence,
      active: draft.active,
      image_url: draft.imageUrl,
      event_starts_at: draft.eventStartsAt,
      venue: draft.venue,
      sales_close_at: draft.salesCloseAt,
      asks_attendee_name: draft.asksAttendeeName,
      asks_dietary: draft.asksDietary,
      asks_child: draft.asksChild,
    };
    const saved = draft.id
      ? await this.db.from('shop_products').update(row).eq('id', draft.id).select('id').single<{ id: string }>()
      : await this.db.from('shop_products').insert(row).select('id').single<{ id: string }>();
    if (saved.error) fail(saved.error.code === '23505' ? { message: 'Another product already uses that web address. Change the name slightly.' } : saved.error);
    const productId = saved.data!.id;

    // Categories: exactly the ones ticked.
    const unfiled = await this.db.from('shop_product_categories').delete().eq('product_id', productId);
    if (unfiled.error) fail(unfiled.error);
    if (draft.categories.length) {
      const filed = await this.db.from('shop_product_categories').insert(draft.categories.map((c) => ({ product_id: productId, category_id: c.id })));
      if (filed.error) fail(filed.error);
    }

    // Options: remove the ones taken out, then save the rest.
    const keep = draft.variants.filter((v) => v.id).map((v) => v.id!);
    let del = this.db.from('shop_variants').delete().eq('product_id', productId);
    if (keep.length) del = del.not('id', 'in', `(${keep.join(',')})`);
    const removed = await del;
    if (removed.error) fail(removed.error);
    for (const [i, v] of draft.variants.entries()) {
      const vrow = { product_id: productId, label: v.label, price_pence: v.pricePence, stock: v.stock, sort: i };
      const res = v.id ? await this.db.from('shop_variants').update(vrow).eq('id', v.id) : await this.db.from('shop_variants').insert(vrow);
      if (res.error) fail(res.error);
    }
    return productId;
  }

  /** Uploads a product picture; returns its public address. */
  async uploadImage(file: File): Promise<string> {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) fail({ message: 'Use a JPEG, PNG or WebP picture.' });
    if (file.size > 5 * 1024 * 1024) fail({ message: 'That picture is over 5 MB. Use a smaller one (a phone photo resized, or a screenshot).' });
    const name = `products/${Date.now()}-${file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-')}`;
    const { error } = await this.db.storage.from('shop-images').upload(name, file, { contentType: file.type, upsert: false });
    if (error) fail({ message: 'The picture could not be uploaded. Use a JPEG, PNG or WebP under 5 MB, and try again.' });
    return this.db.storage.from('shop-images').getPublicUrl(name).data.publicUrl;
  }

  async setStatus(orderId: string, status: Exclude<OrderStatus, 'refunded'>): Promise<void> {
    const { error } = await this.db.rpc('admin_set_order_status', { order_id: orderId, new_status: status });
    if (error) fail(error);
  }

  /** Refunds some units of some lines; the database works out the amount (postage once nothing is left). */
  async refundItems(orderId: string, lines: { itemId: string; quantity: number }[]): Promise<{ amountPence: number; fullyRefunded: boolean }> {
    const { data, error } = await this.db.rpc('admin_refund_items', { order_id: orderId, lines: lines.map((l) => ({ item_id: l.itemId, quantity: l.quantity })) });
    if (error) fail(error);
    const r = data as { amount_pence: number; fully_refunded: boolean };
    return { amountPence: r.amount_pence, fullyRefunded: r.fully_refunded };
  }

  /** Refunds whatever is left on the order, and the postage. */
  async refund(orderId: string): Promise<void> {
    const { error } = await this.db.rpc('admin_refund_order', { order_id: orderId });
    if (error) fail(error);
  }

  async admins(): Promise<AdminEntry[]> {
    const { data, error } = await this.db.rpc('admin_list_admins');
    if (error) fail(error);
    return (data as { user_id: string; email: string; full_name: string | null }[]).map((a) => ({ userId: a.user_id, email: a.email, fullName: a.full_name }));
  }

  async addAdmin(email: string): Promise<void> {
    const { error } = await this.db.rpc('admin_add_admin', { email });
    if (error) fail(error);
  }

  async removeAdmin(userId: string): Promise<void> {
    const { error } = await this.db.rpc('admin_remove_admin', { user_id: userId });
    if (error) fail(error);
  }
}
