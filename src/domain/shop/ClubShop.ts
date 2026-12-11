/**
 * The club's own shop (docs/plans/club-shop.md): products (kit and tickets), the basket and the
 * checkout checks. The database (place_order) makes the same checks again and sets the prices;
 * these are for clear messages before anything is sent. Money is in pence.
 */

/** A shop category, named by the admins (e.g. Club camps, Tickets, LMS). */
export interface ShopCategory {
  id: string;
  name: string;
  slug: string;
  sort: number;
}

export type ProductKind = 'item' | 'ticket';
export type Delivery = 'collect' | 'post';
export type OrderStatus = 'paid' | 'packed' | 'fulfilled' | 'refunded';

export const KIND_LABEL: Record<ProductKind, string> = { item: 'Item (posted or collected)', ticket: 'Ticket or entry (events, camps, fundraisers)' };
export const STATUS_LABEL: Record<OrderStatus, string> = { paid: 'Paid: to do', packed: 'Packed: waiting', fulfilled: 'Done (collected or posted)', refunded: 'Refunded' };

export interface ShopVariant {
  id: string;
  label: string;
  /** A different price for this option; null uses the product's price. */
  pricePence: number | null;
  /** Stock or places left; null for no limit. */
  stock: number | null;
  sort: number;
}

export interface ShopProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  /** The categories it's listed under (any number). */
  categories: ShopCategory[];
  kind: ProductKind;
  pricePence: number;
  active: boolean;
  imageUrl: string | null;
  eventStartsAt: string | null;
  venue: string | null;
  salesCloseAt: string | null;
  asksAttendeeName: boolean;
  asksDietary: boolean;
  asksChild: boolean;
  variants: ShopVariant[];
}

export interface TicketDetails {
  attendeeName?: string;
  dietary?: string;
  childName?: string;
  childAgeGroup?: string;
}

export interface BasketLine {
  productId: string;
  variantId: string;
  quantity: number;
  /** One per ticket (empty for kit). */
  tickets: TicketDetails[];
}

export interface Buyer {
  fullName: string;
  email: string;
  phone: string;
}

export interface ShopOrderItem {
  /** The line's id (needed to refund it). */
  id?: string;
  productId: string | null;
  productName: string;
  variantLabel: string;
  kind: ProductKind;
  unitPence: number;
  quantity: number;
  attendeeName: string | null;
  dietary: string | null;
  childName: string | null;
  childAgeGroup: string | null;
  /** Units refunded so far (0 when none). */
  refundedQuantity?: number;
}

export interface ShopOrder {
  id: string;
  /** The buyer's account, if they were signed in. */
  userId?: string | null;
  number: number;
  email: string;
  fullName: string;
  phone: string | null;
  delivery: Delivery;
  postagePence: number;
  totalPence: number;
  /** Money refunded so far (all of it once the order is Refunded). */
  refundedPence?: number;
  status: OrderStatus;
  createdAt: string;
  items: ShopOrderItem[];
  /** When the confirmation email last went out (admins only). */
  receiptSentAt?: string | null;
}

export function gbp(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

export function priceOf(product: ShopProduct, variant: ShopVariant): number {
  return variant.pricePence ?? product.pricePence;
}

export function soldOut(variant: ShopVariant): boolean {
  return variant.stock !== null && variant.stock <= 0;
}

export function salesClosed(product: ShopProduct, now = new Date()): boolean {
  return product.salesCloseAt !== null && new Date(product.salesCloseAt) < now;
}

/** Kit needs packing; tickets and entries are confirmed as soon as they're paid. */
export function needsPacking(order: Pick<ShopOrder, 'items'> & Partial<Pick<ShopOrder, 'status'>>): boolean {
  return order.items.some((i) => i.kind === 'item');
}

export function orderStatusText(order: Pick<ShopOrder, 'items' | 'status'> & Partial<Pick<ShopOrder, 'refundedPence'>>): string {
  const base = needsPacking(order) ? STATUS_LABEL[order.status] : order.status === 'refunded' ? 'Refunded – entry cancelled' : 'Confirmed';
  return order.status !== 'refunded' && order.refundedPence ? `${base} · part refunded ${gbp(order.refundedPence)}` : base;
}

// Refunds (docs/plans/club-shop.md "Refunds"). The database works out and checks every refund;
// these give the admin screens the same answer before anything is sent.

/** Units of a line refunded so far (all of them once the order is Refunded). */
export function refundedUnits(order: Pick<ShopOrder, 'status'>, item: ShopOrderItem): number {
  return order.status === 'refunded' ? item.quantity : Math.min(item.quantity, item.refundedQuantity ?? 0);
}

/** Money refunded on an order so far. */
export function refundedPenceOf(order: Pick<ShopOrder, 'status' | 'totalPence'> & Partial<Pick<ShopOrder, 'refundedPence'>>): number {
  return order.status === 'refunded' ? order.totalPence : (order.refundedPence ?? 0);
}

/** Units not yet refunded, across the order. */
export function unitsLeft(order: Pick<ShopOrder, 'status' | 'items'>): number {
  return order.items.reduce((n, i) => n + i.quantity - refundedUnits(order, i), 0);
}

/** Part refunds are offered when more than one ticket, entry or item was bought. */
export function canRefundPart(order: Pick<ShopOrder, 'status' | 'items'>): boolean {
  return unitsLeft(order) > 1;
}

/**
 * What a refund comes to: each chosen unit at the price paid (capped at what is left), and the
 * postage only when nothing would be left. `'all'` is Refund whole order.
 */
export function refundQuote(
  order: Pick<ShopOrder, 'status' | 'items' | 'postagePence'>,
  choice: Record<string, number> | 'all',
): { itemsPence: number; postagePence: number; totalPence: number; fullyRefunded: boolean } {
  let itemsPence = 0;
  let units = 0;
  for (const i of order.items) {
    const left = i.quantity - refundedUnits(order, i);
    const asked = choice === 'all' ? left : Number(choice[i.id ?? ''] ?? 0);
    const n = Number.isInteger(asked) && asked > 0 ? Math.min(asked, left) : 0;
    itemsPence += n * i.unitPence;
    units += n;
  }
  const fullyRefunded = units > 0 && units === unitsLeft(order);
  const postagePence = fullyRefunded ? order.postagePence : 0;
  return { itemsPence, postagePence, totalPence: itemsPence + postagePence, fullyRefunded };
}

/** One page of a long list (admins choose 10, 20, 50 or 100 a page). */
export function paginate<T>(items: T[], page: number, perPage: number): { items: T[]; page: number; pages: number; from: number; to: number; total: number } {
  const total = items.length;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const p = Math.min(Math.max(1, page), pages);
  const start = (p - 1) * perPage;
  const slice = items.slice(start, start + perPage);
  return { items: slice, page: p, pages, from: total ? start + 1 : 0, to: start + slice.length, total };
}

export function orderNumber(n: number): string {
  return `SP-${n}`;
}

export class BasketError extends Error {}

/** Most of one option in one order (the database checks this too). */
export const MAX_EACH = 20;

export class Basket {
  lines: BasketLine[] = [];

  add(product: ShopProduct, variantId: string, quantity = 1): void {
    const variant = product.variants.find((v) => v.id === variantId);
    if (!variant) throw new BasketError(`Choose an option for ${product.name}.`);
    if (soldOut(variant)) throw new BasketError(`Sold out: ${product.name} (${variant.label})`);
    const existing = product.kind === 'item' ? this.lines.find((l) => l.variantId === variantId) : undefined;
    const already = this.lines.filter((l) => l.variantId === variantId).reduce((n, l) => n + l.quantity, 0);
    if (variant.stock !== null && already + quantity > variant.stock) throw new BasketError(`Only ${variant.stock} left: ${product.name} (${variant.label})`);
    if (already + quantity > MAX_EACH) throw new BasketError(`You can buy up to ${MAX_EACH} of each: ${product.name} (${variant.label}).`);
    if (existing) existing.quantity += quantity;
    else this.lines.push({ productId: product.id, variantId, quantity, tickets: product.kind === 'ticket' ? Array.from({ length: quantity }, () => ({})) : [] });
  }

  /**
   * Drops lines whose product or option is no longer on sale (hidden, deleted or the option removed
   * since the basket was saved), and returns them as "Product (Option)" so the buyer can be told.
   * `known` is an older copy of the catalogue, to name products that have since disappeared.
   */
  tidy(catalogue: ShopProduct[], known: ShopProduct[] = catalogue): string[] {
    const gone: string[] = [];
    this.lines = this.lines.filter((l) => {
      const product = catalogue.find((p) => p.id === l.productId);
      const ok = !!product?.active && product.variants.some((v) => v.id === l.variantId);
      if (!ok) {
        const named = product ?? known.find((p) => p.id === l.productId);
        const variant = named?.variants.find((v) => v.id === l.variantId);
        gone.push(!named ? 'an item no longer in the shop' : variant ? `${named.name} (${variant.label})` : `${named.name} (an option no longer sold)`);
      }
      return ok;
    });
    return gone;
  }

  remove(index: number): void {
    this.lines.splice(index, 1);
  }

  setTicket(lineIndex: number, ticketIndex: number, details: TicketDetails): void {
    const line = this.lines[lineIndex];
    if (line?.tickets[ticketIndex]) line.tickets[ticketIndex] = details;
  }

  count(): number {
    return this.lines.reduce((n, l) => n + l.quantity, 0);
  }

  totals(catalogue: ShopProduct[], delivery: Delivery, postagePence: number): { subtotal: number; postage: number; total: number } {
    let subtotal = 0;
    let hasKit = false;
    for (const line of this.lines) {
      const product = catalogue.find((p) => p.id === line.productId);
      const variant = product?.variants.find((v) => v.id === line.variantId);
      if (!product || !variant) continue;
      subtotal += priceOf(product, variant) * line.quantity;
      if (product.kind === 'item') hasKit = true;
    }
    const postage = delivery === 'post' && hasKit ? postagePence : 0;
    return { subtotal, postage, total: subtotal + postage };
  }

  hasKit(catalogue: ShopProduct[]): boolean {
    return this.lines.some((l) => catalogue.find((p) => p.id === l.productId)?.kind === 'item');
  }

  toJSON(): string {
    return JSON.stringify(this.lines);
  }

  static fromJSON(json: string | null): Basket {
    const b = new Basket();
    try {
      const lines = json ? (JSON.parse(json) as BasketLine[]) : [];
      if (Array.isArray(lines)) b.lines = lines;
    } catch {
      // A broken basket starts empty.
    }
    return b;
  }
}

/** Plain-English problems that stop a checkout (the database checks again). */
export function checkoutProblems(basket: Basket, catalogue: ShopProduct[], buyer: Buyer): string[] {
  if (!basket.lines.length) return ['Your basket is empty.'];
  const problems: string[] = [];
  if (!buyer.fullName.trim()) problems.push('Enter your name.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(buyer.email.trim())) problems.push('Enter an email address for your receipt.');
  if (buyer.phone.trim() && !/^\+?[\d\s()-]{7,20}$/.test(buyer.phone.trim())) problems.push('Enter a mobile number (digits only), or leave it blank.');
  for (const line of basket.lines) {
    const product = catalogue.find((p) => p.id === line.productId);
    if (!product || product.kind !== 'ticket') continue;
    if (product.asksAttendeeName && line.tickets.some((t) => !t.attendeeName?.trim())) problems.push(`Enter a name for each ticket: ${product.name}.`);
    if (product.asksChild && line.tickets.some((t) => !t.childName?.trim() || !t.childAgeGroup?.trim())) {
      problems.push(`Enter the child's name and age group for each place: ${product.name}.`);
    }
  }
  return problems;
}
