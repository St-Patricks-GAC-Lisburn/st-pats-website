import { CATEGORY_LABEL, gbp, orderNumber, STATUS_LABEL, type ShopCategory, type ShopOrder, type ShopProduct } from '../../domain/shop/ClubShop';
import { slugify } from '../../domain/Product';
import { ShopError, SupabaseShopProvider, type AdminEntry, type ProductDraft } from '../../providers/shop/SupabaseShopProvider';
import { ShopReport, type ReportFilter } from '../../services/ShopReport';
import { loadMember, memberProvider } from '../account/memberSession';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const monthName = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** <input type="datetime-local"> value from an ISO time, and back. */
const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? new Date(v).toISOString() : null);

type Tab = 'products' | 'orders' | 'reports' | 'admins';
const TABS: [Tab, string][] = [
  ['products', 'Products'],
  ['orders', 'Orders'],
  ['reports', 'Reports'],
  ['admins', 'Admins'],
];

function blankDraft(): ProductDraft {
  return {
    slug: '', name: '', description: '', category: 'events', kind: 'ticket', pricePence: 0, active: true, imageUrl: null,
    eventStartsAt: null, venue: null, salesCloseAt: null, asksAttendeeName: false, asksDietary: false, asksChild: false,
    variants: [{ label: 'Standard', pricePence: null, stock: null, sort: 0 }],
  };
}

/** Shop admin screens for club admins (docs/plans/club-shop.md). The database rules enforce it too. */
export class ShopAdminApp {
  private readonly shop: SupabaseShopProvider;
  private tab: Tab = 'products';
  private products: ShopProduct[] = [];
  private orders: ShopOrder[] = [];
  private admins: AdminEntry[] = [];
  private draft: ProductDraft | null = null;
  private filter: ReportFilter = { includeRefunded: true };
  private confirmRefund: string | null = null;
  private notice = '';
  private problem = '';
  private myEmail = '';

  constructor(private readonly root: HTMLElement) {
    this.shop = new SupabaseShopProvider(memberProvider()!.client);
  }

  async start(): Promise<void> {
    const member = await loadMember();
    if (!member) {
      this.root.innerHTML = `<div class="sa-card"><h2>Shop admin</h2><p>Sign in with an admin account to manage the shop.</p><p><a class="btn btn--yellow" href="/account/">Sign in</a></p></div>`;
      return;
    }
    if (!(await this.shop.isAdmin())) {
      this.root.innerHTML = `<div class="sa-card"><h2>Shop admin</h2><p>Your account isn't a shop admin. Ask a club admin to add you (Shop admin → Admins).</p></div>`;
      return;
    }
    this.myEmail = member.email;
    this.root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (el) void this.act(el);
    });
    this.root.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.submit(e.target as HTMLFormElement);
    });
    this.root.addEventListener('change', (e) => void this.changed(e.target as HTMLInputElement));
    await this.reload();
  }

  private async reload(): Promise<void> {
    try {
      [this.products, this.orders, this.admins] = await Promise.all([this.shop.products(), this.shop.orders(), this.shop.admins()]);
    } catch (err) {
      this.problem = err instanceof Error ? err.message : 'Could not load the shop.';
    }
    this.render();
  }

  private say(notice: string, problem = ''): void {
    this.notice = notice;
    this.problem = problem;
  }

  private async act(el: HTMLButtonElement): Promise<void> {
    const a = el.dataset.action!;
    try {
      if (a === 'tab') {
        this.tab = el.dataset.tab as Tab;
        this.say('');
        this.draft = null;
        this.confirmRefund = null;
      }
      if (a === 'new-product') this.draft = blankDraft();
      if (a === 'edit-product') {
        const p = this.products.find((x) => x.id === el.dataset.id)!;
        this.draft = structuredClone(p);
      }
      if (a === 'cancel-product') this.draft = null;
      if (a === 'add-option') {
        this.readDraft();
        this.draft!.variants.push({ label: '', pricePence: null, stock: null, sort: this.draft!.variants.length });
      }
      if (a === 'remove-option') {
        this.readDraft();
        this.draft!.variants.splice(Number(el.dataset.index), 1);
      }
      if (a === 'remove-picture') {
        this.readDraft();
        this.draft!.imageUrl = null;
      }
      if (a === 'status') {
        await this.shop.setStatus(el.dataset.id!, el.dataset.status as 'packed' | 'fulfilled');
        this.say('Order updated.');
        this.orders = await this.shop.orders();
      }
      if (a === 'refund') this.confirmRefund = el.dataset.id!;
      if (a === 'keep') this.confirmRefund = null;
      if (a === 'confirm-refund') {
        const order = this.orders.find((o) => o.id === el.dataset.id)!;
        await this.shop.refund(order.id);
        this.confirmRefund = null;
        this.say(`${orderNumber(order.number)} refunded; stock and places are back. (With Stripe, the money goes back to the card too.)`);
        [this.orders, this.products] = await Promise.all([this.shop.orders(), this.shop.products()]);
      }
      if (a === 'remove-admin') {
        await this.shop.removeAdmin(el.dataset.id!);
        this.admins = await this.shop.admins();
        this.say('Admin removed.');
      }
      if (a === 'csv') this.download();
    } catch (err) {
      this.say('', err instanceof ShopError ? err.message : 'Something went wrong.');
    }
    this.render();
  }

  /** Reads the product form into the draft (so adding an option keeps what was typed). */
  private readDraft(): void {
    const form = this.root.querySelector<HTMLFormElement>('form[data-form="product"]');
    if (!form || !this.draft) return;
    const f = new FormData(form);
    const money = (v: FormDataEntryValue | null) => (String(v ?? '').trim() === '' ? null : Math.round(Number(v) * 100));
    const count = (v: FormDataEntryValue | null) => (String(v ?? '').trim() === '' ? null : Math.max(0, Math.round(Number(v))));
    const category = String(f.get('category')) as ShopCategory;
    Object.assign(this.draft, {
      name: String(f.get('name') ?? '').trim(),
      category,
      kind: category === 'kit' ? 'item' : 'ticket',
      description: String(f.get('description') ?? ''),
      pricePence: money(f.get('price')) ?? 0,
      eventStartsAt: fromLocal(String(f.get('starts') ?? '')),
      venue: String(f.get('venue') ?? '').trim() || null,
      salesCloseAt: fromLocal(String(f.get('closes') ?? '')),
      asksAttendeeName: f.get('asksAttendeeName') === 'on',
      asksDietary: f.get('asksDietary') === 'on',
      asksChild: f.get('asksChild') === 'on',
      active: f.get('active') === 'on',
    });
    const labels = f.getAll('optLabel');
    const prices = f.getAll('optPrice');
    const stocks = f.getAll('optStock');
    this.draft.variants = labels.map((l, i) => ({ id: this.draft!.variants[i]?.id, label: String(l).trim(), pricePence: money(prices[i] ?? null), stock: count(stocks[i] ?? null), sort: i }));
  }

  private async changed(el: HTMLInputElement): Promise<void> {
    if (el.id === 'sa-picture' && el.files?.[0]) {
      this.readDraft();
      try {
        this.draft!.imageUrl = await this.shop.uploadImage(el.files[0]);
        this.say('Picture uploaded. Save the product to keep it.');
      } catch (err) {
        this.say('', err instanceof ShopError ? err.message : 'The picture could not be uploaded.');
      }
      this.render();
    }
    if (el.dataset.filter) {
      const f = this.filter as Record<string, unknown>;
      f[el.dataset.filter] = el.type === 'checkbox' ? el.checked : el.value || undefined;
      this.render();
    }
  }

  private async submit(form: HTMLFormElement): Promise<void> {
    try {
      if (form.dataset.form === 'product') {
        this.readDraft();
        const d = this.draft!;
        const problem = !d.name
          ? 'Give the product a name.'
          : d.pricePence <= 0
            ? 'Enter a price above £0.'
            : !d.variants.length || d.variants.some((v) => !v.label)
              ? 'Give every option a name (e.g. Medium, Adult ticket).'
              : '';
        if (problem) {
          this.say('', problem);
          return this.render();
        }
        d.slug = d.slug || slugify(d.name);
        await this.shop.saveProduct(d);
        this.say(`Saved: ${d.name}.`);
        this.draft = null;
        this.products = await this.shop.products();
      }
      if (form.dataset.form === 'add-admin') {
        const email = String(new FormData(form).get('email') ?? '');
        await this.shop.addAdmin(email);
        this.admins = await this.shop.admins();
        this.say(`${email.trim()} is now an admin.`);
      }
    } catch (err) {
      this.say('', err instanceof ShopError ? err.message : 'Something went wrong.');
    }
    this.render();
  }

  private download(): void {
    const report = new ShopReport(this.orders);
    const url = URL.createObjectURL(new Blob([report.csv(report.rows(this.filter))], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'st-pats-shop-report.csv' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Drawing ------------------------------------------------------------------------------------------

  private render(): void {
    const tabs = TABS.map(([t, label]) => `<button type="button" role="tab" aria-selected="${t === this.tab}" data-action="tab" data-tab="${t}">${label}</button>`).join('');
    const msg = `${this.problem ? `<p class="sa-problem" role="alert">${esc(this.problem)}</p>` : ''}${this.notice ? `<p class="sa-notice" role="status">${esc(this.notice)}</p>` : ''}`;
    const panel = this.tab === 'products' ? this.productsTab() : this.tab === 'orders' ? this.ordersTab() : this.tab === 'reports' ? this.reportsTab() : this.adminsTab();
    this.root.innerHTML = `<div class="sa-tabs" role="tablist" aria-label="Shop admin">${tabs}</div>${msg}<div role="tabpanel" class="sa-panel">${panel}</div>`;
  }

  private productsTab(): string {
    if (this.draft) return this.productForm(this.draft);
    // On sale first, then hidden; A to Z within each.
    const rows = [...this.products]
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
      .map((p) => {
        const left = p.variants.map((v) => `${esc(v.label)}${v.stock !== null ? ` (${v.stock} left)` : ''}`).join(', ');
        return `<tr><th scope="row">${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="" class="sa-thumb">` : ''}${esc(p.name)}</th><td>${CATEGORY_LABEL[p.category]}</td><td class="num">${gbp(p.pricePence)}</td><td>${left}</td><td>${p.active ? 'On sale' : 'Hidden'}</td>
          <td><button class="btn btn--ghost-dark sa-small" type="button" data-action="edit-product" data-id="${p.id}">Edit<span class="visually-hidden"> ${esc(p.name)}</span></button></td></tr>`;
      })
      .join('');
    return `<p><button class="btn btn--yellow" type="button" data-action="new-product">Add a product</button></p>
      <div class="sa-table-wrap" tabindex="0" role="region" aria-label="Products, scrolls sideways"><table class="sa-table">
        <thead><tr><th scope="col">Product</th><th scope="col">Category</th><th scope="col" class="num">Price</th><th scope="col">Options and stock</th><th scope="col">Status</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6">No products yet.</td></tr>'}</tbody></table></div>`;
  }

  private productForm(d: ProductDraft): string {
    const opts = d.variants
      .map(
        (v, i) => `<fieldset class="sa-option"><legend>Option ${i + 1}</legend>
          <label for="sa-opt-l-${i}">Option name</label><input id="sa-opt-l-${i}" name="optLabel" value="${esc(v.label)}" placeholder="e.g. Medium, Adult ticket">
          <label for="sa-opt-p-${i}">Option price (£, blank for the main price)</label><input id="sa-opt-p-${i}" name="optPrice" type="number" min="0.01" step="0.01" value="${v.pricePence !== null ? (v.pricePence / 100).toFixed(2) : ''}">
          <label for="sa-opt-s-${i}">Places or stock (blank for no limit)</label><input id="sa-opt-s-${i}" name="optStock" type="number" min="0" step="1" value="${v.stock ?? ''}">
          ${d.variants.length > 1 ? `<button class="cs-link" type="button" data-action="remove-option" data-index="${i}">Remove option ${i + 1}</button>` : ''}
        </fieldset>`,
      )
      .join('');
    const cats = (Object.keys(CATEGORY_LABEL) as ShopCategory[]).map((c) => `<option value="${c}"${d.category === c ? ' selected' : ''}>${CATEGORY_LABEL[c]}</option>`).join('');
    const check = (name: string, label: string, on: boolean) => `<label class="sa-check"><input type="checkbox" name="${name}"${on ? ' checked' : ''}> ${label}</label>`;
    return `<form data-form="product" class="sa-form" novalidate>
      <h2>${d.id ? `Edit ${esc(d.name)}` : 'Add a product'}</h2>
      <label for="sa-name">Name</label><input id="sa-name" name="name" value="${esc(d.name)}" maxlength="120">
      <label for="sa-category">Category</label><select id="sa-category" name="category">${cats}</select>
      <p class="muted">Club kit is posted or collected; events, camps and fundraisers are tickets.</p>
      <label for="sa-description">Description</label><textarea id="sa-description" name="description" rows="3">${esc(d.description)}</textarea>
      <label for="sa-price">Price (£)</label><input id="sa-price" name="price" type="number" min="0.01" step="0.01" value="${d.pricePence ? (d.pricePence / 100).toFixed(2) : ''}">
      <label for="sa-picture">Picture</label><input id="sa-picture" type="file" accept="image/jpeg,image/png,image/webp">
      <p class="muted">JPEG, PNG or WebP, up to 5 MB. Only use photos the club has permission for.</p>
      ${d.imageUrl ? `<div class="sa-preview"><img src="${esc(d.imageUrl)}" alt="Picture for ${esc(d.name || 'this product')}"><button class="cs-link" type="button" data-action="remove-picture">Remove picture</button></div>` : ''}
      <fieldset class="sa-group"><legend>Event details (optional)</legend>
        <label for="sa-starts">Date and time</label><input id="sa-starts" name="starts" type="datetime-local" value="${toLocal(d.eventStartsAt)}">
        <label for="sa-venue">Venue</label><input id="sa-venue" name="venue" value="${esc(d.venue ?? '')}">
        <label for="sa-closes">Sales close</label><input id="sa-closes" name="closes" type="datetime-local" value="${toLocal(d.salesCloseAt)}">
      </fieldset>
      <fieldset class="sa-group"><legend>Ask buyers for (tickets)</legend>
        ${check('asksAttendeeName', 'Ask for a name on each ticket', d.asksAttendeeName)}
        ${check('asksDietary', 'Ask about dietary needs', d.asksDietary)}
        ${check('asksChild', "Ask for the child's name and age group (camps)", d.asksChild)}
      </fieldset>
      <fieldset class="sa-group"><legend>Options (sizes or ticket types)</legend>${opts}
        <p><button class="btn btn--ghost-dark" type="button" data-action="add-option">Add another option</button></p>
      </fieldset>
      ${check('active', 'On sale (shown in the shop)', d.active)}
      <p class="sa-buttons"><button class="btn btn--yellow" type="submit">Save product</button><button class="btn btn--ghost-dark" type="button" data-action="cancel-product">Cancel</button></p>
    </form>`;
  }

  private ordersTab(): string {
    const todo = this.orders.filter((o) => o.status === 'paid').length;
    const rows = this.orders
      .map((o) => {
        const n = orderNumber(o.number);
        const items = o.items.map((i) => `${esc(i.productName)} (${esc(i.variantLabel)})${i.quantity > 1 ? ` × ${i.quantity}` : ''}${i.attendeeName ? ` – ${esc(i.attendeeName)}` : ''}${i.childName ? ` – ${esc(i.childName)}, ${esc(i.childAgeGroup ?? '')}` : ''}`).join('<br>');
        const actions =
          this.confirmRefund === o.id
            ? `<button class="btn btn--danger sa-small" type="button" data-action="confirm-refund" data-id="${o.id}">Yes, refund ${n}</button> <button class="btn btn--ghost-dark sa-small" type="button" data-action="keep">Keep</button>`
            : o.status === 'refunded'
              ? ''
              : `${o.status === 'paid' ? `<button class="btn btn--navy sa-small" type="button" data-action="status" data-status="packed" data-id="${o.id}">Mark packed<span class="visually-hidden"> ${n}</span></button>` : ''}
                 ${o.status === 'packed' ? `<button class="btn btn--navy sa-small" type="button" data-action="status" data-status="fulfilled" data-id="${o.id}">Mark done<span class="visually-hidden"> ${n}</span></button>` : ''}
                 <button class="btn btn--ghost-dark sa-small" type="button" data-action="refund" data-id="${o.id}">Refund<span class="visually-hidden"> ${n}</span></button>`;
        return `<tr data-status="${o.status}"><th scope="row">${n}</th><td>${day(o.createdAt)}</td><td>${esc(o.fullName)}<br><span class="muted">${esc(o.email)}${o.phone ? `<br>${esc(o.phone)}` : ''}</span></td><td>${items}</td><td>${o.delivery === 'post' ? 'Post' : 'Collect'}</td><td class="num">${gbp(o.totalPence)}</td><td>${STATUS_LABEL[o.status]}</td><td class="sa-actions">${actions}</td></tr>`;
      })
      .join('');
    return `<p><strong>${todo}</strong> to do · ${this.orders.length} orders in all.</p>
      <div class="sa-table-wrap" tabindex="0" role="region" aria-label="Orders, scrolls sideways"><table class="sa-table">
        <thead><tr><th scope="col">Order</th><th scope="col">Date</th><th scope="col">Buyer</th><th scope="col">Items</th><th scope="col">Delivery</th><th scope="col" class="num">Total</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="8">No orders yet.</td></tr>'}</tbody></table></div>`;
  }

  private reportsTab(): string {
    const report = new ShopReport(this.orders);
    const f = this.filter;
    const t = report.totals(f);
    const rows = report.rows(f);
    const productOptions = this.products.map((p) => `<option value="${p.id}"${f.productId === p.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
    const tile = (label: string, value: string) => `<div class="sa-tile"><dt>${label}</dt><dd>${value}</dd></div>`;
    const max = Math.max(1, ...t.byMonth.map((m) => m.salesPence));
    return `<div class="sa-filters">
        <label for="sa-f-product">Product or event</label><select id="sa-f-product" data-filter="productId"><option value="">All products</option>${productOptions}</select>
        <label for="sa-f-from">From</label><input id="sa-f-from" type="date" data-filter="from" value="${f.from ?? ''}">
        <label for="sa-f-to">To</label><input id="sa-f-to" type="date" data-filter="to" value="${f.to ?? ''}">
        <label class="sa-check"><input type="checkbox" data-filter="includeRefunded"${f.includeRefunded !== false ? ' checked' : ''}> Include refunded orders in the list</label>
      </div>
      <dl class="sa-tiles">${tile('Sales', gbp(t.salesPence))}${tile('Orders', String(t.orders))}${tile('Refunded', gbp(t.refundedPence))}${tile('Lines below', String(rows.length))}</dl>
      <h3>By product</h3>
      <div class="sa-table-wrap"><table class="sa-table"><thead><tr><th scope="col">Product</th><th scope="col" class="num">Sold</th><th scope="col" class="num">Sales</th></tr></thead>
        <tbody>${t.byProduct.map((p) => `<tr><th scope="row">${esc(p.product)}</th><td class="num">${p.quantity}</td><td class="num">${gbp(p.salesPence)}</td></tr>`).join('') || '<tr><td colspan="3">No sales.</td></tr>'}</tbody></table></div>
      <h3>By month</h3>
      <ul class="sa-bars">${t.byMonth.map((m) => `<li><span>${monthName(m.month)}</span><span class="sa-bar"><span style="width:${(m.salesPence / max) * 100}%"></span></span><span class="num">${gbp(m.salesPence)}</span></li>`).join('') || '<li class="muted">No sales.</li>'}</ul>
      <h3>Who bought what</h3>
      <p><button class="btn btn--yellow" type="button" data-action="csv">Download CSV</button></p>
      <div class="sa-table-wrap sa-who" tabindex="0" role="region" aria-label="Who bought what, scrolls sideways"><table class="sa-table">
        <thead><tr><th scope="col">Order</th><th scope="col">Date</th><th scope="col">Buyer</th><th scope="col">Email</th><th scope="col">Mobile</th><th scope="col">Product</th><th scope="col">Option</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Amount</th><th scope="col">Ticket name</th><th scope="col">Dietary</th><th scope="col">Child</th><th scope="col">Status</th></tr></thead>
        <tbody>${
          rows
            .map(
              (r) =>
                `<tr><th scope="row">${r.order}</th><td>${r.date}</td><td>${esc(r.buyer)}</td><td>${esc(r.email)}</td><td>${esc(r.phone)}</td><td>${esc(r.product)}</td><td>${esc(r.option)}</td><td class="num">${r.quantity}</td><td class="num">${gbp(r.amountPence)}</td><td>${esc(r.attendee)}</td><td>${esc(r.dietary)}</td><td>${r.child ? `${esc(r.child)} (${esc(r.ageGroup)})` : ''}</td><td>${r.status}</td></tr>`,
            )
            .join('') || '<tr><td colspan="13">No orders match.</td></tr>'
        }</tbody></table></div>`;
  }

  private adminsTab(): string {
    const list = this.admins
      .map(
        (a) => `<li><span><strong>${esc(a.fullName ?? a.email)}</strong><br><span class="muted">${esc(a.email)}</span></span>
          ${a.email === this.myEmail ? '<span class="muted">You</span>' : `<button class="btn btn--ghost-dark sa-small" type="button" data-action="remove-admin" data-id="${a.userId}">Remove<span class="visually-hidden"> ${esc(a.email)}</span></button>`}</li>`,
      )
      .join('');
    return `<p>Admins can add and change products, see every order and run reports.</p>
      <ul class="sa-admins">${list}</ul>
      <form data-form="add-admin" class="sa-form sa-inline" novalidate>
        <label for="sa-admin-email">Email of an existing account</label>
        <input id="sa-admin-email" name="email" type="email" autocomplete="off">
        <button class="btn btn--navy" type="submit">Make admin</button>
        <p class="muted">They need a website account first (Sign in → Email me a sign-in link and code).</p>
      </form>`;
  }
}
