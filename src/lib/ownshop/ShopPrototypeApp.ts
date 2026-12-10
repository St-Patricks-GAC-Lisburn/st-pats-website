import { gbp, STATUS_LABEL, type OrderStatus, type ShopItem, type ShopOrder } from '../../domain/ownshop/OwnShop';
import { OwnShopService, ShopError } from '../../services/OwnShopService';
import { LocalShopStore, type ShopPrototypeSave } from '../../providers/ownshop/LocalShopStore';
import { emptyShop, shopWithExampleOrders } from '../../providers/ownshop/MockShopData';

type Tab = 'shop' | 'basket' | 'admin';
type AdminView = 'orders' | 'stock' | 'reports';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/**
 * The own-shop prototype in the browser: the real shop rules (OwnShopService) on example
 * products, with a pretend admin sign-in and Stripe test cards in place of real payments.
 */
export class ShopPrototypeApp {
  private data: ShopPrototypeSave;
  private shop: OwnShopService;
  private tab: Tab = 'shop';
  private adminView: AdminView = 'orders';
  private reportMonth = '';
  private lastOrder: ShopOrder | null = null;
  /** What the buyer has typed at checkout, kept when the page redraws. */
  private draft = { name: '', email: '', card: '' };

  constructor(
    private readonly root: HTMLElement,
    private readonly message: HTMLElement,
    private readonly store = new LocalShopStore(),
  ) {
    this.data = store.load() ?? { shop: emptyShop(), admin: false };
    this.shop = new OwnShopService(this.data.shop);
  }

  start(): void {
    document.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
      if (el && el.tagName === 'BUTTON') this.run(el.dataset.action!, el);
    });
    this.root.addEventListener('submit', (e) => {
      e.preventDefault();
      this.run('checkout', e.target as HTMLElement);
    });
    this.root.addEventListener('input', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.name === 'name' || el.name === 'email' || el.name === 'card') this.draft[el.name] = el.value;
    });
    this.root.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.name === 'delivery') this.render();
      if (el.id === 'report-month') {
        this.reportMonth = el.value;
        this.render();
      }
    });
    this.render();
  }

  private run(action: string, el: HTMLElement): void {
    const s = this.shop;
    try {
      switch (action) {
        case 'tab':
          this.tab = el.dataset.tab as Tab;
          this.lastOrder = null;
          break;
        case 'admin-view':
          this.adminView = el.dataset.view as AdminView;
          break;
        case 'add': {
          const id = el.dataset.item!;
          const select = this.root.querySelector<HTMLSelectElement>(`#size-${id}`);
          s.addToBasket(id, select?.value ?? '');
          this.say(`Added ${s.item(id).name}${select ? ` (${select.value})` : ''} to your basket.`);
          break;
        }
        case 'remove':
          s.removeFromBasket(el.dataset.item!, el.dataset.size ?? '');
          break;
        case 'checkout': {
          const form = this.root.querySelector<HTMLFormElement>('#checkout')!;
          const f = new FormData(form);
          this.lastOrder = s.checkout(
            { name: String(f.get('name') ?? ''), email: String(f.get('email') ?? ''), delivery: f.get('delivery') === 'post' ? 'post' : 'collect', cardNumber: String(f.get('card') ?? '') },
            new Date(),
          );
          this.draft = { name: '', email: '', card: '' };
          this.say(`Payment taken: order ${this.lastOrder.id}.`);
          break;
        }
        case 'status':
          s.setStatus(el.dataset.order!, el.dataset.status as Exclude<OrderStatus, 'refunded'>);
          break;
        case 'refund':
          s.refund(el.dataset.order!);
          this.say(`Order ${el.dataset.order} refunded through Stripe; the items are back in stock.`);
          break;
        case 'save-item': {
          const id = el.dataset.item!;
          const row = el.closest('.stock-item')!;
          for (const input of row.querySelectorAll<HTMLInputElement>('input[data-size]')) s.setStock(id, input.dataset.size!, Number(input.value));
          const price = row.querySelector<HTMLInputElement>('input[data-role="price"]')!;
          s.setPrice(id, Math.round(Number(price.value) * 100));
          s.setHidden(id, row.querySelector<HTMLInputElement>('input[data-role="hidden"]')!.checked);
          this.say(`Saved ${s.item(id).name}.`);
          break;
        }
        case 'csv':
          this.download('st-pats-shop-orders.csv', s.ordersCsv());
          this.say('Orders downloaded as a spreadsheet file (CSV).');
          break;
        case 'sign-in':
          this.data.admin = !this.data.admin;
          if (!this.data.admin && this.tab === 'admin') this.tab = 'shop';
          if (this.data.admin) this.tab = 'admin';
          break;
        case 'examples':
          this.data.shop = shopWithExampleOrders();
          this.shop = new OwnShopService(this.data.shop);
          this.say('Loaded 48 example orders from September to November 2026.');
          break;
        case 'reset':
          this.store.clear();
          this.data = { shop: emptyShop(), admin: this.data.admin };
          this.shop = new OwnShopService(this.data.shop);
          this.lastOrder = null;
          this.say('Started again with full stock and no orders.');
          break;
      }
    } catch (err) {
      this.say(err instanceof Error ? err.message : String(err), err instanceof ShopError);
    }
    this.data.shop = this.shop.state;
    this.store.save(this.data);
    this.render();
  }

  private download(name: string, text: string): void {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private say(text: string, problem = false): void {
    this.message.textContent = text;
    this.message.classList.toggle('sp-message--problem', problem);
  }

  // Rendering

  private render(): void {
    const tabs: [Tab, string][] = [
      ['shop', 'Shop'],
      ['basket', `Basket (${this.shop.basketCount()})`],
      ...(this.data.admin ? ([['admin', 'Shop admin']] as [Tab, string][]) : []),
    ];
    const tabList = tabs
      .map(([t, label]) => `<button type="button" role="tab" data-action="tab" data-tab="${t}" aria-selected="${t === this.tab}">${label}</button>`)
      .join('');
    const panel = this.tab === 'shop' ? this.shopPanel() : this.tab === 'basket' ? this.basketPanel() : this.adminPanel();
    this.root.innerHTML = `
      <div class="sp-signin">
        <span>${this.data.admin ? 'Signed in as <strong>shop admin</strong>' : 'Browsing as a <strong>customer</strong>'}</span>
        <button class="btn btn--ghost-dark" type="button" data-action="sign-in">${this.data.admin ? 'Sign out' : 'Pretend: sign in as shop admin'}</button>
      </div>
      <div class="sp-tabs" role="tablist" aria-label="Club shop">${tabList}</div>
      <div class="sp-panel" role="tabpanel">${panel}</div>`;
  }

  private shopPanel(): string {
    const byCategory = new Map<string, ShopItem[]>();
    for (const item of this.shop.visibleItems()) byCategory.set(item.category, [...(byCategory.get(item.category) ?? []), item]);
    return [...byCategory.entries()]
      .map(
        ([category, items]) => `<section aria-labelledby="cat-${esc(category)}"><h2 id="cat-${esc(category)}">${esc(category)}</h2>
          <ul class="sp-grid">${items.map((i) => this.card(i)).join('')}</ul></section>`,
      )
      .join('');
  }

  private card(item: ShopItem): string {
    const soldOut = item.sizes.length ? item.sizes.every((s) => s.stock === 0) : item.stock === 0;
    const sizes = item.sizes.length
      ? `<label for="size-${item.id}">Size</label>
         <select id="size-${item.id}">${item.sizes
           .map((s) => `<option value="${esc(s.label)}"${s.stock === 0 ? ' disabled' : ''}>${esc(s.label)}${s.stock === 0 ? ' (sold out)' : s.stock <= 3 ? ` (${s.stock} left)` : ''}</option>`)
           .join('')}</select>`
      : item.stock > 0 && item.stock <= 5
        ? `<p class="sp-low">${item.stock} left</p>`
        : '';
    return `<li class="sp-card" data-item="${item.id}">
      <div class="sp-card__img" aria-hidden="true">Product photo</div>
      <h3>${esc(item.name)}</h3>
      <p class="sp-price">${gbp(item.pricePence)}</p>
      <p class="muted">${esc(item.description)}</p>
      ${soldOut ? '<p class="sp-soldout">Sold out</p>' : `${sizes}<button class="btn btn--yellow" type="button" data-action="add" data-item="${item.id}">Add to basket</button>`}
    </li>`;
  }

  private basketPanel(): string {
    if (this.lastOrder) {
      const o = this.lastOrder;
      return `<section class="sp-done" aria-labelledby="done-title"><h2 id="done-title">Thank you: order ${o.id}</h2>
        <p>Paid ${gbp(o.totalPence)} with the card ending ${o.cardLast4}. In the real shop, a receipt goes to <strong>${esc(o.email)}</strong> and the shop volunteer gets an email to pack it.</p>
        <p>${o.delivery === 'post' ? 'We\'ll post it to you.' : 'Collect it at the club: we\'ll email you when it\'s ready.'}</p>
        <p><button class="btn btn--navy" type="button" data-action="tab" data-tab="shop">Back to the shop</button></p></section>`;
    }
    const s = this.shop;
    if (!s.state.basket.length) return `<p>Your basket is empty.</p><p><button class="btn btn--navy" type="button" data-action="tab" data-tab="shop">Back to the shop</button></p>`;
    const delivery = (this.root.querySelector<HTMLInputElement>('input[name="delivery"]:checked')?.value ?? 'collect') as 'collect' | 'post';
    const lines = s.state.basket
      .map((l) => {
        const item = s.item(l.itemId);
        return `<li class="sp-line"><span><strong>${esc(item.name)}</strong>${l.size ? ` · ${esc(l.size)}` : ''} · ${l.qty} × ${gbp(item.pricePence)}</span>
          <span>${gbp(item.pricePence * l.qty)} <button class="sp-link" type="button" data-action="remove" data-item="${item.id}" data-size="${esc(l.size)}">Remove</button></span></li>`;
      })
      .join('');
    const postage = s.postage(delivery);
    const total = s.subtotal() + postage;
    return `<section aria-labelledby="basket-title"><h2 id="basket-title">Your basket</h2><ul class="sp-lines">${lines}</ul></section>
      <form id="checkout" class="sp-checkout" novalidate>
        <fieldset><legend>Delivery</legend>
          <label><input type="radio" name="delivery" value="collect"${delivery === 'collect' ? ' checked' : ''}> Collect at the club (free)</label>
          <label><input type="radio" name="delivery" value="post"${delivery === 'post' ? ' checked' : ''}> Post (${gbp(s.state.settings.postagePence)})</label>
        </fieldset>
        <p class="sp-total">Total <strong>${gbp(total)}</strong></p>
        <label for="co-name">Name</label><input id="co-name" name="name" autocomplete="off" value="${esc(this.draft.name)}">
        <label for="co-email">Email for your receipt</label><input id="co-email" name="email" type="email" autocomplete="off" value="${esc(this.draft.email)}">
        <div class="sp-stripe">
          <p class="sp-stripe__label">Card payment: Stripe's secure form sits here in the real shop</p>
          <label for="co-card">Test card number</label>
          <input id="co-card" name="card" inputmode="numeric" autocomplete="off" placeholder="4242 4242 4242 4242" value="${esc(this.draft.card)}">
          <p class="muted">Prototype only: use a Stripe test card. <code>4242 4242 4242 4242</code> pays, <code>4000 0000 0000 0002</code> is declined, <code>4000 0000 0000 9995</code> has no funds. No money moves.</p>
        </div>
        <button class="btn btn--yellow" type="submit">Pay ${gbp(total)}</button>
      </form>`;
  }

  private adminPanel(): string {
    const views: [AdminView, string][] = [
      ['orders', 'Orders'],
      ['stock', 'Stock and prices'],
      ['reports', 'Reports'],
    ];
    const nav = views.map(([v, label]) => `<button type="button" class="sp-subtab" data-action="admin-view" data-view="${v}" aria-pressed="${v === this.adminView}">${label}</button>`).join('');
    const body = this.adminView === 'orders' ? this.ordersView() : this.adminView === 'stock' ? this.stockView() : this.reportsView();
    return `<div class="sp-subtabs">${nav}</div>${body}`;
  }

  private ordersView(): string {
    const orders = this.shop.state.orders;
    if (!orders.length) return '<p>No orders yet. Buy something in the Shop tab, or load the example orders below.</p>';
    const toPack = orders.filter((o) => o.status === 'paid').length;
    const rows = orders
      .map((o) => {
        const items = o.lines.map((l) => `${esc(l.name)}${l.size ? ` (${esc(l.size)})` : ''}${l.qty > 1 ? ` × ${l.qty}` : ''}`).join(', ');
        const done = o.delivery === 'post' ? 'posted' : 'collected';
        const buttons =
          o.status === 'refunded'
            ? ''
            : `${o.status === 'paid' ? `<button class="btn btn--navy" type="button" data-action="status" data-order="${o.id}" data-status="packed">Mark packed</button>` : ''}
               ${o.status === 'packed' ? `<button class="btn btn--navy" type="button" data-action="status" data-order="${o.id}" data-status="${done}">Mark ${done}</button>` : ''}
               <button class="btn btn--ghost-dark" type="button" data-action="refund" data-order="${o.id}">Refund</button>`;
        return `<tr data-order="${o.id}" data-status="${o.status}"><th scope="row">${o.id}</th><td>${day(o.createdAt)}</td><td>${esc(o.name)}</td><td>${items}</td><td>${o.delivery === 'post' ? 'Post' : 'Collect'}</td><td class="num">${gbp(o.totalPence)}</td><td><span class="sp-status">${STATUS_LABEL[o.status]}</span></td><td class="sp-actions">${buttons}</td></tr>`;
      })
      .join('');
    return `<p><strong>${toPack}</strong> to pack · ${orders.length} orders in all.</p>
      <div class="sp-table-wrap" tabindex="0" role="region" aria-label="Orders, scrolls sideways"><table class="sp-table">
        <thead><tr><th scope="col">Order</th><th scope="col">Date</th><th scope="col">Name</th><th scope="col">Items</th><th scope="col">Delivery</th><th scope="col" class="num">Total</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
  }

  private stockView(): string {
    return `<ul class="sp-stock">${this.shop.state.items
      .map(
        (i) => `<li class="stock-item"><h3>${esc(i.name)}</h3>
          <div class="stock-item__fields">
            <label>Price £ <input type="number" min="0.01" step="0.01" data-role="price" value="${(i.pricePence / 100).toFixed(2)}"></label>
            ${(i.sizes.length ? i.sizes : [{ label: '', stock: i.stock }])
              .map((s) => `<label>${s.label ? esc(s.label) : 'Stock'} <input type="number" min="0" step="1" data-size="${esc(s.label)}" value="${s.stock}"></label>`)
              .join('')}
            <label class="stock-item__hide"><input type="checkbox" data-role="hidden"${i.hidden ? ' checked' : ''}> Hide from the shop</label>
          </div>
          <button class="btn btn--navy" type="button" data-action="save-item" data-item="${i.id}">Save</button></li>`,
      )
      .join('')}</ul>`;
  }

  private reportsView(): string {
    const months = [...new Set(this.shop.state.orders.map((o) => o.createdAt.slice(0, 7)))].sort().reverse();
    let from: Date | undefined;
    let to: Date | undefined;
    if (this.reportMonth) {
      from = new Date(`${this.reportMonth}-01T00:00:00Z`);
      to = new Date(from);
      to.setUTCMonth(to.getUTCMonth() + 1);
    }
    const r = this.shop.report(from, to);
    const tile = (label: string, value: string) => `<div class="sp-tile"><dt>${label}</dt><dd>${value}</dd></div>`;
    const maxMonth = Math.max(1, ...r.byMonth.map((m) => m.grossPence));
    return `<div class="sp-report-head">
        <label for="report-month">Period</label>
        <select id="report-month"><option value="">All time</option>${months.map((m) => `<option value="${m}"${m === this.reportMonth ? ' selected' : ''}>${monthName(m)}</option>`).join('')}</select>
        <button class="btn btn--yellow" type="button" data-action="csv">Download all orders (CSV)</button>
      </div>
      <dl class="sp-tiles">
        ${tile('Sales', gbp(r.grossPence))}${tile('Orders', String(r.orders))}${tile('Items sold', String(r.itemsSold))}
        ${tile('Stripe fees', gbp(r.feesPence))}${tile('Club receives', gbp(r.netPence))}${tile('Refunded', gbp(r.refundedPence))}
      </dl>
      <h3>Sales by month</h3>
      <ul class="sp-bars">${r.byMonth.map((m) => `<li><span>${monthName(m.month)}</span><span class="sp-bar"><span style="width:${(m.grossPence / maxMonth) * 100}%"></span></span><span class="num">${gbp(m.grossPence)}</span></li>`).join('') || '<li class="muted">No sales yet.</li>'}</ul>
      <h3>By product</h3>
      <div class="sp-table-wrap"><table class="sp-table"><thead><tr><th scope="col">Product</th><th scope="col" class="num">Sold</th><th scope="col" class="num">Sales</th></tr></thead>
        <tbody>${r.byItem.map((i) => `<tr><th scope="row">${esc(i.name)}</th><td class="num">${i.qty}</td><td class="num">${gbp(i.grossPence)}</td></tr>`).join('')}</tbody></table></div>
      <h3>By size (for re-ordering kit)</h3>
      <div class="sp-table-wrap"><table class="sp-table"><thead><tr><th scope="col">Product</th><th scope="col">Size</th><th scope="col" class="num">Sold</th></tr></thead>
        <tbody>${r.bySize.sort((a, b) => a.name.localeCompare(b.name) || b.qty - a.qty).map((x) => `<tr><th scope="row">${esc(x.name)}</th><td>${esc(x.size)}</td><td class="num">${x.qty}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted">Stripe fees are estimated at 1.5% + 20p for UK cards; the real shop reads them from Stripe. Stripe keeps its fee on refunded payments.</p>`;
  }
}
