import {
  Basket,
  BasketError,
  checkoutProblems,
  gbp,
  orderNumber,
  priceOf,
  salesClosed,
  soldOut,
  type Buyer,
  type Delivery,
  type ShopProduct,
} from '../../domain/shop/ClubShop';
import { ShopError, SupabaseShopProvider } from '../../providers/shop/SupabaseShopProvider';
import { loadMember, memberProvider } from '../account/memberSession';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const BASKET_KEY = 'club-shop-basket';
export const AGE_GROUPS = ['U6', 'U8', 'U10', 'U12', 'U14', 'U16', 'U18'];

type View = { name: 'list' } | { name: 'product'; slug: string } | { name: 'basket' } | { name: 'done'; number: number; totalPence: number; email: string };

/**
 * The club shop in the browser (docs/plans/club-shop.md): products, product page, basket and
 * checkout. Prices and stock are checked again by the database when paying.
 */
export class ClubShopApp {
  private readonly shop: SupabaseShopProvider;
  private products: ShopProduct[] = [];
  private postage = 350;
  private basket: Basket;
  private view: View = { name: 'list' };
  private problems: string[] = [];
  /** Lines taken out of a saved basket because they are no longer on sale. */
  private tidied: string[] = [];
  private notice = '';
  private delivery: Delivery = 'collect';
  private buyer: Buyer = { fullName: '', email: '', phone: '' };
  private card = '';

  constructor(private readonly root: HTMLElement) {
    this.shop = new SupabaseShopProvider(memberProvider()!.client);
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(BASKET_KEY);
    } catch {
      // No storage: the basket lasts for this page only.
    }
    this.basket = Basket.fromJSON(saved);
  }

  async start(): Promise<void> {
    this.root.addEventListener('click', (e) => {
      const link = (e.target as HTMLElement).closest<HTMLAnchorElement>('a[data-view]');
      if (link) {
        e.preventDefault();
        history.pushState(null, '', link.href);
        this.notice = '';
        this.route();
        return;
      }
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (button) void this.act(button);
    });
    this.root.addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.target as HTMLFormElement;
      if (form.dataset.form === 'add') this.addToBasket(form);
      if (form.dataset.form === 'checkout') void this.pay();
    });
    this.root.addEventListener('input', (e) => this.remember(e.target as HTMLInputElement));
    this.root.addEventListener('change', (e) => this.remember(e.target as HTMLInputElement));
    window.addEventListener('popstate', () => this.route());

    try {
      [this.products, this.postage] = await Promise.all([this.shop.products(), this.shop.postage()]);
    } catch (err) {
      this.root.innerHTML = `<p role="alert" class="cs-problem">${esc(err instanceof Error ? err.message : 'The shop is unavailable just now.')}</p>`;
      return;
    }
    // Basket lines for products or options no longer on sale drop out, and the buyer is told.
    this.tidied = this.basket.tidy(this.products);
    if (this.tidied.length) this.save();
    const member = await loadMember();
    if (member) this.buyer = { fullName: member.fullName ?? '', email: member.email, phone: '' };
    this.route();
  }

  private route(): void {
    const q = new URLSearchParams(location.search);
    const slug = q.get('product');
    this.view = slug ? { name: 'product', slug } : q.get('view') === 'basket' ? { name: 'basket' } : this.view.name === 'done' && !q.toString() ? this.view : { name: 'list' };
    this.problems = [];
    this.render();
    this.root.scrollIntoView({ block: 'start' });
    this.root.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }

  private save(): void {
    try {
      localStorage.setItem(BASKET_KEY, this.basket.toJSON());
    } catch {
      // Memory only.
    }
  }

  /** Keeps what people type (buyer, card, ticket details) when the page redraws. */
  private remember(el: HTMLInputElement): void {
    const d = el.dataset;
    if (d.buyer) this.buyer = { ...this.buyer, [d.buyer]: el.value };
    if (el.name === 'card') this.card = el.value;
    if (el.name === 'delivery') {
      this.delivery = el.value as Delivery;
      this.render();
    }
    if (d.line !== undefined && d.ticket !== undefined && d.field) {
      const line = this.basket.lines[Number(d.line)];
      const ticket = line?.tickets[Number(d.ticket)];
      if (ticket) {
        (ticket as Record<string, string>)[d.field] = el.value;
        this.save();
      }
    }
  }

  private addToBasket(form: HTMLFormElement): void {
    const product = this.products.find((p) => p.id === form.dataset.product)!;
    const f = new FormData(form);
    const quantity = Math.max(1, Math.min(20, Number(f.get('quantity')) || 1));
    try {
      this.basket.add(product, String(f.get('variant')), quantity);
      this.save();
      this.problems = [];
      this.notice = `Added ${quantity} × ${product.name} to your basket.`;
    } catch (err) {
      this.problems = [err instanceof BasketError ? err.message : 'That could not be added.'];
      this.notice = '';
    }
    this.render();
    this.root.querySelector<HTMLElement>('[role="status"], [role="alert"]')?.focus();
  }

  private async act(button: HTMLButtonElement): Promise<void> {
    if (button.dataset.action === 'remove') {
      this.tidied = [];
      this.basket.remove(Number(button.dataset.line));
      this.save();
      this.render();
    }
  }

  private async pay(): Promise<void> {
    this.problems = checkoutProblems(this.basket, this.products, this.buyer);
    if (this.problems.length) return this.showProblems();
    const shown = this.basket.totals(this.products, this.basket.hasKit(this.products) ? this.delivery : 'collect', this.postage).total;
    const button = this.root.querySelector<HTMLButtonElement>('form[data-form="checkout"] button[type="submit"]');
    if (button) button.disabled = true;
    try {
      // Check nothing changed since the basket was shown (a price, an option, a product taken off sale),
      // so the buyer never pays a different amount from the one on the Pay button.
      const fresh = await this.shop.products();
      const gone = this.basket.tidy(fresh, this.products);
      const now = this.basket.totals(fresh, this.basket.hasKit(fresh) ? this.delivery : 'collect', this.postage).total;
      if (gone.length || now !== shown) {
        this.products = fresh;
        this.save();
        this.problems = [
          ...(gone.length ? [`No longer on sale, so taken out of your basket: ${gone.join(', ')}.`] : []),
          this.basket.lines.length
            ? `The shop changed since you opened your basket: the total is now ${gbp(now)}. Nothing was taken. Check your basket and press Pay again.`
            : 'Nothing was taken.',
        ];
        return this.showProblems();
      }
      const result = await this.shop.placeOrder(this.basket.lines, this.buyer, this.basket.hasKit(this.products) ? this.delivery : 'collect', this.card);
      this.basket = new Basket();
      this.save();
      this.card = '';
      this.view = { name: 'done', number: result.number, totalPence: result.totalPence, email: this.buyer.email.trim() };
      history.pushState(null, '', location.pathname);
      this.products = await this.shop.products();
      this.render();
      this.root.querySelector<HTMLElement>('h2')?.focus();
    } catch (err) {
      this.problems = [err instanceof ShopError ? err.message : 'Payment failed. Nothing was taken. Try again.'];
      this.showProblems();
    }
  }

  private showProblems(): void {
    this.render();
    const alert = this.root.querySelector<HTMLElement>('[role="alert"]');
    alert?.scrollIntoView({ block: 'center' });
    alert?.focus();
  }

  // Drawing ------------------------------------------------------------------------------------------

  private render(): void {
    const v = this.view;
    const bar = `<p class="cs-bar"><a href="?" data-view>All products</a><a class="cs-basket-link" href="?view=basket" data-view>Basket (${this.basket.count()})</a></p>`;
    const body = v.name === 'product' ? this.productView(v.slug) : v.name === 'basket' ? this.basketView() : v.name === 'done' ? this.doneView(v) : this.listView();
    this.root.innerHTML = bar + body;
  }

  private messages(): string {
    const tidied = this.tidied.length ? `<p class="cs-problem" role="alert">No longer on sale, so taken out of your basket: ${esc(this.tidied.join(', '))}.</p>` : '';
    return `${tidied}${this.problems.length ? `<div class="cs-problem" role="alert" tabindex="-1">${this.problems.map((p) => `<p>${esc(p)}</p>`).join('')}</div>` : ''}${
      this.notice ? `<p class="cs-notice" role="status" tabindex="-1">${esc(this.notice)} <a href="?view=basket" data-view>Go to basket</a></p>` : ''
    }`;
  }

  private priceText(p: ShopProduct): string {
    const prices = p.variants.map((v) => priceOf(p, v));
    const min = Math.min(...prices);
    return prices.some((x) => x !== min) ? `From ${gbp(min)}` : gbp(min);
  }

  private picture(p: ShopProduct, cls: string): string {
    return p.imageUrl ? `<img class="${cls}" src="${esc(p.imageUrl)}" alt="" loading="lazy">` : `<div class="${cls} cs-noimage" aria-hidden="true">${esc(p.categories[0]?.name ?? 'St Pats')}</div>`;
  }

  private status(p: ShopProduct): string {
    if (salesClosed(p)) return '<span class="cs-flag cs-flag--closed">Sales closed</span>';
    if (p.variants.every(soldOut)) return '<span class="cs-flag cs-flag--out">Sold out</span>';
    return '';
  }

  private listView(): string {
    // One section per category, in the admins' order; a product can be in several. Uncategorised: "Other".
    const onSale = this.products.filter((x) => x.active && x.variants.length);
    if (!onSale.length) return '<h2 tabindex="-1">Club shop</h2><p>Nothing on sale just now.</p>';
    const groups = new Map<string, { name: string; sort: number; products: ShopProduct[] }>();
    for (const p of onSale) {
      const cats = p.categories.length ? p.categories : [{ id: 'other', slug: 'other', name: 'Other', sort: 999 }];
      for (const c of cats) {
        const g = groups.get(c.slug) ?? { name: c.name, sort: c.sort, products: [] };
        g.products.push(p);
        groups.set(c.slug, g);
      }
    }
    return `<h2 class="visually-hidden" tabindex="-1">Club shop</h2>${[...groups.entries()]
      .sort(([, a], [, b]) => a.sort - b.sort || a.name.localeCompare(b.name))
      .map(
        ([slug, g]) => `<section aria-labelledby="cat-${slug}"><h2 id="cat-${slug}">${esc(g.name)}</h2><ul class="cs-grid">${g.products
          .map(
            (p) => `<li class="cs-card">${this.picture(p, 'cs-card__img')}
              <h3>${esc(p.name)}</h3>
              <p class="cs-price">${this.priceText(p)} ${this.status(p)}</p>
              ${p.eventStartsAt ? `<p class="muted">${when(p.eventStartsAt)}${p.venue ? ` · ${esc(p.venue)}` : ''}</p>` : ''}
              <a class="btn btn--navy" href="?product=${encodeURIComponent(p.slug)}" data-view aria-label="View ${esc(p.name)}">View</a>
            </li>`,
          )
          .join('')}</ul></section>`,
      )
      .join('')}`;
  }

  private productView(slug: string): string {
    const p = this.products.find((x) => x.slug === slug);
    if (!p) return '<h2 tabindex="-1">Not found</h2><p>That product isn\'t in the shop any more.</p>';
    const closed = salesClosed(p);
    const allOut = p.variants.every(soldOut);
    const options =
      p.variants.length > 1
        ? `<label for="cs-variant">Option</label><select id="cs-variant" name="variant">${p.variants
            .map((v) => {
              const differs = p.variants.some((x) => priceOf(p, x) !== priceOf(p, v));
              const label = `${v.label}${differs ? ` (${gbp(priceOf(p, v))})` : ''}`;
              return `<option value="${v.id}"${soldOut(v) ? ' disabled' : ''}>${esc(label)}${soldOut(v) ? ' – sold out' : ''}</option>`;
            })
            .join('')}</select>${this.lowStock(p)}`
        : `<input type="hidden" name="variant" value="${p.variants[0]?.id ?? ''}">${p.variants[0]?.stock !== null && p.variants[0]!.stock! <= 10 ? `<p class="cs-left">${p.variants[0]!.stock} ${p.kind === 'ticket' ? 'places' : ''} left</p>` : ''}`;
    return `<article class="cs-product">
      ${this.picture(p, 'cs-product__img')}
      <div class="cs-product__text">
        <h2 tabindex="-1">${esc(p.name)}</h2>
        <p class="cs-price">${this.priceText(p)} ${this.status(p)}</p>
        ${p.eventStartsAt ? `<p><strong>When:</strong> ${when(p.eventStartsAt)}${p.venue ? `<br><strong>Where:</strong> ${esc(p.venue)}` : ''}</p>` : ''}
        ${p.salesCloseAt && !closed ? `<p class="muted">Sales close ${when(p.salesCloseAt)}.</p>` : ''}
        ${p.description ? `<p>${esc(p.description)}</p>` : ''}
        ${this.messages()}
        ${
          !p.active
            ? '<p class="cs-problem"><strong>Hidden: not on sale.</strong> Only admins can see this page. Tick On sale in Shop admin to sell it.</p>'
            : closed || allOut
            ? `<p><strong>${closed ? 'Sales have closed.' : 'Sold out.'}</strong></p>`
            : `<form data-form="add" data-product="${p.id}" class="cs-add" novalidate>
            ${options}
            <label for="cs-qty">Quantity</label>
            <input id="cs-qty" name="quantity" type="number" min="1" max="20" value="1" inputmode="numeric">
            <button class="btn btn--yellow" type="submit">Add to basket</button>
          </form>`
        }
      </div>
    </article>`;
  }

  /** "Only 3 left: Medium" under the options. */
  private lowStock(p: ShopProduct): string {
    const low = p.variants.filter((v) => v.stock !== null && v.stock > 0 && v.stock <= 10);
    return low.length ? `<p class="cs-left">${low.map((v) => `Only ${v.stock} left: ${esc(v.label)}`).join(' · ')}</p>` : '';
  }

  private ticketFields(lineIndex: number): string {
    const line = this.basket.lines[lineIndex]!;
    const p = this.products.find((x) => x.id === line.productId)!;
    if (p.kind !== 'ticket' || !(p.asksAttendeeName || p.asksDietary || p.asksChild)) return '';
    return line.tickets
      .map((t, i) => {
        const id = (f: string) => `cs-${lineIndex}-${i}-${f}`;
        const attr = (f: string) => `data-line="${lineIndex}" data-ticket="${i}" data-field="${f}"`;
        return `<fieldset class="cs-ticket"><legend>${p.kind === 'ticket' && p.asksChild ? 'Place' : 'Ticket'} ${i + 1}</legend>
          ${p.asksAttendeeName ? `<label for="${id('a')}">Name on ticket</label><input id="${id('a')}" ${attr('attendeeName')} maxlength="120" value="${esc(t.attendeeName ?? '')}" autocomplete="off">` : ''}
          ${p.asksDietary ? `<label for="${id('d')}">Dietary needs (optional)</label><input id="${id('d')}" ${attr('dietary')} maxlength="300" value="${esc(t.dietary ?? '')}" autocomplete="off">` : ''}
          ${
            p.asksChild
              ? `<label for="${id('c')}">Child's name</label><input id="${id('c')}" ${attr('childName')} maxlength="120" value="${esc(t.childName ?? '')}" autocomplete="off">
                 <label for="${id('g')}">Age group</label><select id="${id('g')}" ${attr('childAgeGroup')}><option value="">Choose…</option>${AGE_GROUPS.map(
                   (g) => `<option${t.childAgeGroup === g ? ' selected' : ''}>${g}</option>`,
                 ).join('')}</select>`
              : ''
          }
        </fieldset>`;
      })
      .join('');
  }

  private basketView(): string {
    if (!this.basket.lines.length) return `<h2 tabindex="-1">Your basket</h2>${this.messages()}<p>Your basket is empty.</p>`;
    const hasKit = this.basket.hasKit(this.products);
    const delivery = hasKit ? this.delivery : 'collect';
    const t = this.basket.totals(this.products, delivery, this.postage);
    const lines = this.basket.lines
      .map((l, i) => {
        const p = this.products.find((x) => x.id === l.productId)!;
        const v = p.variants.find((x) => x.id === l.variantId)!;
        return `<li class="cs-line"><div class="cs-line__head"><span><strong>${esc(p.name)}</strong>${p.variants.length > 1 ? ` · ${esc(v.label)}` : ''} · ${l.quantity} × ${gbp(priceOf(p, v))}</span>
          <span>${gbp(priceOf(p, v) * l.quantity)} <button class="cs-link" type="button" data-action="remove" data-line="${i}">Remove<span class="visually-hidden"> ${esc(p.name)}</span></button></span></div>
          ${this.ticketFields(i)}</li>`;
      })
      .join('');
    return `<h2 tabindex="-1">Your basket</h2>${this.messages()}
      <form data-form="checkout" class="cs-checkout" novalidate>
        <ul class="cs-lines">${lines}</ul>
        ${
          hasKit
            ? `<fieldset class="cs-delivery"><legend>Kit delivery</legend>
          <label><input type="radio" name="delivery" value="collect"${delivery === 'collect' ? ' checked' : ''}> Collect at the club (free)</label>
          <label><input type="radio" name="delivery" value="post"${delivery === 'post' ? ' checked' : ''}> Post (${gbp(this.postage)})</label></fieldset>`
            : ''
        }
        <p class="cs-total">${t.postage ? `Postage ${gbp(t.postage)} · ` : ''}Total <strong>${gbp(t.total)}</strong></p>
        <fieldset class="cs-buyer"><legend>Your details</legend>
          <label for="cs-name">Your name</label><input id="cs-name" data-buyer="fullName" autocomplete="name" maxlength="120" value="${esc(this.buyer.fullName)}">
          <label for="cs-email">Email for your receipt</label><input id="cs-email" type="email" data-buyer="email" autocomplete="email" maxlength="254" value="${esc(this.buyer.email)}">
          <label for="cs-phone">Mobile (optional)</label><input id="cs-phone" type="tel" data-buyer="phone" autocomplete="tel" maxlength="30" value="${esc(this.buyer.phone)}">
        </fieldset>
        <div class="cs-pay">
          <p class="cs-pay__label">Card payment: Stripe's secure card form goes here in the real shop</p>
          <label for="cs-card">Test card number</label>
          <input id="cs-card" name="card" inputmode="numeric" autocomplete="off" placeholder="4242 4242 4242 4242" value="${esc(this.card)}">
          <p class="muted">While the shop is being built: <code>4242 4242 4242 4242</code> pays, <code>4000 0000 0000 0002</code> is declined. No money moves.</p>
        </div>
        <button class="btn btn--yellow" type="submit">Pay ${gbp(t.total)}</button>
      </form>`;
  }

  private doneView(v: Extract<View, { name: 'done' }>): string {
    return `<section class="cs-done" aria-labelledby="cs-done-title"><h2 id="cs-done-title" tabindex="-1">Thank you: order ${orderNumber(v.number)}</h2>
      <p>Paid <strong>${gbp(v.totalPence)}</strong>. A receipt is on its way to <strong>${esc(v.email)}</strong>.</p>
      <p>Signed in with that email, you'll also see this order in <a href="/account/">My account</a>.</p>
      <p><a class="btn btn--navy" href="?" data-view>Back to the shop</a></p></section>`;
  }
}
