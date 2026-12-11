import type { Locator } from '@playwright/test';
import { BasePage } from './BasePage';

/** The member account page (/account/): sign in by email link, first-time details, my account. */
export class AccountPage extends BasePage {
  protected readonly path = '/account/';

  get app(): Locator {
    return this.page.locator('#account-app');
  }

  get problem(): Locator {
    return this.app.getByRole('alert');
  }

  get notice(): Locator {
    return this.app.getByRole('status');
  }

  async requestLink(email: string): Promise<void> {
    await this.app.getByLabel('Email address').fill(email);
    await this.app.getByRole('button', { name: 'Email me a sign-in link and code' }).click();
  }

  /** Asks for a link and waits until the page says it's sent. */
  async requestLinkAndWait(email: string): Promise<void> {
    await this.requestLink(email);
    await this.app.getByRole('heading', { name: 'Check your email' }).waitFor();
  }

  async signInWithPassword(email: string, password: string): Promise<void> {
    await this.app.getByLabel('Email address').fill(email);
    await this.app.getByLabel('Password', { exact: true }).fill(password);
    await this.app.getByRole('button', { name: 'Sign in', exact: true }).click();
  }

  /** On the "Check your email" step: type the 6-digit code instead of clicking the link. */
  async enterCode(code: string): Promise<void> {
    await this.app.getByLabel('6-digit code').fill(code);
    await this.app.getByRole('button', { name: 'Sign in with code' }).click();
  }

  get changePasswordButton(): Locator {
    return this.app.getByRole('button', { name: 'Change password' });
  }

  async setPassword(password: string, again = password): Promise<void> {
    // The boxes only show after 'Change password' (they stay open after a mistake).
    const box = this.app.getByLabel('New password', { exact: true });
    await this.changePasswordButton.or(box).first().waitFor();
    if (await this.changePasswordButton.isVisible()) await this.changePasswordButton.click();
    await box.fill(password);
    await this.app.getByLabel('New password again').fill(again);
    await this.app.getByRole('button', { name: 'Save password' }).click();
  }

  async giveDetails(name: string, adult = true, newsletter = false): Promise<void> {
    await this.app.getByLabel('Your name').fill(name);
    if (adult) await this.app.getByLabel("I'm 18 or over").check();
    if (newsletter) await this.app.getByLabel(/Send me the club newsletter/).check();
    await this.app.getByRole('button', { name: 'Save and continue' }).click();
  }

  async changeName(name: string): Promise<void> {
    await this.app.getByLabel('Name', { exact: true }).fill(name);
    await this.app.getByRole('button', { name: 'Save name' }).click();
  }

  /** The 'Delete my account' section (closed until opened). */
  get deleteSection(): Locator {
    return this.app.locator('summary', { hasText: 'Delete my account' });
  }

  async signOut(): Promise<void> {
    await this.app.getByRole('button', { name: 'Sign out' }).click();
  }

  async deleteAccount(): Promise<void> {
    await this.deleteSection.click();
    await this.app.getByLabel('I understand this deletes my account and details').check();
    await this.app.getByRole('button', { name: 'Delete my account permanently' }).click();
  }

  // Header (every page)

  get siteHeader(): Locator {
    return this.page.locator('.site-header');
  }

  /** Signed out: the header's Sign in link. */
  get headerSignIn(): Locator {
    return this.siteHeader.getByRole('link', { name: 'Sign in' });
  }

  /** Signed in: the header button with the member's name, which opens their menu. */
  get headerMember(): Locator {
    return this.siteHeader.locator('.member-nav__button');
  }

  async openMemberMenu(): Promise<void> {
    await this.headerMember.click();
  }

  async signOutFromHeader(): Promise<void> {
    await this.openMemberMenu();
    await this.siteHeader.getByRole('button', { name: 'Sign out' }).click();
  }

  // Newsletter

  get newsletterChoice(): Locator {
    return this.app.getByLabel('Send me the club newsletter');
  }

  get footerNewsletter(): Locator {
    return this.page.locator('.newsletter');
  }
}
