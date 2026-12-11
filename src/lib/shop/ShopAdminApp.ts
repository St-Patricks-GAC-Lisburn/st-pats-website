import { canRefundPart, gbp, KIND_LABEL, needsPacking, orderNumber, orderStatusText, paginate, refundedPenceOf, refundedUnits, refundQuote, type ProductKind, type ShopCategory, type ShopOrder, type ShopProduct } from '../../domain/shop/ClubShop';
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
    slug: '', name: '', description: '', categories: [], kind: 'ticket', pricePence: 0, active: true, imageUrl: null,
    eventStartsAt: null, venue: null, salesCloseAt: null, asksAttendeeName: false, asksDietary: false, asksChild: false,
    variants: [{ label: 'Standard', pricePence: null, stock: null, sort: 0 }],
  };
}

/** Shop admin screens for club admins (docs/plans/club-shop.md). The database rules enforce it too. */
/** A line as words, as the refund emails name it: "Gala Dinner (Adult) – Ann". */
function lineLabel(i: ShopOrder['items'][number]): string {
  return `${i.productName} (${i.variantLabel})${i.attendeeName ? ` – ${i.attendeeName}` : ''}${i.childName ? ` – ${i.childName}` : ''}`;
}

export class ShopAdminApp {
  private readonly shop: SupabaseShopProvider;
  private tab: Tab = 'products';
  private products: ShopProduct[] = [];
  private orders: ShopOrder[] = [];
  private admins: AdminEntry[] = [];
  private draft: ProductDraft | null = null;
  private filter: ReportFilter = { includeRefunded: true };
  /** The refund pop-up: the order, what is ticked, and whether we are at the "Yes, refund" step. */
  private refunding: { orderId: string; choice: Record<string, number>; confirm: 'part' | 'all' | null; problem: string } | null = null;
  private confirmDelete = false;
  /** The order whose items are open in the pop-up. */
  private viewItems: string | null = null;
  private categories: ShopCategory[] = [];
  /** Long lists a page at a time: 10, 20, 50 or 100. */
  private pages = { orders: { page: 1, per: 20 }, report: { page: 1, per: 20 } };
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
      [this.products, this.orders, this.admins, this.categories] = await Promise.all([this.shop.products(), this.shop.orders(), this.shop.admins(), this.shop.categories()]);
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
        this.refunding = null;
        this.viewItems = null;
      }
      if (a === 'view-items') this.viewItems = el.dataset.id!;
      if (a === 'close-items' || a === 'refund-cancel') return this.closeDialog();
      if (a === 'delete-product') this.confirmDelete = true;
      if (a === 'keep-product') this.confirmDelete = false;
      if (a === 'confirm-delete') {
        const name = this.draft!.name;
        await this.shop.deleteProduct(this.draft!.id!);
        this.draft = null;
        this.confirmDelete = false;
        // Orders keep the product name; the database clears the link, so reload them too.
        [this.products, this.orders] = await Promise.all([this.shop.products(), this.shop.orders()]);
        this.say(`Deleted: ${name}. Its past orders stay, and Reports still list it as "${name} (removed)".`);
      }
      if (a === 'new-product') this.draft = blankDraft();
      if (a === 'edit-product') {
        const p = this.products.find((x) => x.id === el.dataset.id)!;
        this.draft = structuredClone(p);
      }
      if (a === 'cancel-product') this.draft = null;
      if (a === 'new-product' || a === 'edit-product' || a === 'cancel-product') this.confirmDelete = false;
      // An old 'Saved' message would be confusing on a form being edited.
      if (a === 'new-product' || a === 'edit-product') this.say('');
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
      if (a === 'refund') {
        const order = this.orders.find((o) => o.id === el.dataset.id)!;
        // One thing bought: straight to "Yes, refund". More than one: choose what to refund first.
        this.refunding = { orderId: order.id, choice: {}, confirm: canRefundPart(order) ? null : 'all', problem: '' };
      }
      if (a === 'refund-part' && this.refunding) {
        const order = this.orders.find((o) => o.id === this.refunding!.orderId)!;
        if (refundQuote(order, this.refunding.choice).totalPence > 0) Object.assign(this.refunding, { confirm: 'part', problem: '' });
        else this.refunding.problem = 'Tick what to refund first (or choose Refund whole order).';
      }
      if (a === 'refund-all' && this.refunding) Object.assign(this.refunding, { confirm: 'all', problem: '' });
      if (a === 'refund-back' && this.refunding) this.refunding.confirm = null;
      if (a === 'confirm-refund' && this.refunding) {
        const r = this.refunding;
        const order = this.orders.find((o) => o.id === r.orderId)!;
        const quote = refundQuote(order, r.confirm === 'all' ? 'all' : r.choice);
        if (r.confirm === 'all') await this.shop.refund(order.id);
        else
          await this.shop.refundItems(
            order.id,
            Object.entries(r.choice)
              .filter(([, q]) => q > 0)
              .map(([itemId, quantity]) => ({ itemId, quantity })),
          );
        this.refunding = null;
        this.say(
          `${orderNumber(order.number)}: ${gbp(quote.totalPence)} refunded${quote.fullyRefunded ? ' (the whole order)' : ''}. Stock and places are back, and ${order.fullName} has been emailed. (Pretend payments for now: with Stripe the money goes back to the card.)`,
        );
        [this.orders, this.products] = await Promise.all([this.shop.orders(), this.shop.products()]);
        this.render();
        this.root.querySelector<HTMLElement>('.sa-notice')?.focus();
        return;
      }
      if (a === 'remove-admin') {
        await this.shop.removeAdmin(el.dataset.id!);
        this.admins = await this.shop.admins();
        this.say('Admin removed.');
      }
      if (a === 'csv') this.download();
      if (a === 'page') {
        const list = this.pages[el.dataset.list as 'orders' | 'report'];
        list.page += Number(el.dataset.step);
      }
      if (a === 'resend') {
        const order = this.orders.find((o) => o.id === el.dataset.id)!;
        await this.shop.resendReceipt(order.id);
        this.say(`Confirmation email sent again to ${order.email} for ${orderNumber(order.number)}.`);
        this.orders = await this.shop.orders();
      }
      if (a === 'remove-category') {
        await this.shop.removeCategory(el.dataset.id!);
        [this.categories, this.products] = await Promise.all([this.shop.categories(), this.shop.products()]);
        this.say('Category removed. Its products are still in the shop, under their other categories.');
      }
    } catch (err) {
      const message = err instanceof ShopError ? err.message : 'Something went wrong.';
      if (this.refunding && (a.startsWith('refund') || a === 'confirm-refund')) {
        if (this.refunding) Object.assign(this.refunding, { problem: message, confirm: null });
        else this.say('', message);
      } else this.say('', message);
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
    const ticked = new Set(f.getAll('category').map(String));
    Object.assign(this.draft, {
      name: String(f.get('name') ?? '').trim(),
      categories: this.categories.filter((c) => ticked.has(c.id)),
      kind: (String(f.get('kind')) === 'item' ? 'item' : 'ticket') as ProductKind,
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
    if (el.dataset.refundItem && this.refunding) {
      const max = Number(el.dataset.max);
      const n = el.type === 'checkbox' ? (el.checked ? 1 : 0) : Math.max(0, Math.min(max, Math.round(Number(el.value) || 0)));
      this.refunding.choice[el.dataset.refundItem] = n;
      const order = this.orders.find((o) => o.id === this.refunding!.orderId)!;
      const quote = refundQuote(order, this.refunding.choice);
      const out = this.root.querySelector('[data-refund-quote]');
      if (out) out.textContent = quote.totalPence ? `Refund selected: ${gbp(quote.totalPence)}${quote.postagePence ? ` (including ${gbp(quote.postagePence)} postage, as nothing would be left)` : ''}` : 'Nothing ticked yet.';
      const button = this.root.querySelector<HTMLButtonElement>('[data-action="refund-part"]');
      if (button) button.textContent = `Refund selected (${gbp(quote.totalPence)})`;
      return;
    }
    if (el.dataset.perPage) {
      const list = this.pages[el.dataset.perPage as 'orders' | 'report'];
      list.per = Number(el.value);
      list.page = 1;
      this.render();
    }
    if (el.dataset.filter) {
      this.pages.report.page = 1;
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
          : !slugify(d.name)
            ? 'Use some letters or numbers in the name (it makes the web address).'
            : !(d.pricePence > 0)
              ? 'Enter a price above £0.'
              : !d.variants.length || d.variants.some((v) => !v.label)
                ? 'Give every option a name (e.g. Medium, Adult ticket).'
                : d.variants.some((v) => v.pricePence !== null && !(v.pricePence > 0))
                  ? 'An option price must be above £0, or blank to use the main price.'
                  : d.variants.some((v) => v.stock !== null && !Number.isFinite(v.stock))
                    ? 'Places or stock must be a whole number, or blank for no limit.'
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
      if (form.dataset.form === 'add-category') {
        const name = String(new FormData(form).get('name') ?? '');
        await this.shop.addCategory(name);
        this.categories = await this.shop.categories();
        this.say(`Category added: ${name.trim()}.`);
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
    const order = this.tab === 'orders' && this.viewItems ? this.orders.find((o) => o.id === this.viewItems) : undefined;
    const refunding = this.tab === 'orders' && this.refunding ? this.orders.find((o) => o.id === this.refunding!.orderId) : undefined;
    const dialogHtml = refunding ? this.refundDialog(refunding) : order ? this.itemsDialog(order) : '';
    this.root.innerHTML = `<div class="sa-tabs" role="tablist" aria-label="Shop admin">${tabs}</div>${msg}<div role="tabpanel" class="sa-panel">${panel}</div>${dialogHtml}`;
    const dialog = this.root.querySelector<HTMLDialogElement>('dialog.sa-dialog');
    if (dialog) {
      // Escape closes it too; so does a click on the dimmed page behind.
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        this.closeDialog();
      });
      dialog.addEventListener('click', (e) => {
        if (e.target === dialog) this.closeDialog();
      });
      dialog.showModal();
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    }
  }

  /** Closes the pop-up (items or refund) and puts focus back on the button that opened it. */
  private closeDialog(): void {
    const [action, id] = this.refunding ? ['refund', this.refunding.orderId] : ['view-items', this.viewItems];
    this.viewItems = null;
    this.refunding = null;
    this.render();
    this.root.querySelector<HTMLButtonElement>(`button[data-action="${action}"][data-id="${id}"]`)?.focus();
  }

  /**
   * Refund: choose single tickets or some of a kit line (when more than one was bought), or the
   * whole order; then "Yes, refund". The database works out and checks the amount.
   */
  private refundDialog(o: ShopOrder): string {
    const r = this.refunding!;
    const n = orderNumber(o.number);
    const all = refundQuote(o, 'all');
    const part = refundQuote(o, r.choice);
    const head = `<div class="sa-dialog__head"><h2 id="sa-dialog-title">Refund ${n}</h2><button class="btn btn--ghost-dark sa-small" type="button" data-action="refund-cancel">Close</button></div>
      <p class="muted">${esc(o.fullName)} · ${esc(o.email)} · paid ${gbp(o.totalPence)}${refundedPenceOf(o) ? ` · refunded so far ${gbp(refundedPenceOf(o))}` : ''}</p>
      ${r.problem ? `<p class="sa-problem" role="alert">${esc(r.problem)}</p>` : ''}`;
    const pretend = '<p class="muted">Pretend payments for now: no real money moves until Stripe is connected.</p>';
    if (r.confirm) {
      const quote = r.confirm === 'all' ? all : part;
      const what = o.items
        .map((i) => {
          const left = i.quantity - refundedUnits(o, i);
          const q = r.confirm === 'all' ? left : Math.min(left, r.choice[i.id ?? ''] ?? 0);
          return q > 0 ? `<li>${esc(lineLabel(i))}${i.quantity > 1 ? ` × ${q}` : ''}: ${gbp(i.unitPence * q)}</li>` : '';
        })
        .join('');
      const tickets = o.items.some((i) => i.kind === 'ticket');
      return `<dialog class="sa-dialog" aria-labelledby="sa-dialog-title" data-dialog="refund">${head}
        <p><strong>Refund ${gbp(quote.totalPence)} to ${esc(o.fullName)}'s card?</strong></p>
        <ul class="sa-refund-list">${what}${quote.postagePence ? `<li>Postage: ${gbp(quote.postagePence)}</li>` : ''}</ul>
        <p>Stock and places go back${tickets ? ', refunded tickets and entries are cancelled' : ''}, and ${esc(o.fullName)} gets a refund email.${quote.fullyRefunded ? ' Nothing will be left on this order.' : ''}</p>
        ${pretend}
        <p class="sa-buttons"><button class="btn btn--danger" type="button" data-action="confirm-refund" data-autofocus>${quote.fullyRefunded && r.confirm === 'all' ? `Yes, refund ${n} in full (${gbp(quote.totalPence)})` : `Yes, refund ${gbp(quote.totalPence)}`}</button>
          ${canRefundPart(o) ? '<button class="btn btn--ghost-dark" type="button" data-action="refund-back">Back</button>' : '<button class="btn btn--ghost-dark" type="button" data-action="refund-cancel">Keep the order</button>'}</p>
      </dialog>`;
    }
    const lines = o.items
      .map((i) => {
        const left = i.quantity - refundedUnits(o, i);
        const id = `sa-rf-${i.id}`;
        const price = i.quantity > 1 ? `${gbp(i.unitPence)} each` : gbp(i.unitPence);
        if (!left) return `<li class="muted">${esc(lineLabel(i))}${i.quantity > 1 ? ` × ${i.quantity}` : ''}: refunded</li>`;
        const done = i.quantity - left;
        if (left === 1)
          return `<li><label class="sa-check" for="${id}"><input type="checkbox" id="${id}" data-refund-item="${i.id}" data-max="1"${r.choice[i.id ?? ''] ? ' checked' : ''}> ${esc(lineLabel(i))} · ${price}${done ? ` <span class="muted">(${done} refunded already)</span>` : ''}</label></li>`;
        return `<li><label for="${id}">${esc(lineLabel(i))} · ${price} (${left} left)</label>
          <select id="${id}" data-refund-item="${i.id}" data-max="${left}">${Array.from({ length: left + 1 }, (_, k) => `<option value="${k}"${(r.choice[i.id ?? ''] ?? 0) === k ? ' selected' : ''}>${k === 0 ? 'None' : k}</option>`).join('')}</select></li>`;
      })
      .join('');
    return `<dialog class="sa-dialog" aria-labelledby="sa-dialog-title" data-dialog="refund">${head}
      <fieldset class="sa-group"><legend>Choose what to refund</legend><ul class="sa-refund-list">${lines}</ul></fieldset>
      <p data-refund-quote aria-live="polite">${part.totalPence ? `Refund selected: ${gbp(part.totalPence)}` : 'Nothing ticked yet.'}</p>
      <p class="muted">Postage (${gbp(o.postagePence)}) is refunded only when nothing is left on the order.</p>
      ${pretend}
      <p class="sa-buttons"><button class="btn btn--yellow" type="button" data-action="refund-part">Refund selected (${gbp(part.totalPence)})</button>
        <button class="btn btn--danger" type="button" data-action="refund-all">Refund whole order (${gbp(all.totalPence)})</button>
        <button class="btn btn--ghost-dark" type="button" data-action="refund-cancel">Cancel</button></p>
    </dialog>`;
  }

  /** Every item in an order, with ticket names, dietary needs and children, in a pop-up. */
  private itemsDialog(o: ShopOrder): string {
    const n = orderNumber(o.number);
    const rows = o.items
      .map((i) => {
        const details = [i.attendeeName && `Name: ${esc(i.attendeeName)}`, i.dietary && `Dietary: ${esc(i.dietary)}`, i.childName && `Child: ${esc(i.childName)} (${esc(i.childAgeGroup ?? '')})`].filter(Boolean).join('<br>');
        const done = refundedUnits(o, i);
        const state =
          done === i.quantity ? (i.kind === 'ticket' ? 'Cancelled (refunded)' : 'Refunded') : done ? `${done} of ${i.quantity} refunded` : i.kind === 'ticket' ? 'Confirmed' : '';
        return `<tr><th scope="row">${esc(i.productName)}</th><td>${esc(i.variantLabel)}</td><td class="num">${i.quantity}</td><td class="num">${gbp(i.unitPence * i.quantity)}</td><td>${details || '<span class="muted">–</span>'}</td><td>${state}</td></tr>`;
      })
      .join('');
    const count = o.items.reduce((s, i) => s + i.quantity, 0);
    return `<dialog class="sa-dialog" aria-labelledby="sa-dialog-title">
      <div class="sa-dialog__head"><h2 id="sa-dialog-title">Items in ${n}</h2><button class="btn btn--ghost-dark sa-small" type="button" data-action="close-items">Close</button></div>
      <p class="muted">${esc(o.fullName)} · ${esc(o.email)} · ${day(o.createdAt)} · ${count} item${count === 1 ? '' : 's'}</p>
      <div class="sa-table-wrap" tabindex="0" role="region" aria-label="Items in ${n}, scrolls sideways"><table class="sa-table">
        <thead><tr><th scope="col">Product</th><th scope="col">Option</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Amount</th><th scope="col">Ticket details</th><th scope="col">Status</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot>${o.postagePence ? `<tr><th scope="row" colspan="3">Postage</th><td class="num">${gbp(o.postagePence)}</td><td colspan="2"></td></tr>` : ''}<tr><th scope="row" colspan="3">Total</th><td class="num"><strong>${gbp(o.totalPence)}</strong></td><td colspan="2"></td></tr>${refundedPenceOf(o) ? `<tr><th scope="row" colspan="3">Refunded</th><td class="num">${gbp(refundedPenceOf(o))}</td><td colspan="2"></td></tr>` : ""}</tfoot>
      </table></div>
    </dialog>`;
  }

  private productsTab(): string {
    if (this.draft) return this.productForm(this.draft);
    // On sale first, then hidden; A to Z within each.
    const rows = [...this.products]
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
      .map((p) => {
        const left = p.variants.map((v) => `${esc(v.label)}${v.stock !== null ? ` (${v.stock} left)` : ''}`).join(', ');
        return `<tr><th scope="row">${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="" class="sa-thumb">` : ''}${esc(p.name)}</th><td>${p.categories.map((c) => esc(c.name)).join(', ') || '<span class="muted">None</span>'}</td><td class="num">${gbp(p.pricePence)}</td><td>${left}</td><td>${p.active ? 'On sale' : 'Hidden'}</td>
          <td><button class="btn btn--ghost-dark sa-small" type="button" data-action="edit-product" data-id="${p.id}">Edit<span class="visually-hidden"> ${esc(p.name)}</span></button></td></tr>`;
      })
      .join('');
    return `<p><button class="btn btn--yellow" type="button" data-action="new-product">Add a product</button></p>
      <div class="sa-table-wrap" tabindex="0" role="region" aria-label="Products, scrolls sideways"><table class="sa-table">
        <thead><tr><th scope="col">Product</th><th scope="col">Categories</th><th scope="col" class="num">Price</th><th scope="col">Options and stock</th><th scope="col">Status</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6">No products yet.</td></tr>'}</tbody></table></div>
      <section class="sa-categories" aria-labelledby="sa-cat-title"><h2 id="sa-cat-title">Categories</h2>
        <p class="muted">The sections of the shop. A product can be in several (tick them when adding or editing it).</p>
        <ul class="sa-admins">${this.categories
          .map((c) => {
            const n = this.products.filter((p) => p.categories.some((x) => x.id === c.id)).length;
            return `<li><span><strong>${esc(c.name)}</strong> <span class="muted">· ${n} product${n === 1 ? '' : 's'}</span></span><button class="btn btn--ghost-dark sa-small" type="button" data-action="remove-category" data-id="${c.id}">Remove<span class="visually-hidden"> ${esc(c.name)}</span></button></li>`;
          })
          .join('')}</ul>
        <form data-form="add-category" class="sa-form sa-inline" novalidate>
          <label for="sa-new-category">New category</label><input id="sa-new-category" name="name" maxlength="60" placeholder="e.g. Club camps, LMS">
          <button class="btn btn--navy" type="submit">Add category</button>
        </form>
      </section>`;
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
    const kinds = (Object.keys(KIND_LABEL) as ProductKind[]).map((k) => `<option value="${k}"${d.kind === k ? ' selected' : ''}>${KIND_LABEL[k]}</option>`).join('');
    const cats = this.categories
      .map((c) => `<label class="sa-check"><input type="checkbox" name="category" value="${c.id}"${d.categories.some((x) => x.id === c.id) ? ' checked' : ''}> ${esc(c.name)}</label>`)
      .join('');
    const check = (name: string, label: string, on: boolean) => `<label class="sa-check"><input type="checkbox" name="${name}"${on ? ' checked' : ''}> ${label}</label>`;
    return `<form data-form="product" class="sa-form" novalidate>
      <h2>${d.id ? `Edit ${esc(d.name)}` : 'Add a product'}</h2>
      <label for="sa-name">Name</label><input id="sa-name" name="name" value="${esc(d.name)}" maxlength="120">
      <label for="sa-kind">Type</label><select id="sa-kind" name="kind">${kinds}</select>
      <p class="muted">Items get packed and posted or collected; tickets and entries are confirmed by email straight away.</p>
      <fieldset class="sa-group"><legend>Categories (tick any)</legend>${cats || '<p class="muted">No categories yet: add them under the product list.</p>'}</fieldset>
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
      <p class="sa-buttons"><button class="btn btn--yellow" type="submit">Save product</button><button class="btn btn--ghost-dark" type="button" data-action="cancel-product">Cancel</button>${d.id && !this.confirmDelete ? '<button class="btn btn--ghost-dark sa-push" type="button" data-action="delete-product">Delete product</button>' : ''}</p>
      ${
        d.id && this.confirmDelete
          ? `<div class="sa-confirm" role="alert"><p><strong>Delete ${esc(d.name)} for good?</strong> It comes out of the shop and the admin list. Past orders, receipts and reports keep its name and price (Reports list it as "${esc(d.name)} (removed)"). To take it off sale for now, untick <em>On sale</em> and save instead.</p>
            <p class="sa-buttons"><button class="btn btn--danger" type="button" data-action="confirm-delete">Yes, delete ${esc(d.name)}</button><button class="btn btn--ghost-dark" type="button" data-action="keep-product">Keep it</button></p></div>`
          : ''
      }
    </form>`;
  }

  private ordersTab(): string {
    const todo = this.orders.filter((o) => o.status === 'paid' && needsPacking(o)).length;
    const page = paginate(this.orders, this.pages.orders.page, this.pages.orders.per);
    this.pages.orders.page = page.page;
    const rows = page.items
      .map((o) => {
        const n = orderNumber(o.number);
        const kit = needsPacking(o);
        const sent = o.receiptSentAt ? `<br><span class="muted">Email sent ${new Date(o.receiptSentAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>` : '';
        const items = o.items
          .map(
            (i) =>
              `${i.kind === 'ticket' ? (refundedUnits(o, i) === i.quantity ? '<span class="sa-tick sa-tick--off" aria-hidden="true">✗</span> ' : '<span class="sa-tick" aria-hidden="true">✓</span> ') : ''}${esc(i.productName)} (${esc(i.variantLabel)})${i.quantity > 1 ? ` × ${i.quantity}` : ''}${i.attendeeName ? ` – ${esc(i.attendeeName)}` : ''}${i.childName ? ` – ${esc(i.childName)}, ${esc(i.childAgeGroup ?? '')}` : ''}${i.kind === 'ticket' ? `<span class="visually-hidden"> (${refundedUnits(o, i) === i.quantity ? 'cancelled' : 'confirmed'})</span>` : i.kind === 'item' && refundedUnits(o, i) ? ` <span class="muted">(${refundedUnits(o, i)} refunded)</span>` : ''}`,
          )
          .join('<br>');
        const lines = o.items.length;
        const short =
          lines <= 1
            ? items
            : `<span class="sa-items">${esc(o.items[0]!.productName)} (${esc(o.items[0]!.variantLabel)})</span> <span class="muted">+ ${lines - 1} more</span><br><button class="btn btn--ghost-dark sa-small" type="button" data-action="view-items" data-id="${o.id}" aria-haspopup="dialog">View items<span class="visually-hidden"> in ${n}</span> (${lines})</button>`;
        const actions =
          o.status === 'refunded'
              ? ''
              : `${kit && o.status === 'paid' ? `<button class="btn btn--navy sa-small" type="button" data-action="status" data-status="packed" data-id="${o.id}">Mark packed<span class="visually-hidden"> ${n}</span></button>` : ''}
                 ${kit && o.status === 'packed' ? `<button class="btn btn--navy sa-small" type="button" data-action="status" data-status="fulfilled" data-id="${o.id}">Mark done<span class="visually-hidden"> ${n}</span></button>` : ''}
                 ${o.receiptSentAt ? `<button class="btn btn--ghost-dark sa-small" type="button" data-action="resend" data-id="${o.id}">Resend email<span class="visually-hidden"> ${n}</span></button>` : ''}
                 <button class="btn btn--ghost-dark sa-small" type="button" data-action="refund" data-id="${o.id}" aria-haspopup="dialog">Refund<span class="visually-hidden"> ${n}</span></button>`;
        return `<tr data-status="${o.status}"${kit && o.status === 'paid' ? ' data-todo' : ''}><th scope="row">${n}</th><td>${day(o.createdAt)}</td><td>${esc(o.fullName)}<br><span class="muted">${esc(o.email)}${o.phone ? `<br>${esc(o.phone)}` : ''}</span></td><td>${short}</td><td>${kit ? (o.delivery === 'post' ? 'Post' : 'Collect') : 'Email'}</td><td class="num">${gbp(o.totalPence)}</td><td>${orderStatusText(o)}${sent}</td><td class="sa-actions">${actions}</td></tr>`;
      })
      .join('');
    return `<p><strong>${todo}</strong> kit order${todo === 1 ? '' : 's'} to pack · ${this.orders.length} orders in all. Tickets and entries are confirmed by email when paid.</p>
      ${this.pager('orders', page)}
      <div class="sa-table-wrap" tabindex="0" role="region" aria-label="Orders, scrolls sideways"><table class="sa-table">
        <thead><tr><th scope="col">Order</th><th scope="col">Date</th><th scope="col">Buyer</th><th scope="col">Items</th><th scope="col">Delivery</th><th scope="col" class="num">Total</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="8">No orders yet.</td></tr>'}</tbody></table></div>
      ${this.pager('orders', page, true)}`;
  }

  /** Show 10, 20, 50 or 100 a page, with Previous and Next. */
  private pager(list: 'orders' | 'report', page: ReturnType<typeof paginate>, bottom = false): string {
    const per = this.pages[list].per;
    const id = `sa-per-${list}${bottom ? '-b' : ''}`;
    return `<div class="sa-pager">
      ${bottom ? '' : `<label for="${id}">Show</label><select id="${id}" data-per-page="${list}">${[10, 20, 50, 100].map((n) => `<option${n === per ? ' selected' : ''}>${n}</option>`).join('')}</select><span>a page</span>`}
      <span class="sa-pager__count">Showing ${page.from}–${page.to} of ${page.total}</span>
      <button class="btn btn--ghost-dark sa-small" type="button" data-action="page" data-list="${list}" data-step="-1"${page.page <= 1 ? ' disabled' : ''}>Previous<span class="visually-hidden"> page</span></button>
      <button class="btn btn--ghost-dark sa-small" type="button" data-action="page" data-list="${list}" data-step="1"${page.page >= page.pages ? ' disabled' : ''}>Next<span class="visually-hidden"> page</span></button>
    </div>`;
  }

  private reportsTab(): string {
    const report = new ShopReport(this.orders);
    const f = this.filter;
    const t = report.totals(f);
    const rows = report.rows(f);
    const page = paginate(rows, this.pages.report.page, this.pages.report.per);
    this.pages.report.page = page.page;
    const productOptions = report
      .productChoices(this.products)
      .map((c) => `<option value="${esc(c.value)}"${f.productId === c.value ? ' selected' : ''}>${esc(c.label)}</option>`)
      .join('');
    const tile = (label: string, value: string) => `<div class="sa-tile"><dt>${label}</dt><dd>${value}</dd></div>`;
    const max = Math.max(1, ...t.byMonth.map((m) => m.salesPence));
    return `<div class="sa-filters">
        <label for="sa-f-product">Product or event</label><select id="sa-f-product" data-filter="productId"><option value="">All products</option>${productOptions}</select>
        <label for="sa-f-from">From</label><input id="sa-f-from" type="date" data-filter="from" value="${f.from ?? ''}">
        <label for="sa-f-to">To</label><input id="sa-f-to" type="date" data-filter="to" value="${f.to ?? ''}">
        <label class="sa-check"><input type="checkbox" data-filter="includeRefunded"${f.includeRefunded !== false ? ' checked' : ''}> Include refunds in the list</label>
      </div>
      <dl class="sa-tiles">${tile('Sales (kept)', gbp(t.salesPence))}${tile('Orders', String(t.orders))}${tile('Refunded', gbp(t.refundedPence))}${tile('Lines below', String(rows.length))}</dl>
      <h3>By product</h3>
      <div class="sa-table-wrap"><table class="sa-table"><thead><tr><th scope="col">Product</th><th scope="col" class="num">Sold</th><th scope="col" class="num">Sales</th></tr></thead>
        <tbody>${t.byProduct.map((p) => `<tr><th scope="row">${esc(p.product)}</th><td class="num">${p.quantity}</td><td class="num">${gbp(p.salesPence)}</td></tr>`).join('') || '<tr><td colspan="3">No sales.</td></tr>'}</tbody></table></div>
      <h3>By month</h3>
      <ul class="sa-bars">${t.byMonth.map((m) => `<li><span>${monthName(m.month)}</span><span class="sa-bar"><span style="width:${(m.salesPence / max) * 100}%"></span></span><span class="num">${gbp(m.salesPence)}</span></li>`).join('') || '<li class="muted">No sales.</li>'}</ul>
      <h3>Who bought what</h3>
      <p><button class="btn btn--yellow" type="button" data-action="csv">Download CSV</button> <span class="muted">(every matching line, not just this page)</span></p>
      ${this.pager('report', page)}
      <div class="sa-table-wrap sa-who" tabindex="0" role="region" aria-label="Who bought what, scrolls sideways"><table class="sa-table">
        <thead><tr><th scope="col">Order</th><th scope="col">Date</th><th scope="col">Buyer</th><th scope="col">Email</th><th scope="col">Mobile</th><th scope="col">Product</th><th scope="col">Option</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Amount</th><th scope="col">Ticket name</th><th scope="col">Dietary</th><th scope="col">Child</th><th scope="col">Status</th></tr></thead>
        <tbody>${
          page.items
            .map(
              (r) =>
                `<tr><th scope="row">${r.order}</th><td>${r.date}</td><td>${esc(r.buyer)}</td><td>${esc(r.email)}</td><td>${esc(r.phone)}</td><td>${esc(r.product)}</td><td>${esc(r.option)}</td><td class="num">${r.quantity}</td><td class="num">${gbp(r.amountPence)}</td><td>${esc(r.attendee)}</td><td>${esc(r.dietary)}</td><td>${r.child ? `${esc(r.child)} (${esc(r.ageGroup)})` : ''}</td><td>${r.status === 'refunded' ? (r.kind === 'ticket' ? 'Refunded – cancelled' : 'Refunded') : r.kind === 'ticket' ? 'Confirmed' : r.status === 'fulfilled' ? 'Done' : r.status === 'packed' ? 'Packed' : 'Paid: to do'}</td></tr>`,
            )
            .join('') || '<tr><td colspan="13">No orders match.</td></tr>'
        }</tbody></table></div>
      ${this.pager('report', page, true)}`;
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
