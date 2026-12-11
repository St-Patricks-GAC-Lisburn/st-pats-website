import { describe, expect, it } from 'vitest';
import type { ShopOrder, ShopOrderItem } from '../../src/domain/shop/ClubShop';
import { ShopReport } from '../../src/services/ShopReport';

/** Audit of ShopReport (reports, figures, CSV) with a large generated dataset and edge cases. */

function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, ''); // the BOM Excel needs
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(field), (field = '');
    else if (c === '\n') row.push(field), rows.push(row), (row = []), (field = '');
    else field += c;
  }
  return rows;
}
const pence = (s: string) => (s.trim() ? Math.round(Number(s) * 100) : 0);

const item = (p: Partial<ShopOrderItem>): ShopOrderItem => ({
  productId: 'p1', productName: 'Product', variantLabel: 'Option', kind: 'item', unitPence: 1000, quantity: 1,
  attendeeName: null, dietary: null, childName: null, childAgeGroup: null, ...p,
});
const order = (n: number, p: Partial<ShopOrder>): ShopOrder => {
  const items = p.items ?? [item({})];
  const postage = p.postagePence ?? 0;
  return {
    id: `o${n}`, number: n, email: `b${n}@example.com`, fullName: `Buyer ${n}`, phone: null, delivery: postage ? 'post' : 'collect',
    status: 'paid', createdAt: '2027-01-15T12:00:00Z', ...p, postagePence: postage,
    items, totalPence: p.totalPence ?? items.reduce((s, i) => s + i.unitPence * i.quantity, 0) + postage,
  };
};

// A seeded random dataset: 600 orders, 6 products (one deleted), postage, refunds, 14 months.
function dataset(): ShopOrder[] {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const products = [
    { id: 'jersey', name: 'Club Jersey', kind: 'item' as const, opts: [['Small', 3420], ['XL', 3620]] as const },
    { id: 'socks', name: 'Club Socks', kind: 'item' as const, opts: [['One size', 899]] as const },
    { id: 'gala', name: 'Gala Dinner', kind: 'ticket' as const, opts: [['Adult', 4500], ['Under 18', 2000]] as const },
    { id: 'camp', name: 'Easter Camp', kind: 'ticket' as const, opts: [['Camp place', 2500]] as const },
    { id: 'lms', name: 'Last Man Standing', kind: 'ticket' as const, opts: [['Entry', 1000]] as const },
    { id: null, name: 'Old Raffle', kind: 'ticket' as const, opts: [['Ticket', 500]] as const },
  ];
  return Array.from({ length: 600 }, (_, k) => {
    const lines = 1 + Math.floor(rnd() * 4);
    const items = Array.from({ length: lines }, () => {
      const p = products[Math.floor(rnd() * products.length)]!;
      const [label, price] = p.opts[Math.floor(rnd() * p.opts.length)]!;
      return item({ productId: p.id, productName: p.name, kind: p.kind, variantLabel: label, unitPence: price, quantity: p.kind === 'ticket' ? 1 : 1 + Math.floor(rnd() * 3) });
    });
    const kit = items.some((i) => i.kind === 'item');
    const month = Math.floor(rnd() * 14);
    const date = new Date(Date.UTC(2026, month, 1 + Math.floor(rnd() * 28), Math.floor(rnd() * 24), 0));
    return order(5000 + k, { items, postagePence: kit && rnd() < 0.4 ? 350 : 0, status: rnd() < 0.1 ? 'refunded' : rnd() < 0.5 ? 'paid' : 'fulfilled', createdAt: date.toISOString() });
  });
}

describe('audit: figures tally across 600 orders', () => {
  const orders = dataset();
  const report = new ShopReport(orders);
  const paid = orders.filter((o) => o.status !== 'refunded');
  const expectedSales = paid.reduce((s, o) => s + o.totalPence, 0);
  const expectedRefunded = orders.filter((o) => o.status === 'refunded').reduce((s, o) => s + o.totalPence, 0);
  const t = report.totals();

  it('Sales, Orders and Refunded tiles match an independent sum', () => {
    expect(t.salesPence).toBe(expectedSales);
    expect(t.orders).toBe(paid.length);
    expect(t.refundedPence).toBe(expectedRefunded);
  });

  it('By month adds up to Sales and Orders; By product adds up to Sales less postage', () => {
    expect(t.byMonth.reduce((s, m) => s + m.salesPence, 0)).toBe(expectedSales);
    expect(t.byMonth.reduce((s, m) => s + m.orders, 0)).toBe(paid.length);
    const postage = paid.reduce((s, o) => s + o.postagePence, 0);
    expect(t.byProduct.reduce((s, p) => s + p.salesPence, 0)).toBe(expectedSales - postage);
    expect(t.byProduct.reduce((s, p) => s + p.quantity, 0)).toBe(paid.flatMap((o) => o.items).reduce((s, i) => s + i.quantity, 0));
    expect(t.byMonth.map((m) => m.month)).toEqual([...t.byMonth.map((m) => m.month)].sort());
  });

  it('every product (including the deleted one) filtered separately adds up to all lines', () => {
    const choices = report.productChoices([
      { id: 'jersey', name: 'Club Jersey' }, { id: 'socks', name: 'Club Socks' }, { id: 'gala', name: 'Gala Dinner' }, { id: 'camp', name: 'Easter Camp' }, { id: 'lms', name: 'Last Man Standing' },
    ]);
    expect(choices.at(-1)).toEqual({ value: 'name:Old Raffle', label: 'Old Raffle (removed)' });
    const perProduct = choices.reduce((s, c) => s + report.totals({ productId: c.value }).salesPence, 0);
    const postage = paid.reduce((s, o) => s + o.postagePence, 0);
    expect(perProduct).toBe(expectedSales - postage);
    const refundedPer = choices.reduce((s, c) => s + report.totals({ productId: c.value }).refundedPence, 0);
    expect(refundedPer).toBe(expectedRefunded - orders.filter((o) => o.status === 'refunded').reduce((s, o) => s + o.postagePence, 0));
  });

  it('CSV (refunds excluded) tallies: Amount + Postage = Order total = Sales; one row per line; distinct orders = Orders', () => {
    const [head, ...lines] = parseCsv(report.csv(report.rows({ includeRefunded: false })));
    const col = (n: string) => head!.indexOf(n);
    const sum = (n: string) => lines.reduce((s, l) => s + pence(l[col(n)]!), 0);
    expect(lines).toHaveLength(paid.flatMap((o) => o.items).length);
    expect(sum('Amount') + sum('Postage')).toBe(expectedSales);
    expect(sum('Order total')).toBe(expectedSales);
    expect(new Set(lines.map((l) => l[col('Order')])).size).toBe(paid.length);
    for (const l of lines) for (const c of ['Amount', 'Postage', 'Order total']) if (l[col(c)]) expect(l[col(c)]).toMatch(/^\d+\.\d\d$/);
  });

  it('CSV with refunds included: Order total minus refunded totals = Sales', () => {
    const [head, ...lines] = parseCsv(report.csv(report.rows({ includeRefunded: true })));
    const col = (n: string) => head!.indexOf(n);
    const total = lines.reduce((s, l) => s + pence(l[col('Order total')]!), 0);
    const refunded = lines.filter((l) => l[col('Status')] === 'refunded').reduce((s, l) => s + pence(l[col('Order total')]!), 0);
    expect(total - refunded).toBe(expectedSales);
    expect(refunded).toBe(expectedRefunded);
  });

  it('date filters are inclusive at both ends; From after To gives nothing', () => {
    const inJan = orders.filter((o) => o.createdAt.slice(0, 10) >= '2026-01-01' && o.createdAt.slice(0, 10) <= '2026-01-31' && o.status !== 'refunded');
    expect(report.totals({ from: '2026-01-01', to: '2026-01-31' }).orders).toBe(inJan.length);
    const oneDay = orders[0]!.createdAt.slice(0, 10);
    expect(report.rows({ from: oneDay, to: oneDay }).some((r) => r.order === 'SP-5000')).toBe(true);
    expect(report.rows({ from: '2027-12-01', to: '2026-01-01' })).toHaveLength(0);
    expect(report.totals({ from: '2027-12-01', to: '2026-01-01' })).toMatchObject({ orders: 0, salesPence: 0 });
  });
});

describe('audit: edge cases', () => {
  it('postage is not counted against a product when one is chosen', () => {
    const r = new ShopReport([order(1, { postagePence: 350, items: [item({ productId: 'j', productName: 'Jersey', unitPence: 3000 }), item({ productId: 's', productName: 'Socks', unitPence: 900 })] })]);
    expect(r.totals({ productId: 'j' }).salesPence).toBe(3000);
    expect(r.totals({ productId: 's' }).salesPence).toBe(900);
    expect(r.totals().salesPence).toBe(4250);
    expect(r.totals({ productId: 'j' }).byMonth[0]!.salesPence).toBe(3000);
  });

  it('a removed product and a current one with the same name stay separate in the filter', () => {
    const r = new ShopReport([
      order(1, { items: [item({ productId: null, productName: 'Gala Dinner', unitPence: 4000 })] }),
      order(2, { items: [item({ productId: 'g2', productName: 'Gala Dinner', unitPence: 5000 })] }),
    ]);
    const c = r.productChoices([{ id: 'g2', name: 'Gala Dinner' }]);
    expect(c.map((x) => x.label)).toEqual(['Gala Dinner', 'Gala Dinner (removed)']);
    expect(r.totals({ productId: 'name:Gala Dinner' }).salesPence).toBe(4000);
    expect(r.totals({ productId: 'g2' }).salesPence).toBe(5000);
  });

  it('CSV escapes commas, quotes and newlines and keeps fadas', () => {
    const r = new ShopReport([order(1, { fullName: 'Ó Néill, "Seán"', items: [item({ dietary: 'No nuts,\nno dairy', attendeeName: 'Aoife Ní Bhriain' })] })]);
    const [, line] = parseCsv(r.csv(r.rows()));
    expect(line![3]).toBe('Ó Néill, "Seán"');
    expect(line).toContain('No nuts,\nno dairy');
    expect(line).toContain('Aoife Ní Bhriain');
  });

  // Was a bug (fixed): no UTF-8 byte order mark, so Excel on Windows opens "Ó Néill" as "Ã“ NÃ©ill" (fadas are common in club names).
  it('CSV starts with a UTF-8 BOM so Excel shows fadas correctly', () => {
    const r = new ShopReport([order(1, { fullName: 'Seán Ó Néill' })]);
    expect(r.csv(r.rows()).startsWith('\uFEFF')).toBe(true);
  });

  // Was a bug (fixed): spreadsheet formula injection. A buyer can type a name like =HYPERLINK(...) at checkout; it lands raw in the CSV and Excel runs it.
  it('CSV neutralises cells that start with = + - @', () => {
    const r = new ShopReport([order(1, { fullName: '=HYPERLINK("http://evil.example","Click")', items: [item({ attendeeName: '+44 trick', dietary: '@SUM(1)' })] })]);
    const [, line] = parseCsv(r.csv(r.rows()));
    for (const cell of line!) expect(cell).not.toMatch(/^[=+\-@]/);
  });

  // Was a bug (fixed): reports use the UTC date (createdAt.slice(0,10)) but the Orders tab shows UK local time. In summer (BST)
  // an order at 23:30 UTC on 30 June is 00:30 on 1 July in Lisburn: Orders says 1 Jul, Reports put it in June.
  it('an order at 00:30 UK time on 1 July (BST) counts in July', () => {
    const r = new ShopReport([order(1, { createdAt: '2027-06-30T23:30:00Z' })]);
    expect(r.rows()[0]!.date).toBe('2027-07-01');
    expect(r.totals().byMonth[0]!.month).toBe('2027-07');
    expect(r.rows({ from: '2027-07-01', to: '2027-07-31' })).toHaveLength(1);
  });

  it('in winter (GMT) UTC and UK dates agree', () => {
    const r = new ShopReport([order(1, { createdAt: '2027-01-31T23:30:00Z' })]);
    expect(r.totals().byMonth[0]!.month).toBe('2027-01');
  });
});
