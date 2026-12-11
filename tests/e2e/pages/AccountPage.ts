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
    await this.app.getByRole('button', { name: 'Email me a sign-in link' }).click();
  }

  async giveDetails(name: string, adult = true): Promise<void> {
    await this.app.getByLabel('Your name').fill(name);
    if (adult) await this.app.getByLabel("I'm 18 or over").check();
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
}
