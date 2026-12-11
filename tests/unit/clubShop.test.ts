import { describe, expect, it } from 'vitest';
import { Basket, checkoutProblems, needsPacking, orderStatusText, paginate, priceOf, salesClosed, soldOut, type ShopOrder, type ShopProduct } from '../../src/domain/shop/ClubShop';
import { ShopReport } from '../../src/services/ShopReport';

const jersey: ShopProduct = {
  id: 'p-jersey', slug: 'jersey', name: 'Club Jersey', description: '', kind: 'item', pricePence: 3420, active: true,
  imageUrl: null, eventStartsAt: null, venue: null, salesCloseAt: null, asksAttendeeName: false, asksDietary: false, asksChild: false, categories: [],
  variants: [
    { id: 'v-m', label: 'Medium', pricePence: null, stock: 3, sort: 1 },
    { id: 'v-l', label: 'Large', pricePence: null, stock: 0, sort: 2 },
    { id: 'v-kid', label: 'Age 9-10', pricePence: 3000, stock: null, sort: 0 },
  ],
};
const gala: ShopProduct = {
  ...jersey, id: 'p-gala', slug: 'gala', name: 'Gala Dinner', kind: 'ticket', pricePence: 4500,
  salesCloseAt: '2027-03-01T00:00:00Z', asksAttendeeName: true, asksDietary: true,
  variants: [{ id: 'v-gala', label: 'Adult ticket', pricePence: null, stock: 100, sort: 1 }],
};
const camp: ShopProduct = {
  ...gala, id: 'p-camp', slug: 'camp', name: 'Easter Camp', pricePence: 2500, asksAttendeeName: false, asksDietary: false, asksChild: true,
  variants: [{ id: 'v-camp', label: 'Camp place', pricePence: null, stock: 40, sort: 1 }],
};
const catalogue = [jersey, gala, camp];

describe('club shop products', () => {
  it('prices, sold out and sales closed', () => {
    expect(priceOf(jersey, jersey.variants[0]!)).toBe(3420);
    expect(priceOf(jersey, jersey.variants[2]!)).toBe(3000);
    expect(soldOut(jersey.variants[1]!)).toBe(true);
    expect(soldOut(jersey.variants[2]!)).toBe(false);
    expect(salesClosed(gala, new Date('2027-02-28T23:00:00Z'))).toBe(false);
    expect(salesClosed(gala, new Date('2027-03-01T00:01:00Z'))).toBe(true);
  });
});

describe('basket', () => {
  it('adds kit and tickets, merges kit of the same size, one set of details per ticket', () => {
    const b = new Basket();
    b.add(jersey, 'v-m', 1);
    b.add(jersey, 'v-m', 1);
    b.add(gala, 'v-gala', 2);
    expect(b.lines).toEqual([
      { productId: 'p-jersey', variantId: 'v-m', quantity: 2, tickets: [] },
      { productId: 'p-gala', variantId: 'v-gala', quantity: 2, tickets: [{}, {}] },
    ]);
    expect(b.count()).toBe(4);
  });

  it('never more than is left, and not sold out', () => {
    const b = new Basket();
    expect(() => b.add(jersey, 'v-l', 1)).toThrow('Sold out: Club Jersey (Large)');
    b.add(jersey, 'v-m', 3);
    expect(() => b.add(jersey, 'v-m', 1)).toThrow('Only 3 left: Club Jersey (Medium)');
  });

  it('totals, with postage only when posting kit', () => {
    const b = new Basket();
    b.add(jersey, 'v-m', 1);
    b.add(gala, 'v-gala', 1);
    expect(b.totals(catalogue, 'collect', 350)).toEqual({ subtotal: 3420 + 4500, postage: 0, total: 7920 });
    expect(b.totals(catalogue, 'post', 350)).toEqual({ subtotal: 7920, postage: 350, total: 8270 });
    const tickets = new Basket();
    tickets.add(camp, 'v-camp', 1);
    expect(tickets.totals(catalogue, 'post', 350).postage).toBe(0);
  });

  it('keeps its contents in storage between pages', () => {
    const b = new Basket();
    b.add(gala, 'v-gala', 1);
    b.setTicket(1, 0, { attendeeName: 'Ann' });
    expect(Basket.fromJSON(b.toJSON()).lines).toEqual(b.lines);
    b.remove(0);
    expect(b.lines).toEqual([]);
  });
});

describe('checkout checks', () => {
  const buyer = { fullName: 'Ann Buyer', email: 'ann@example.com', phone: '' };

  it('needs a name and an email; mobile is optional', () => {
    const b = new Basket();
    b.add(jersey, 'v-m', 1);
    expect(checkoutProblems(b, catalogue, buyer)).toEqual([]);
    expect(checkoutProblems(b, catalogue, { ...buyer, fullName: ' ' })).toEqual(['Enter your name.']);
    expect(checkoutProblems(b, catalogue, { ...buyer, email: 'ann' })).toEqual(['Enter an email address for your receipt.']);
    expect(checkoutProblems(b, catalogue, { ...buyer, phone: 'call me' })).toEqual(['Enter a mobile number (digits only), or leave it blank.']);
    expect(checkoutProblems(b, catalogue, { ...buyer, phone: '07700 900123' })).toEqual([]);
    expect(checkoutProblems(new Basket(), catalogue, buyer)).toEqual(['Your basket is empty.']);
  });

  it('needs a name for each gala ticket, and the child for each camp place', () => {
    const b = new Basket();
    b.add(gala, 'v-gala', 2);
    b.add(camp, 'v-camp', 1);
    b.setTicket(0, 0, { attendeeName: 'Ann', dietary: 'Vegetarian' });
    b.setTicket(1, 0, { childName: 'Óisín' });
    expect(checkoutProblems(b, catalogue, buyer)).toEqual([
      'Enter a name for each ticket: Gala Dinner.',
      "Enter the child's name and age group for each place: Easter Camp.",
    ]);
    b.setTicket(0, 1, { attendeeName: 'Bob' });
    b.setTicket(1, 0, { childName: 'Óisín', childAgeGroup: 'U10' });
    expect(checkoutProblems(b, catalogue, buyer)).toEqual([]);
  });
});

describe('reports', () => {
  const orders: ShopOrder[] = [
    {
      id: 'o1', number: 1001, email: 'ann@example.com', fullName: 'Ann Buyer', phone: '07700 900123', delivery: 'collect', postagePence: 0,
      totalPence: 9000, status: 'paid', createdAt: '2027-01-10T10:00:00Z',
      items: [
        { productId: 'p-gala', productName: 'Gala Dinner', variantLabel: 'Adult ticket', kind: 'ticket', unitPence: 4500, quantity: 1, attendeeName: 'Ann', dietary: 'Vegetarian', childName: null, childAgeGroup: null },
        { productId: 'p-gala', productName: 'Gala Dinner', variantLabel: 'Adult ticket', kind: 'ticket', unitPence: 4500, quantity: 1, attendeeName: 'Bob, Jr', dietary: null, childName: null, childAgeGroup: null },
      ],
    },
    {
      id: 'o2', number: 1002, email: 'cat@example.com', fullName: 'Cat Parent', phone: null, delivery: 'post', postagePence: 350,
      totalPence: 3770, status: 'refunded', createdAt: '2027-02-02T10:00:00Z',
      items: [{ productId: 'p-jersey', productName: 'Club Jersey', variantLabel: 'Medium', kind: 'item', unitPence: 3420, quantity: 1, attendeeName: null, dietary: null, childName: null, childAgeGroup: null }],
    },
    {
      id: 'o3', number: 1003, email: 'dan@example.com', fullName: 'Dan Dad', phone: null, delivery: 'collect', postagePence: 0,
      totalPence: 2500, status: 'paid', createdAt: '2027-02-05T10:00:00Z',
      items: [{ productId: 'p-camp', productName: 'Easter Camp', variantLabel: 'Camp place', kind: 'ticket', unitPence: 2500, quantity: 1, attendeeName: null, dietary: null, childName: 'Óisín', childAgeGroup: 'U10' }],
    },
  ];
  const report = new ShopReport(orders);

  it('lists who bought what, one row per item or ticket, with their details', () => {
    const rows = report.rows({ productId: 'p-gala' });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ order: 'SP-1001', buyer: 'Ann Buyer', email: 'ann@example.com', phone: '07700 900123', product: 'Gala Dinner', attendee: 'Ann', dietary: 'Vegetarian', amountPence: 4500 });
    expect(report.rows({ from: '2027-02-01', to: '2027-02-28' }).map((r) => r.order)).toEqual(['SP-1002', 'SP-1003']);
    expect(report.rows({ includeRefunded: false }).map((r) => r.order)).toEqual(['SP-1001', 'SP-1001', 'SP-1003']);
  });

  it('totals by product and by month, leaving out refunds', () => {
    expect(report.totals()).toEqual({
      orders: 2,
      salesPence: 9000 + 2500,
      refundedPence: 3770,
      byProduct: [
        { product: 'Gala Dinner', quantity: 2, salesPence: 9000 },
        { product: 'Easter Camp', quantity: 1, salesPence: 2500 },
      ],
      byMonth: [
        { month: '2027-01', orders: 1, salesPence: 9000 },
        { month: '2027-02', orders: 1, salesPence: 2500 },
      ],
    });
  });

  it('filtered by a product, counts only that product', () => {
    expect(report.totals({ productId: 'p-camp' })).toMatchObject({ orders: 1, salesPence: 2500, refundedPence: 0 });
  });

  it('downloads as CSV for the treasurer', () => {
    const csv = report.csv(report.rows()).trim().split('\n');
    expect(csv[0]).toBe('Order,Date,Status,Buyer,Email,Mobile,Product,Option,Qty,Amount,Postage,Order total,Ticket name,Dietary,Child,Age group');
    // Postage and the order total go on the order's first line only, so the columns add up.
    expect(csv[1]).toBe('SP-1001,2027-01-10,paid,Ann Buyer,ann@example.com,07700 900123,Gala Dinner,Adult ticket,1,45.00,0.00,90.00,Ann,Vegetarian,,');
    expect(csv[2]).toBe('SP-1001,2027-01-10,paid,Ann Buyer,ann@example.com,07700 900123,Gala Dinner,Adult ticket,1,45.00,,,"Bob, Jr",,,');
    // With one product chosen, postage isn't that product's, so those columns stay blank.
    expect(report.csv(report.rows({ productId: 'p-gala' })).split('\n')[1]).toContain(',45.00,,,Ann,');
  });
  it('the spreadsheet tallies: line amounts plus postage equal the order totals, refunds left out', () => {
    const rows = report.rows({ includeRefunded: false });
    const lines = rows.reduce((n, r) => n + r.amountPence, 0);
    const postage = rows.reduce((n, r) => n + (r.postagePence ?? 0), 0);
    expect(lines + postage).toBe(report.totals().salesPence);
    expect(rows.reduce((n, r) => n + (r.orderTotalPence ?? 0), 0)).toBe(report.totals().salesPence);
  });

  it('removed products still report: filter by the name kept on each order', () => {
    const removed: ShopOrder[] = [{ ...orders[2]!, items: [{ ...orders[2]!.items[0]!, productId: null }] }];
    const r = new ShopReport(removed);
    expect(r.productChoices([])).toEqual([{ value: 'name:Easter Camp', label: 'Easter Camp (removed)' }]);
    expect(r.rows({ productId: 'name:Easter Camp' })).toHaveLength(1);
    expect(r.totals({ productId: 'name:Easter Camp' })).toMatchObject({ orders: 1, salesPence: 2500 });
  });
});

describe('admin lists', () => {
  const items = Array.from({ length: 45 }, (_, i) => i + 1);

  it('shows 10, 20, 50 or 100 a page', () => {
    expect(paginate(items, 1, 20)).toEqual({ items: items.slice(0, 20), page: 1, pages: 3, from: 1, to: 20, total: 45 });
    expect(paginate(items, 3, 20)).toMatchObject({ page: 3, from: 41, to: 45, items: [41, 42, 43, 44, 45] });
    expect(paginate(items, 9, 20)).toMatchObject({ page: 3 }); // past the end: the last page
    expect(paginate(items, 1, 100)).toMatchObject({ pages: 1, from: 1, to: 45 });
    expect(paginate([], 1, 10)).toEqual({ items: [], page: 1, pages: 1, from: 0, to: 0, total: 0 });
  });

  it('describes orders: kit to pack, tickets confirmed, refunds cancel entries', () => {
    const base = { id: 'x', number: 1, email: 'a@example.com', fullName: 'A', phone: null, delivery: 'collect' as const, postagePence: 0, totalPence: 1000, createdAt: '2027-01-01T10:00:00Z' };
    const ticket = { productId: 'p', productName: 'LMS', variantLabel: 'Entry', kind: 'ticket' as const, unitPence: 1000, quantity: 1, attendeeName: 'Ann', dietary: null, childName: null, childAgeGroup: null };
    const kit = { ...ticket, kind: 'item' as const, productName: 'Jersey', attendeeName: null };
    expect(orderStatusText({ ...base, status: 'paid', items: [ticket] })).toBe('Confirmed');
    expect(orderStatusText({ ...base, status: 'refunded', items: [ticket] })).toBe('Refunded – entry cancelled');
    expect(orderStatusText({ ...base, status: 'paid', items: [kit, ticket] })).toBe('Paid: to do');
    expect(orderStatusText({ ...base, status: 'refunded', items: [kit] })).toBe('Refunded');
    expect(needsPacking({ ...base, status: 'paid', items: [ticket] })).toBe(false);
    expect(needsPacking({ ...base, status: 'paid', items: [kit] })).toBe(true);
  });
});

describe('basket safety (shop audit)', () => {
  it('no more than 20 of one option, even when added in goes', () => {
    const b = new Basket();
    b.add(jersey, 'v-kid', 15);
    expect(() => b.add(jersey, 'v-kid', 10)).toThrow('You can buy up to 20 of each: Club Jersey (Age 9-10).');
    expect(b.count()).toBe(15);
    b.add(jersey, 'v-kid', 5);
    expect(b.count()).toBe(20);
    const t = new Basket();
    t.add(gala, 'v-gala', 12);
    expect(() => t.add(gala, 'v-gala', 9)).toThrow('You can buy up to 20 of each');
  });

  it('tidy drops lines for products or options no longer on sale, and says which', () => {
    const b = new Basket();
    b.add(jersey, 'v-m', 1);
    b.add(jersey, 'v-kid', 1);
    b.add(gala, 'v-gala', 1);
    const withoutMedium = { ...jersey, variants: jersey.variants.filter((v) => v.id !== 'v-m') };
    const hiddenGala = { ...gala, active: false };
    expect(b.tidy([withoutMedium, hiddenGala, camp])).toEqual(['Club Jersey (an option no longer sold)', 'Gala Dinner (Adult ticket)']);
    expect(b.lines.map((l) => l.variantId)).toEqual(['v-kid']);
    expect(b.totals([withoutMedium], 'collect', 350).total).toBe(3000);
    // A product gone from the catalogue altogether is named from the copy the buyer saw.
    const c = new Basket();
    c.add(camp, 'v-camp', 1);
    expect(c.tidy([], catalogue)).toEqual(['Easter Camp (Camp place)']);
    expect(new Basket().tidy([])).toEqual([]);
  });
});
