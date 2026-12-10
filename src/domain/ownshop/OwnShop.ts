/**
 * The club's own shop (prototype; docs/ROADMAP.md option D): products with sizes and stock, a
 * basket, orders paid through Stripe, and reports for the treasurer. Money is in pence.
 */

export interface ShopSize {
  label: string;
  stock: number;
}

export interface ShopItem {
  id: string;
  name: string;
  category: string;
  description: string;
  pricePence: number;
  /** Sizes with their own stock; empty for an item with no sizes (then `stock` applies). */
  sizes: ShopSize[];
  stock: number;
  hidden: boolean;
}

export interface BasketLine {
  itemId: string;
  /** Size label, or "" for an item with no sizes. */
  size: string;
  qty: number;
}

export type Delivery = 'collect' | 'post';

export type OrderStatus = 'paid' | 'packed' | 'collected' | 'posted' | 'refunded';

export interface OrderLine {
  itemId: string;
  name: string;
  size: string;
  qty: number;
  unitPence: number;
}

export interface ShopOrder {
  id: string;
  createdAt: string;
  name: string;
  email: string;
  delivery: Delivery;
  lines: OrderLine[];
  postagePence: number;
  totalPence: number;
  /** Stripe's fee on this order (estimate in the prototype). */
  feePence: number;
  cardLast4: string;
  status: OrderStatus;
}

export interface ShopSettings {
  postagePence: number;
  /** Stripe's UK card rate, e.g. 0.015 and 20p (check Stripe's current pricing). */
  feeRate: number;
  feeFixedPence: number;
}

export interface ShopState {
  settings: ShopSettings;
  items: ShopItem[];
  basket: BasketLine[];
  orders: ShopOrder[];
  nextOrderNumber: number;
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  paid: 'Paid: to pack',
  packed: 'Packed: waiting',
  collected: 'Collected',
  posted: 'Posted',
  refunded: 'Refunded',
};

/** "£34.20" */
export function gbp(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

export function stripeFee(totalPence: number, s: ShopSettings): number {
  return Math.round(totalPence * s.feeRate) + s.feeFixedPence;
}

/**
 * Stripe's published test cards, the only numbers the prototype takes. The real shop never sees
 * card numbers: Stripe's own card form, inside our page, handles them.
 */
export const TEST_CARDS: Record<string, { ok: boolean; message: string }> = {
  '4242424242424242': { ok: true, message: 'Payment succeeded' },
  '4000000000000002': { ok: false, message: 'Your card was declined.' },
  '4000000000009995': { ok: false, message: 'Your card has insufficient funds.' },
};
