import { orderNumber, type OrderStatus, type ShopOrder } from '../domain/shop/ClubShop';

export interface ReportFilter {
  productId?: string;
  /** Inclusive dates, YYYY-MM-DD. */
  from?: string;
  to?: string;
  includeRefunded?: boolean;
}

/** One row per item or ticket: who bought what, with their contact and ticket details. */
export interface ReportRow {
  order: string;
  date: string;
  status: OrderStatus;
  /** Ticket or entry (confirmed by email) or item (packed). */
  kind: 'item' | 'ticket';
  buyer: string;
  email: string;
  phone: string;
  product: string;
  option: string;
  quantity: number;
  amountPence: number;
  attendee: string;
  dietary: string;
  child: string;
  ageGroup: string;
}

/** Reports for club admins: who bought what, totals by product and month, CSV. */
export class ShopReport {
  constructor(private readonly orders: ShopOrder[]) {}

  private inRange(o: ShopOrder, f: ReportFilter): boolean {
    const day = o.createdAt.slice(0, 10);
    return (!f.from || day >= f.from) && (!f.to || day <= f.to) && (f.includeRefunded !== false || o.status !== 'refunded');
  }

  rows(filter: ReportFilter = {}): ReportRow[] {
    const sorted = [...this.orders].sort((a, b) => a.number - b.number);
    return sorted
      .filter((o) => this.inRange(o, filter))
      .flatMap((o) =>
        o.items
          .filter((i) => !filter.productId || i.productId === filter.productId)
          .map((i) => ({
            order: orderNumber(o.number),
            date: o.createdAt.slice(0, 10),
            status: o.status,
            kind: i.kind,
            buyer: o.fullName,
            email: o.email,
            phone: o.phone ?? '',
            product: i.productName,
            option: i.variantLabel,
            quantity: i.quantity,
            amountPence: i.unitPence * i.quantity,
            attendee: i.attendeeName ?? '',
            dietary: i.dietary ?? '',
            child: i.childName ?? '',
            ageGroup: i.childAgeGroup ?? '',
          })),
      );
  }

  totals(filter: Omit<ReportFilter, 'includeRefunded'> = {}): {
    orders: number;
    salesPence: number;
    refundedPence: number;
    byProduct: { product: string; quantity: number; salesPence: number }[];
    byMonth: { month: string; orders: number; salesPence: number }[];
  } {
    // With a product chosen, an order counts by that product's lines only.
    const amount = (o: ShopOrder) =>
      filter.productId ? o.items.filter((i) => i.productId === filter.productId).reduce((n, i) => n + i.unitPence * i.quantity, 0) : o.totalPence;
    const all = this.orders.filter((o) => this.inRange(o, { ...filter, includeRefunded: true }) && (!filter.productId || o.items.some((i) => i.productId === filter.productId)));
    const paid = all.filter((o) => o.status !== 'refunded');
    const byProduct = new Map<string, { quantity: number; salesPence: number }>();
    const byMonth = new Map<string, { orders: number; salesPence: number }>();
    for (const o of paid) {
      const m = byMonth.get(o.createdAt.slice(0, 7)) ?? { orders: 0, salesPence: 0 };
      m.orders++;
      m.salesPence += amount(o);
      byMonth.set(o.createdAt.slice(0, 7), m);
      for (const i of o.items) {
        if (filter.productId && i.productId !== filter.productId) continue;
        const p = byProduct.get(i.productName) ?? { quantity: 0, salesPence: 0 };
        p.quantity += i.quantity;
        p.salesPence += i.unitPence * i.quantity;
        byProduct.set(i.productName, p);
      }
    }
    return {
      orders: paid.length,
      salesPence: paid.reduce((n, o) => n + amount(o), 0),
      refundedPence: all.filter((o) => o.status === 'refunded').reduce((n, o) => n + amount(o), 0),
      byProduct: [...byProduct.entries()].map(([product, v]) => ({ product, ...v })).sort((a, b) => b.salesPence - a.salesPence),
      byMonth: [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v })),
    };
  }

  csv(rows: ReportRow[]): string {
    const esc = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    const head = ['Order', 'Date', 'Status', 'Buyer', 'Email', 'Mobile', 'Product', 'Option', 'Qty', 'Amount', 'Ticket name', 'Dietary', 'Child', 'Age group'];
    const body = rows.map((r) =>
      [r.order, r.date, r.status, r.buyer, r.email, r.phone, r.product, r.option, r.quantity, (r.amountPence / 100).toFixed(2), r.attendee, r.dietary, r.child, r.ageGroup].map(esc).join(','),
    );
    return [head.join(','), ...body].join('\n') + '\n';
  }
}
