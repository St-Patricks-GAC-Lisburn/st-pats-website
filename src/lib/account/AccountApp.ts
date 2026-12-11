import type { AccountState } from '../../services/AccountService';
import { AccountService } from '../../services/AccountService';
import { announceMember, memberProvider, onMemberChange } from './memberSession';
import { SupabaseShopProvider } from '../../providers/shop/SupabaseShopProvider';
import { gbp, orderNumber, orderStatusText, refundedUnits, type ShopOrder } from '../../domain/shop/ClubShop';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The /account/ page in the browser: draws each step of the AccountService flow. */
export class AccountApp {
  private readonly account: AccountService;
  private state: AccountState = { step: 'signed-out' };
  /** A save in progress: outside updates (header, footer) wait until it finishes. */
  private saving = false;
  /** The password boxes show only after "Change password". */
  private passwordOpen = false;
  /** The member's shop orders (their own and earlier guest orders with their email); loaded once. */
  private orders: ShopOrder[] | null = null;

  constructor(private readonly root: HTMLElement) {
    this.account = new AccountService(memberProvider()!, `${window.location.origin}/account/`);
  }

  async start(): Promise<void> {
    this.root.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.submit(e.target as HTMLFormElement);
    });
    this.root.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
      if (button) void this.click(button.dataset.action!);
    });
    this.root.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.id === 'account-newsletter') void this.newsletter(box.checked);
    });
    // Signed out from the header menu: show the sign-in form here too.
    onMemberChange((profile) => {
      if (this.saving) return;
      if (!profile && (this.state.step === 'signed-in' || this.state.step === 'needs-details')) {
        this.show({ step: 'signed-out', notice: "You're signed out." }, false);
      }
      if (profile && this.state.step === 'signed-in' && profile.newsletter !== this.state.profile.newsletter) {
        this.show({ step: 'signed-in', profile }, false);
      }
    });
    this.show(await this.account.start());
    // Tidy a sign-in link's details out of the address bar.
    if (window.location.hash) history.replaceState(null, '', window.location.pathname);
  }

  private async submit(form: HTMLFormElement): Promise<void> {
    const f = new FormData(form);
    this.busy(form);
    switch (form.dataset.form) {
      case 'password':
        return this.show(await this.account.signInWithPassword(String(f.get('email') ?? ''), String(f.get('password') ?? '')));
      case 'code':
        return this.show(await this.account.verifyCode(String(f.get('code') ?? '')));
      case 'set-password': {
        const state = await this.account.setPassword(String(f.get('password') ?? ''), String(f.get('again') ?? ''));
        // Saved: close the boxes. A mistake: keep them open to fix it.
        this.passwordOpen = 'problem' in state && Boolean(state.problem);
        return this.show(state);
      }
      case 'details':
        return this.show(await this.account.saveDetails(String(f.get('name') ?? ''), f.get('adult') === 'on', f.get('newsletter') === 'on'));
      case 'name':
        return this.show(await this.account.changeName(String(f.get('name') ?? '')));
      case 'delete':
        return this.show(await this.account.deleteAccount());
    }
  }

  private async click(action: string): Promise<void> {
    if (action === 'change-password' || action === 'cancel-password') {
      this.passwordOpen = action === 'change-password';
      const { step } = this.state;
      if (step === 'signed-in') this.show({ step, profile: this.state.profile }, false);
      if (this.passwordOpen) this.root.querySelector<HTMLInputElement>('#account-new-password')?.focus();
      else this.root.querySelector<HTMLButtonElement>('[data-action="change-password"]')?.focus();
      return;
    }
    if (action === 'email-link') {
      const email = this.root.querySelector<HTMLInputElement>('#account-email')?.value ?? '';
      this.root.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.disabled = true));
      this.show(await this.account.requestLink(email));
    }
    if (action === 'sign-out') this.show(await this.account.signOut());
    if (action === 'different-email') this.show({ step: 'signed-out' });
  }

  private async newsletter(on: boolean): Promise<void> {
    const box = this.root.querySelector<HTMLInputElement>('#account-newsletter');
    if (box) box.disabled = true;
    this.saving = true;
    const state = await this.account.setNewsletter(on);
    this.saving = false;
    this.show(state);
    this.root.querySelector<HTMLInputElement>('#account-newsletter')?.focus();
  }

  private busy(form: HTMLFormElement): void {
    form.querySelectorAll('button').forEach((b) => (b.disabled = true));
  }

  /** Draws a step; tells the header and footer who is signed in (unless they told us). */
  private show(state: AccountState, announce = true): void {
    const stepChanged = state.step !== this.state.step;
    // Keep the email address someone typed when the sign-in form is drawn again (e.g. a wrong password).
    const typedEmail = this.root.querySelector<HTMLInputElement>('#account-email')?.value ?? '';
    this.state = state;
    this.root.innerHTML = this.html();
    const emailBox = this.root.querySelector<HTMLInputElement>('#account-email');
    if (emailBox && !emailBox.value) emailBox.value = typedEmail;
    if (stepChanged) {
      // A new step: move focus to its heading, so screen readers announce it.
      this.root.querySelector<HTMLElement>('h2')?.focus();
    } else {
      // Same step: bring the message into view (it may be above the form that was used).
      this.root.querySelector<HTMLElement>('[role="alert"], [role="status"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
    if (state.step === 'signed-in' && this.orders === null) void this.loadOrders(state.profile.id, state.profile.email);
    if (state.step !== 'signed-in') this.orders = null;
    if (!announce) return;
    if (state.step === 'signed-in' || state.step === 'needs-details') announceMember(state.profile);
    if (state.step === 'signed-out' || state.step === 'deleted') announceMember(null);
  }

  private async loadOrders(userId: string, email: string): Promise<void> {
    try {
      const all = await new SupabaseShopProvider(memberProvider()!.client).orders();
      // Admins can see every order; My account shows only this member's.
      this.orders = all.filter((o) => o.email === email.toLowerCase() || o.userId === userId);
    } catch {
      this.orders = [];
    }
    const box = this.root.querySelector('.account-orders');
    if (box) box.outerHTML = this.ordersHtml();
  }

  private ordersHtml(): string {
    const list =
      this.orders === null
        ? '<p class="muted">Loading your orders…</p>'
        : !this.orders.length
          ? '<p class="muted">No orders yet. Anything you buy in the club shop with this email shows here, including tickets.</p>'
          : `<ul class="account-order-list">${this.orders
              .map(
                (o) => `<li><strong>${orderNumber(o.number)}</strong> · ${new Date(o.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${gbp(o.totalPence)} · ${orderStatusText(o)}
                  <ul>${o.items.map((i) => `<li>${esc(i.productName)} (${esc(i.variantLabel)})${i.quantity > 1 ? ` × ${i.quantity}` : ''}${i.attendeeName ? ` – ${esc(i.attendeeName)}` : ''}${i.childName ? ` – ${esc(i.childName)}` : ''}${refundedUnits(o, i) === i.quantity ? ' <em>(refunded)</em>' : refundedUnits(o, i) ? ` <em>(${refundedUnits(o, i)} refunded)</em>` : ''}</li>`).join('')}</ul></li>`,
              )
              .join('')}</ul>`;
    return `<section class="account-orders" aria-labelledby="account-orders-title"><h3 id="account-orders-title">My orders and tickets</h3>${list}</section>`;
  }

  private messages(): string {
    const s = this.state as { problem?: string; notice?: string };
    return `${s.problem ? `<p class="account-problem" role="alert">${esc(s.problem)}</p>` : ''}${s.notice ? `<p class="account-notice" role="status">${esc(s.notice)}</p>` : ''}`;
  }

  private html(): string {
    const s = this.state;
    switch (s.step) {
      case 'signed-out':
        return `<section class="account-card" aria-labelledby="account-title">
          <h2 id="account-title" tabindex="-1">Sign in or create an account</h2>
          ${this.messages()}
          <form data-form="password" novalidate>
            <label for="account-email">Email address</label>
            <input id="account-email" name="email" type="email" autocomplete="username" inputmode="email" required>
            <label for="account-password">Password</label>
            <input id="account-password" name="password" type="password" autocomplete="current-password" aria-describedby="account-password-hint">
            <p class="muted" id="account-password-hint">If you've set one in My account.</p>
            <button class="btn btn--yellow" type="submit">Sign in</button>
            <p class="account-or"><span>or</span></p>
            <button class="btn btn--ghost-dark" type="button" data-action="email-link">Email me a sign-in link and code</button>
            <p class="muted">New here, or forgotten your password? Enter your email and we'll send you a link and a 6-digit code. No password needed.</p>
          </form>
          <p class="muted">Accounts are for adults; parents can hold one for their family.</p>
        </section>`;
      case 'link-sent':
        return `<section class="account-card" aria-labelledby="account-title">
          <h2 id="account-title" tabindex="-1">Check your email</h2>
          ${this.messages()}
          <p>We've sent an email to <strong>${esc(s.email)}</strong> with a sign-in link and a 6-digit code. Click the link on any device, or type the code here. Both work once and expire after an hour.</p>
          <form data-form="code" class="account-code" novalidate>
            <label for="account-code">6-digit code</label>
            <input id="account-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7">
            <button class="btn btn--yellow" type="submit">Sign in with code</button>
          </form>
          <p class="muted">Nothing there after a few minutes? Check your spam or junk folder.</p>
          <p><button class="btn btn--ghost-dark" type="button" data-action="different-email">Use a different email</button></p>
        </section>`;
      case 'needs-details':
        return `<section class="account-card" aria-labelledby="account-title">
          <h2 id="account-title" tabindex="-1">Welcome to St Pats</h2>
          ${this.messages()}
          <p>You're signed in as <strong>${esc(s.profile.email)}</strong>. Just two things before you start.</p>
          <form data-form="details" novalidate>
            <label for="account-name">Your name</label>
            <input id="account-name" name="name" autocomplete="name" maxlength="80" value="${esc(s.profile.fullName ?? '')}" required>
            <label class="account-check"><input type="checkbox" name="adult"> I'm 18 or over</label>
            <label class="account-check"><input type="checkbox" name="newsletter"> Send me the club newsletter (optional)</label>
            <button class="btn btn--yellow" type="submit">Save and continue</button>
          </form>
        </section>`;
      case 'signed-in':
        return `<section class="account-card" aria-labelledby="account-title">
          <h2 id="account-title" tabindex="-1">Hello, ${esc(s.profile.fullName ?? '')}</h2>
          ${this.messages()}
          <dl class="account-details"><dt>Email</dt><dd>${esc(s.profile.email)}</dd></dl>
          <form data-form="name" class="account-inline" novalidate>
            <label for="account-name">Name</label>
            <input id="account-name" name="name" autocomplete="name" maxlength="80" value="${esc(s.profile.fullName ?? '')}">
            <button class="btn btn--navy" type="submit">Save name</button>
          </form>
          <fieldset class="account-newsletter">
            <legend>Club newsletter</legend>
            <label class="account-check"><input id="account-newsletter" type="checkbox"${s.profile.newsletter ? ' checked' : ''}> Send me the club newsletter</label>
            <p class="muted">Club news, fixtures and events by email. One setting per account, so you'll only ever get one copy. Every email has an unsubscribe link too.</p>
          </fieldset>
          ${this.passwordOpen ? `<form data-form="set-password" class="account-password" id="account-password-form" novalidate>
            <fieldset>
              <legend>Change password</legend>
              <p class="muted">Set a password to sign in with your email and password. Email links and codes still work too.</p>
              <label for="account-new-password">New password</label>
              <input id="account-new-password" name="password" type="password" autocomplete="new-password" aria-describedby="account-password-rules">
              <label for="account-new-password-again">New password again</label>
              <input id="account-new-password-again" name="again" type="password" autocomplete="new-password">
              <p class="muted" id="account-password-rules">At least 8 characters, with a letter and a number.</p>
              <p class="account-buttons">
                <button class="btn btn--navy" type="submit">Save password</button>
                <button class="btn btn--ghost-dark" type="button" data-action="cancel-password">Cancel</button>
              </p>
            </fieldset>
          </form>` : `<div class="account-password-closed">
            <p><strong>Password</strong><br><span class="muted">Sign in with your email and password, or a link or code.</span></p>
            <button class="btn btn--ghost-dark" type="button" data-action="change-password" aria-expanded="false" aria-controls="account-password-form">Change password</button>
          </div>`}
          ${this.ordersHtml()}
          <p><button class="btn btn--ghost-dark" type="button" data-action="sign-out">Sign out</button></p>
          <details class="account-delete">
            <summary>Delete my account</summary>
            <p>This removes your website account and your name and email from it. It doesn't change your club membership on Foireann.</p>
            <form data-form="delete">
              <label class="account-check"><input type="checkbox" name="sure" required> I understand this deletes my account and details</label>
              <button class="btn btn--danger" type="submit">Delete my account permanently</button>
            </form>
          </details>
        </section>`;
      case 'deleted':
        return `<section class="account-card" aria-labelledby="account-title">
          <h2 id="account-title" tabindex="-1">Your account has been deleted</h2>
          <p>Your website account and its details are gone. You can make a new one at any time.</p>
          <p><a class="btn btn--navy" href="/">Back to the home page</a></p>
        </section>`;
    }
  }
}
