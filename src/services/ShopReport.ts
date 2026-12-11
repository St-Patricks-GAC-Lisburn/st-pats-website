import { orderNumber, refundedPenceOf, refundedUnits, type OrderStatus, type ShopOrder, type ShopOrderItem } from '../domain/shop/ClubShop';

const UK_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });

/** The date in Lisburn (YYYY-MM-DD), as the Orders tab shows it: 00:30 BST on 1 July is 1 July, not 30 June. */
export function ukDay(iso: string): string {
  return UK_DAY.format(new Date(iso));
}

export interface ReportFilter {
  /** A product's id, or "name:<product name>" for one no longer in the shop (see productChoices). */
  productId?: string;
  /** Inclusive dates, YYYY-MM-DD. */
  from?: string;
  to?: string;
  /** Show refunded units as their own rows (default yes). */
  includeRefunded?: boolean;
}

/** One row per item or ticket (refunded units in their own rows): who bought what, with their contact and ticket details. */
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
  /** On the order's first line only (blank on the rest), so a spreadsheet's columns add up. Not shown with a product chosen. */
  postagePence: number | null;
  orderTotalPence: number | null;
  /** Refunded on the order so far (first row only, like Postage and Order total). */
  refundedPence: number | null;
  attendee: string;
  dietary: string;
  child: string;
  ageGroup: string;
}

/** Reports for club admins: who bought what, totals by product and month, CSV. */
export class ShopReport {
  constructor(private readonly orders: ShopOrder[]) {}

  /**
   * The products to report on: those in the shop, then any sold but since deleted. Each order
   * keeps the product's name, option and price as sold, so deleted products still report by name.
   */
  productChoices(products: { id: string; name: string }[]): { value: string; label: string }[] {
    // A deleted product's order lines lose their link to it (the database sets it to null).
    const gone = new Set(this.orders.flatMap((o) => o.items).filter((i) => !i.productId).map((i) => i.productName));
    return [
      ...products.map((p) => ({ value: p.id, label: p.name })),
      ...[...gone].sort((a, b) => a.localeCompare(b)).map((name) => ({ value: `name:${name}`, label: `${name} (removed)` })),
    ];
  }

  private static matches(i: ShopOrderItem, productId?: string): boolean {
    if (!productId) return true;
    return productId.startsWith('name:') ? !i.productId && i.productName === productId.slice(5) : i.productId === productId;
  }

  private inRange(o: ShopOrder, f: ReportFilter): boolean {
    const day = ukDay(o.createdAt);
    return (!f.from || day >= f.from) && (!f.to || day <= f.to);
  }

  /**
   * One row per item or ticket, and refunded units as their own "refunded" rows (shown unless
   * includeRefunded is false). Postage, Order total and Refunded go on each order's first kept row
   * (its first row if nothing was kept), so a spreadsheet's columns add up.
   */
  rows(filter: ReportFilter = {}): ReportRow[] {
    const sorted = [...this.orders].sort((a, b) => a.number - b.number);
    return sorted
      .filter((o) => this.inRange(o, filter))
      .flatMap((o) => {
        const rows: ReportRow[] = [];
        for (const i of o.items.filter((x) => ShopReport.matches(x, filter.productId))) {
          const refunded = refundedUnits(o, i);
          const row = (quantity: number, status: OrderStatus): ReportRow => ({
            order: orderNumber(o.number),
            date: ukDay(o.createdAt),
            status,
            kind: i.kind,
            buyer: o.fullName,
            email: o.email,
            phone: o.phone ?? '',
            product: i.productName,
            option: i.variantLabel,
            quantity,
            amountPence: i.unitPence * quantity,
            postagePence: null,
            orderTotalPence: null,
            refundedPence: null,
            attendee: i.attendeeName ?? '',
            dietary: i.dietary ?? '',
            child: i.childName ?? '',
            ageGroup: i.childAgeGroup ?? '',
          });
          if (i.quantity > refunded) rows.push(row(i.quantity - refunded, o.status));
          if (refunded > 0 && filter.includeRefunded !== false) rows.push(row(refunded, 'refunded'));
        }
        if (!filter.productId && rows.length) {
          const first = rows.find((r) => r.status !== 'refunded') ?? rows[0]!;
          Object.assign(first, { postagePence: o.postagePence, orderTotalPence: o.totalPence, refundedPence: refundedPenceOf(o) });
        }
        return rows;
      });
  }

  /**
   * Sales are what the club kept (paid less refunds); Refunded is what went back. With a product
   * chosen, only its units count (postage belongs to no product).
   */
  totals(filter: Omit<ReportFilter, 'includeRefunded'> = {}): {
    orders: number;
    salesPence: number;
    refundedPence: number;
    byProduct: { product: string; quantity: number; salesPence: number }[];
    byMonth: { month: string; orders: number; salesPence: number }[];
  } {
    const lines = (o: ShopOrder) => o.items.filter((i) => ShopReport.matches(i, filter.productId));
    const kept = (o: ShopOrder) =>
      filter.productId ? lines(o).reduce((n, i) => n + i.unitPence * (i.quantity - refundedUnits(o, i)), 0) : o.totalPence - refundedPenceOf(o);
    const refunded = (o: ShopOrder) => (filter.productId ? lines(o).reduce((n, i) => n + i.unitPence * refundedUnits(o, i), 0) : refundedPenceOf(o));
    const inRange = this.orders.filter((o) => this.inRange(o, filter) && lines(o).length > 0);
    // An order counts while something of it (of the chosen product) was kept.
    const counted = inRange.filter((o) => lines(o).some((i) => i.quantity > refundedUnits(o, i)));
    const byProduct = new Map<string, { quantity: number; salesPence: number }>();
    const byMonth = new Map<string, { orders: number; salesPence: number }>();
    for (const o of counted) {
      const month = ukDay(o.createdAt).slice(0, 7);
      const m = byMonth.get(month) ?? { orders: 0, salesPence: 0 };
      m.orders++;
      m.salesPence += kept(o);
      byMonth.set(month, m);
      for (const i of lines(o)) {
        const units = i.quantity - refundedUnits(o, i);
        if (!units) continue;
        const p = byProduct.get(i.productName) ?? { quantity: 0, salesPence: 0 };
        p.quantity += units;
        p.salesPence += i.unitPence * units;
        byProduct.set(i.productName, p);
      }
    }
    return {
      orders: counted.length,
      salesPence: inRange.reduce((n, o) => n + kept(o), 0),
      refundedPence: inRange.reduce((n, o) => n + refunded(o), 0),
      byProduct: [...byProduct.entries()].map(([product, v]) => ({ product, ...v })).sort((a, b) => b.salesPence - a.salesPence),
      byMonth: [...byMonth.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, v]) => ({ month, ...v })),
    };
  }

  csv(rows: ReportRow[]): string {
    const money = (p: number | null) => (p === null ? '' : (p / 100).toFixed(2));
    const esc = (v: string | number) => {
      let s = String(v);
      // A cell starting with = + - or @ is a formula to Excel; buyers type these fields, so make them plain text.
      // Plain numbers (amounts, +44 phone numbers) are safe and left alone.
      if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s.]+$/.test(s)) s = `'${s}`;
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const head = ['Order', 'Date', 'Status', 'Buyer', 'Email', 'Mobile', 'Product', 'Option', 'Qty', 'Amount', 'Postage', 'Order total', 'Refunded', 'Ticket name', 'Dietary', 'Child', 'Age group'];
    const body = rows.map((r) =>
      [r.order, r.date, r.status, r.buyer, r.email, r.phone, r.product, r.option, r.quantity, money(r.amountPence), money(r.postagePence), money(r.orderTotalPence), money(r.refundedPence), r.attendee, r.dietary, r.child, r.ageGroup].map(esc).join(','),
    );
    // The BOM tells Excel the file is UTF-8, so fadas show properly.
    return '\uFEFF' + [head.join(','), ...body].join('\n') + '\n';
  }
}
