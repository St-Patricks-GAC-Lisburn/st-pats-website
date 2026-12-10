import { describe, expect, it } from 'vitest';
import { OwnShopService } from '../../src/services/OwnShopService';
import { emptyShop, shopWithExampleOrders } from '../../src/providers/ownshop/MockShopData';

const now = new Date('2026-12-10T12:00:00Z');
const buyer = { name: 'Test Buyer', email: 'Buyer@Example.com', delivery: 'collect' as const, cardNumber: '4242 4242 4242 4242' };

describe('own shop: basket and stock', () => {
  it('needs a size for sized items and never adds more than is in stock', () => {
    const shop = new OwnShopService(emptyShop());
    expect(() => shop.addToBasket('club-jersey', '')).toThrow('Choose a size');
    expect(() => shop.addToBasket('training-top', 'Age 11-12')).toThrow('Sold out in Age 11-12');
    shop.addToBasket('club-jersey', 'XL');
    shop.addToBasket('club-jersey', 'XL');
    expect(() => shop.addToBasket('club-jersey', 'XL')).toThrow('Only 2 left in XL');
    expect(shop.basketCount()).toBe(2);
    expect(shop.subtotal()).toBe(6840);
  });

  it('adds postage only when posting', () => {
    const shop = new OwnShopService(emptyShop());
    expect(shop.postage('collect')).toBe(0);
    expect(shop.postage('post')).toBe(350);
  });
});

describe('own shop: checkout', () => {
  it('takes payment with the Stripe test card, takes the stock and records the order', () => {
    const shop = new OwnShopService(emptyShop());
    shop.addToBasket('club-jersey', 'Medium');
    shop.addToBasket('club-calendar', '', 2);
    const order = shop.checkout({ ...buyer, delivery: 'post' }, now);
    expect(order).toMatchObject({ id: 'SP-1001', email: 'buyer@example.com', postagePence: 350, totalPence: 3420 + 1600 + 350, cardLast4: '4242', status: 'paid' });
    // Stripe estimate: 1.5% + 20p.
    expect(order.feePence).toBe(Math.round(5370 * 0.015) + 20);
    expect(shop.stockOf('club-jersey', 'Medium')).toBe(9);
    expect(shop.stockOf('club-calendar')).toBe(58);
    expect(shop.state.basket).toEqual([]);
  });

  it('a declined card, a missing email or an empty basket takes nothing', () => {
    const shop = new OwnShopService(emptyShop());
    expect(() => shop.checkout(buyer, now)).toThrow('Your basket is empty.');
    shop.addToBasket('club-socks', 'Adult');
    expect(() => shop.checkout({ ...buyer, email: 'nope' }, now)).toThrow('valid email');
    expect(() => shop.checkout({ ...buyer, cardNumber: '4000 0000 0000 0002' }, now)).toThrow('declined');
    expect(() => shop.checkout({ ...buyer, cardNumber: '4000000000009995' }, now)).toThrow('insufficient funds');
    expect(() => shop.checkout({ ...buyer, cardNumber: '5555 5555 5555 4444' }, now)).toThrow('only takes Stripe test cards');
    expect(shop.state.orders).toEqual([]);
    expect(shop.stockOf('club-socks', 'Adult')).toBe(25);
  });

  it('stops the sale if the item sold out after it went in the basket', () => {
    const shop = new OwnShopService(emptyShop());
    shop.addToBasket('club-jersey', 'XL', 2);
    shop.setStock('club-jersey', 'XL', 1);
    expect(() => shop.checkout(buyer, now)).toThrow('has sold out since you added it');
  });
});

describe('own shop: running it', () => {
  it('moves an order from paid to packed to collected; a refund puts the stock back', () => {
    const shop = new OwnShopService(emptyShop());
    shop.addToBasket('club-jersey', 'Small');
    const order = shop.checkout(buyer, now);
    shop.setStatus(order.id, 'packed');
    shop.setStatus(order.id, 'collected');
    expect(order.status).toBe('collected');
    shop.refund(order.id);
    expect(order.status).toBe('refunded');
    expect(shop.stockOf('club-jersey', 'Small')).toBe(8);
    expect(() => shop.refund(order.id)).toThrow('Already refunded');
    expect(() => shop.setStatus(order.id, 'packed')).toThrow('refunded');
  });

  it('changes prices, stock and hides products', () => {
    const shop = new OwnShopService(emptyShop());
    shop.setPrice('club-calendar', 1000);
    shop.setStock('club-calendar', '', 5);
    shop.setHidden('g4mo-fee', true);
    expect(shop.item('club-calendar')).toMatchObject({ pricePence: 1000, stock: 5 });
    expect(shop.visibleItems().map((i) => i.id)).not.toContain('g4mo-fee');
    expect(() => shop.setStock('club-calendar', '', -1)).toThrow();
    expect(() => shop.setPrice('club-calendar', 0)).toThrow();
  });
});

describe('own shop: reports', () => {
  it('totals sales, fees and refunds, by month, product and size', () => {
    const shop = new OwnShopService(emptyShop());
    shop.addToBasket('club-jersey', 'Small');
    const a = shop.checkout(buyer, new Date('2026-10-05T10:00:00Z'));
    shop.addToBasket('club-calendar', '', 3);
    shop.checkout(buyer, new Date('2026-11-02T10:00:00Z'));
    shop.addToBasket('club-socks', 'Junior');
    const c = shop.checkout(buyer, new Date('2026-11-20T10:00:00Z'));
    shop.refund(c.id);
    const r = shop.report();
    expect(r).toMatchObject({ orders: 2, itemsSold: 4, grossPence: 3420 + 2400, refundedPence: 800 });
    expect(r.feesPence).toBe(a.feePence + shop.state.orders[1]!.feePence + c.feePence);
    expect(r.netPence).toBe(r.grossPence - r.feesPence);
    expect(r.byMonth).toEqual([
      { month: '2026-10', orders: 1, grossPence: 3420 },
      { month: '2026-11', orders: 1, grossPence: 2400 },
    ]);
    expect(r.bySize).toEqual([{ name: 'Club Jersey', size: 'Small', qty: 1 }]);
    expect(shop.report(new Date('2026-11-01T00:00:00Z'), new Date('2026-12-01T00:00:00Z')).grossPence).toBe(2400);
  });

  it('exports every order line as CSV for the accountant', () => {
    const shop = new OwnShopService(emptyShop());
    shop.addToBasket('club-jersey', 'Large');
    shop.addToBasket('club-socks', 'Adult');
    shop.checkout({ ...buyer, name: 'Smith, Jo' }, now);
    const csv = shop.ordersCsv().trim().split('\n');
    expect(csv[0]).toBe('Order,Date,Name,Email,Delivery,Status,Product,Size,Qty,Unit price,Line total,Postage,Order total,Stripe fee');
    expect(csv[1]).toBe('SP-1001,2026-12-10,"Smith, Jo",buyer@example.com,collect,paid,Club Jersey,Large,1,34.20,34.20,0.00,42.20,0.83');
    expect(csv[2]).toBe('SP-1001,2026-12-10,"Smith, Jo",buyer@example.com,collect,paid,Club Socks,Adult,1,8.00,8.00,,,');
  });

  it('the example orders: three months, a few refunds, never negative stock', () => {
    const state = shopWithExampleOrders();
    expect(state.orders).toHaveLength(48);
    expect(new Set(state.orders.map((o) => o.createdAt.slice(0, 7)))).toEqual(new Set(['2026-09', '2026-10', '2026-11']));
    expect(state.orders.filter((o) => o.status === 'refunded')).toHaveLength(2);
    expect(state.orders.filter((o) => o.status === 'paid').length).toBeGreaterThan(0);
    for (const item of state.items) {
      expect(item.stock).toBeGreaterThanOrEqual(0);
      for (const s of item.sizes) expect(s.stock).toBeGreaterThanOrEqual(0);
    }
  });
});
