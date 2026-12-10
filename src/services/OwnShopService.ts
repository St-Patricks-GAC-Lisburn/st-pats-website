import {
  stripeFee,
  TEST_CARDS,
  type BasketLine,
  type Delivery,
  type OrderStatus,
  type ShopItem,
  type ShopOrder,
  type ShopState,
} from '../domain/ownshop/OwnShop';

export class ShopError extends Error {}

export interface CheckoutDetails {
  name: string;
  email: string;
  delivery: Delivery;
  cardNumber: string;
}

export interface SalesReport {
  orders: number;
  itemsSold: number;
  grossPence: number;
  refundedPence: number;
  feesPence: number;
  netPence: number;
  byMonth: { month: string; orders: number; grossPence: number }[];
  byItem: { name: string; qty: number; grossPence: number }[];
  bySize: { name: string; size: string; qty: number }[];
}

/**
 * The own-shop rules on a plain state object: basket, stock, checkout, order handling and
 * reports. The prototype keeps the state in the browser; the real shop keeps it in Supabase
 * and takes payment through Stripe.
 */
export class OwnShopService {
  constructor(readonly state: ShopState) {}

  item(id: string): ShopItem {
    const item = this.state.items.find((i) => i.id === id);
    if (!item) throw new ShopError('No such product.');
    return item;
  }

  /** How many are left of an item (and size). */
  stockOf(itemId: string, size = ''): number {
    const item = this.item(itemId);
    if (!item.sizes.length) return item.stock;
    return item.sizes.find((s) => s.label === size)?.stock ?? 0;
  }

  visibleItems(): ShopItem[] {
    return this.state.items.filter((i) => !i.hidden);
  }

  // Basket

  addToBasket(itemId: string, size: string, qty = 1): void {
    const item = this.item(itemId);
    if (item.sizes.length && !item.sizes.some((s) => s.label === size)) throw new ShopError(`Choose a size for ${item.name}.`);
    const line = this.state.basket.find((l) => l.itemId === itemId && l.size === size);
    const wanted = (line?.qty ?? 0) + qty;
    const left = this.stockOf(itemId, size);
    if (wanted > left) throw new ShopError(left ? `Only ${left} left${size ? ` in ${size}` : ''}.` : `Sold out${size ? ` in ${size}` : ''}.`);
    if (line) line.qty = wanted;
    else this.state.basket.push({ itemId, size, qty });
  }

  removeFromBasket(itemId: string, size: string): void {
    this.state.basket = this.state.basket.filter((l) => !(l.itemId === itemId && l.size === size));
  }

  basketCount(): number {
    return this.state.basket.reduce((n, l) => n + l.qty, 0);
  }

  subtotal(lines: BasketLine[] = this.state.basket): number {
    return lines.reduce((sum, l) => sum + this.item(l.itemId).pricePence * l.qty, 0);
  }

  postage(delivery: Delivery): number {
    return delivery === 'post' ? this.state.settings.postagePence : 0;
  }

  // Checkout

  /** Takes payment (a Stripe test card in the prototype), takes the stock and records the order. */
  checkout(details: CheckoutDetails, now: Date): ShopOrder {
    const s = this.state;
    if (!s.basket.length) throw new ShopError('Your basket is empty.');
    if (!details.name.trim()) throw new ShopError('Enter your name.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(details.email.trim())) throw new ShopError('Enter a valid email address for your receipt.');
    for (const l of s.basket) {
      if (l.qty > this.stockOf(l.itemId, l.size)) throw new ShopError(`${this.item(l.itemId).name}${l.size ? ` (${l.size})` : ''} has sold out since you added it.`);
    }
    const card = details.cardNumber.replace(/\s+/g, '');
    const result = TEST_CARDS[card];
    if (!result) throw new ShopError('The prototype only takes Stripe test cards, such as 4242 4242 4242 4242.');
    if (!result.ok) throw new ShopError(result.message);

    const postagePence = this.postage(details.delivery);
    const totalPence = this.subtotal() + postagePence;
    const order: ShopOrder = {
      id: `SP-${s.nextOrderNumber++}`,
      createdAt: now.toISOString(),
      name: details.name.trim(),
      email: details.email.trim().toLowerCase(),
      delivery: details.delivery,
      lines: s.basket.map((l) => {
        const item = this.item(l.itemId);
        return { itemId: item.id, name: item.name, size: l.size, qty: l.qty, unitPence: item.pricePence };
      }),
      postagePence,
      totalPence,
      feePence: stripeFee(totalPence, s.settings),
      cardLast4: card.slice(-4),
      status: 'paid',
    };
    for (const l of s.basket) this.changeStock(l.itemId, l.size, -l.qty);
    s.orders.unshift(order);
    s.basket = [];
    return order;
  }

  // Running the shop

  setStatus(orderId: string, status: Exclude<OrderStatus, 'refunded'>): void {
    const order = this.order(orderId);
    if (order.status === 'refunded') throw new ShopError('This order was refunded.');
    order.status = status;
  }

  /** Full refund through Stripe; the items go back into stock. */
  refund(orderId: string): void {
    const order = this.order(orderId);
    if (order.status === 'refunded') throw new ShopError('Already refunded.');
    for (const l of order.lines) this.changeStock(l.itemId, l.size, l.qty);
    order.status = 'refunded';
  }

  setStock(itemId: string, size: string, stock: number): void {
    if (!Number.isInteger(stock) || stock < 0) throw new ShopError('Stock must be 0 or more.');
    const item = this.item(itemId);
    if (!item.sizes.length) item.stock = stock;
    else {
      const s = item.sizes.find((x) => x.label === size);
      if (!s) throw new ShopError('No such size.');
      s.stock = stock;
    }
  }

  setPrice(itemId: string, pricePence: number): void {
    if (!Number.isInteger(pricePence) || pricePence <= 0) throw new ShopError('Enter a price above £0.');
    this.item(itemId).pricePence = pricePence;
  }

  setHidden(itemId: string, hidden: boolean): void {
    this.item(itemId).hidden = hidden;
  }

  private changeStock(itemId: string, size: string, by: number): void {
    const item = this.item(itemId);
    if (!item.sizes.length) item.stock += by;
    else item.sizes.find((s) => s.label === size)!.stock += by;
  }

  private order(id: string): ShopOrder {
    const o = this.state.orders.find((x) => x.id === id);
    if (!o) throw new ShopError('No such order.');
    return o;
  }

  // Reports

  /** Sales between two dates (inclusive of `from`, exclusive of `to`); refunds are shown, not counted. */
  report(from?: Date, to?: Date): SalesReport {
    const inRange = this.state.orders.filter((o) => (!from || new Date(o.createdAt) >= from) && (!to || new Date(o.createdAt) < to));
    const sold = inRange.filter((o) => o.status !== 'refunded');
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    const grossPence = sum(sold.map((o) => o.totalPence));
    const feesPence = sum(inRange.map((o) => o.feePence));
    const months = new Map<string, { orders: number; grossPence: number }>();
    const items = new Map<string, { qty: number; grossPence: number }>();
    const sizes = new Map<string, number>();
    for (const o of sold) {
      const m = o.createdAt.slice(0, 7);
      const month = months.get(m) ?? { orders: 0, grossPence: 0 };
      month.orders++;
      month.grossPence += o.totalPence;
      months.set(m, month);
      for (const l of o.lines) {
        const it = items.get(l.name) ?? { qty: 0, grossPence: 0 };
        it.qty += l.qty;
        it.grossPence += l.qty * l.unitPence;
        items.set(l.name, it);
        if (l.size) sizes.set(`${l.name}\u0000${l.size}`, (sizes.get(`${l.name}\u0000${l.size}`) ?? 0) + l.qty);
      }
    }
    return {
      orders: sold.length,
      itemsSold: sum([...items.values()].map((i) => i.qty)),
      grossPence,
      refundedPence: sum(inRange.filter((o) => o.status === 'refunded').map((o) => o.totalPence)),
      // Stripe keeps its fee on a refunded payment, so fees count every order.
      feesPence,
      netPence: grossPence - feesPence,
      byMonth: [...months.entries()].sort().map(([month, v]) => ({ month, ...v })),
      byItem: [...items.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.grossPence - a.grossPence),
      bySize: [...sizes.entries()].map(([k, qty]) => {
        const [name, size] = k.split('\u0000') as [string, string];
        return { name, size, qty };
      }),
    };
  }

  /** One row per order line, for the accountant's spreadsheet. */
  ordersCsv(): string {
    const esc = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const rows = [['Order', 'Date', 'Name', 'Email', 'Delivery', 'Status', 'Product', 'Size', 'Qty', 'Unit price', 'Line total', 'Postage', 'Order total', 'Stripe fee']];
    for (const o of [...this.state.orders].reverse()) {
      o.lines.forEach((l, i) =>
        rows.push([
          o.id,
          o.createdAt.slice(0, 10),
          o.name,
          o.email,
          o.delivery,
          o.status,
          l.name,
          l.size,
          String(l.qty),
          (l.unitPence / 100).toFixed(2),
          ((l.unitPence * l.qty) / 100).toFixed(2),
          i === 0 ? (o.postagePence / 100).toFixed(2) : '',
          i === 0 ? (o.totalPence / 100).toFixed(2) : '',
          i === 0 ? (o.feePence / 100).toFixed(2) : '',
        ]),
      );
    }
    return rows.map((r) => r.map(esc).join(',')).join('\n') + '\n';
  }
}
