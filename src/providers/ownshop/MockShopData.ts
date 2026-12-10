import { stripeFee, type ShopItem, type ShopOrder, type ShopSettings, type ShopState } from '../../domain/ownshop/OwnShop';

/**
 * Example products and orders for the own-shop prototype (/shop-prototype/). Products, prices,
 * stock and buyers are made up; the real shop's come from the committee.
 */

export const SETTINGS: ShopSettings = { postagePence: 350, feeRate: 0.015, feeFixedPence: 20 };

const sized = (labels: string[], stock: number[]) => labels.map((label, i) => ({ label, stock: stock[i] ?? 0 }));

export function exampleItems(): ShopItem[] {
  return [
    {
      id: 'club-jersey',
      name: 'Club Jersey',
      category: 'Club kit',
      description: 'Blue and sky club jersey with the crest.',
      pricePence: 3420,
      sizes: sized(['Age 9-10', 'Age 11-12', 'Small', 'Medium', 'Large', 'XL'], [4, 6, 8, 10, 7, 2]),
      stock: 0,
      hidden: false,
    },
    {
      id: 'training-top',
      name: 'Training Half-Zip',
      category: 'Club kit',
      description: 'Navy half-zip training top.',
      pricePence: 3000,
      sizes: sized(['Age 9-10', 'Age 11-12', 'Small', 'Medium', 'Large'], [3, 0, 5, 6, 4]),
      stock: 0,
      hidden: false,
    },
    {
      id: 'club-socks',
      name: 'Club Socks',
      category: 'Club kit',
      description: 'Sky blue match socks.',
      pricePence: 800,
      sizes: sized(['Junior', 'Adult'], [20, 25]),
      stock: 0,
      hidden: false,
    },
    { id: 'club-calendar', name: 'Club Calendar 2027', category: 'Fundraising', description: 'Twelve months of club photos.', pricePence: 800, sizes: [], stock: 60, hidden: false },
    { id: 'christmas-social', name: 'Christmas Social ticket', category: 'Events', description: 'One adult ticket.', pricePence: 1500, sizes: [], stock: 80, hidden: false },
    { id: 'g4mo-fee', name: 'G4MO Entry Fee', category: 'Memberships and fees', description: 'Gaelic for Mothers and Others season fee.', pricePence: 6000, sizes: [], stock: 40, hidden: false },
  ];
}

export function emptyShop(): ShopState {
  return { settings: SETTINGS, items: exampleItems(), basket: [], orders: [], nextOrderNumber: 1001 };
}

const BUYERS = ['Aoife K', 'Brendan M', 'Ciarán D', 'Deirdre O', 'Eoin F', 'Fionnuala R', 'Gearóid T', 'Hannah B', 'Íde C', 'Jamie W', 'Kevin L', 'Laoise N'];

/** Repeatable "random" numbers, so the example orders are the same every time. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Three months of example orders (September to November 2026), already taken from stock, so the
 * reports have something to show. A few are refunded, packed or collected.
 */
export function shopWithExampleOrders(): ShopState {
  const state = emptyShop();
  const random = seeded(2026);
  const pick = <T>(xs: T[]) => xs[Math.floor(random() * xs.length)]!;
  const orders: ShopOrder[] = [];
  const start = Date.UTC(2026, 8, 1);
  const end = Date.UTC(2026, 11, 1);
  for (let n = 0; n < 48; n++) {
    const when = new Date(start + random() * (end - start));
    const lineCount = random() < 0.7 ? 1 : 2;
    const lines: ShopOrder['lines'] = [];
    for (let i = 0; i < lineCount; i++) {
      const item = pick(state.items);
      const size = item.sizes.length ? pick(item.sizes.filter((s) => s.stock > 0)).label : '';
      if (lines.some((l) => l.itemId === item.id && l.size === size)) continue;
      lines.push({ itemId: item.id, name: item.name, size, qty: random() < 0.85 ? 1 : 2, unitPence: item.pricePence });
    }
    const delivery: ShopOrder['delivery'] = random() < 0.75 ? 'collect' : 'post';
    const postagePence = delivery === 'post' ? state.settings.postagePence : 0;
    const totalPence = lines.reduce((s, l) => s + l.qty * l.unitPence, 0) + postagePence;
    const buyer = pick(BUYERS);
    orders.push({
      id: '',
      createdAt: when.toISOString(),
      name: buyer,
      email: `${buyer.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(' ', '.')}@example.com`,
      delivery,
      lines,
      postagePence,
      totalPence,
      feePence: stripeFee(totalPence, state.settings),
      cardLast4: '4242',
      status: 'paid',
    });
  }
  orders.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  orders.forEach((o, i) => {
    o.id = `SP-${1001 + i}`;
    // Older orders are done; a few refunds; the newest still to pack.
    o.status = i === 6 || i === 29 ? 'refunded' : i < orders.length - 5 ? (o.delivery === 'post' ? 'posted' : 'collected') : i < orders.length - 2 ? 'packed' : 'paid';
    if (o.status !== 'refunded') {
      for (const l of o.lines) {
        const item = state.items.find((x) => x.id === l.itemId)!;
        if (item.sizes.length) item.sizes.find((s) => s.label === l.size)!.stock = Math.max(0, item.sizes.find((s) => s.label === l.size)!.stock - l.qty);
        else item.stock = Math.max(0, item.stock - l.qty);
      }
    }
  });
  state.orders = orders.reverse();
  state.nextOrderNumber = 1001 + orders.length;
  return state;
}
