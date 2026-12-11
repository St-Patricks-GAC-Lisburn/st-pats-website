import type { AccountState } from '../../services/AccountService';
import { AccountService } from '../../services/AccountService';
import { SupabaseAuthProvider } from '../../providers/auth/SupabaseAuthProvider';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The /account/ page in the browser: draws each step of the AccountService flow. */
export class AccountApp {
  private readonly account: AccountService;
  private state: AccountState = { step: 'signed-out' };

  constructor(
    private readonly root: HTMLElement,
    url: string,
    anonKey: string,
  ) {
    this.account = new AccountService(new SupabaseAuthProvider(url, anonKey), `${window.location.origin}/account/`);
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
    this.show(await this.account.start());
    // Tidy a sign-in link's details out of the address bar.
    if (window.location.hash) history.replaceState(null, '', window.location.pathname);
  }

  private async submit(form: HTMLFormElement): Promise<void> {
    const f = new FormData(form);
    this.busy(form);
    switch (form.dataset.form) {
      case 'sign-in':
        return this.show(await this.account.requestLink(String(f.get('email') ?? '')));
      case 'details':
        return this.show(await this.account.saveDetails(String(f.get('name') ?? ''), f.get('adult') === 'on'));
      case 'name':
        return this.show(await this.account.changeName(String(f.get('name') ?? '')));
      case 'delete':
        return this.show(await this.account.deleteAccount());
    }
  }

  private async click(action: string): Promise<void> {
    if (action === 'sign-out') this.show(await this.account.signOut());
    if (action === 'different-email') this.show({ step: 'signed-out' });
  }

  private busy(form: HTMLFormElement): void {
    form.querySelectorAll('button').forEach((b) => (b.disabled = true));
  }

  private show(state: AccountState): void {
    this.state = state;
    this.root.innerHTML = this.html();
    // Move focus to the new step's heading, so screen readers announce it.
    this.root.querySelector<HTMLElement>('h2')?.focus();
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
          <h2 id="account-title" tabindex="-1">Sign in</h2>
          ${this.messages()}
          <p>We'll email you a link to sign in. No password needed.</p>
          <form data-form="sign-in" novalidate>
            <label for="account-email">Email address</label>
            <input id="account-email" name="email" type="email" autocomplete="email" inputmode="email" required>
            <button class="btn btn--yellow" type="submit">Email me a sign-in link</button>
          </form>
          <p class="muted">New here? The same link makes your account. Accounts are for adults; parents can hold one for their family.</p>
        </section>`;
      case 'link-sent':
        return `<section class="account-card" aria-labelledby="account-title">
          <h2 id="account-title" tabindex="-1">Check your email</h2>
          <p>We've sent a sign-in link to <strong>${esc(s.email)}</strong>. Open it on any device to sign in. It works once and expires after an hour.</p>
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
          <p class="muted">Coming soon: your fundraiser entries (such as Last Man Standing) and your shop orders.</p>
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
