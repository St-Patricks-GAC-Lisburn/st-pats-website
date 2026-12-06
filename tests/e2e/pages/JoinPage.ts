import type { Locator } from '@playwright/test';
import { BasePage } from './BasePage';

/** One person in the family membership form. */
export class MemberRow {
  constructor(readonly root: Locator) {}

  get name(): Locator {
    return this.root.locator('[data-role="name"]');
  }

  get dateOfBirth(): Locator {
    return this.root.locator('[data-role="dob"]');
  }

  get membershipType(): Locator {
    return this.root.locator('select');
  }

  /** Turns off the browser's own "required" check, so the form's own validation can be tested. */
  async skipBrowserRequiredCheck(): Promise<void> {
    await this.dateOfBirth.evaluate((el: HTMLInputElement) => (el.required = false));
  }
}

/** /join/: family membership form with the live price quote. */
export class JoinPage extends BasePage {
  protected readonly path = '/join/';

  get members(): Locator {
    return this.page.locator('#member-list .member');
  }

  member(index: number): MemberRow {
    return new MemberRow(this.members.nth(index));
  }

  get quote(): Locator {
    return this.page.locator('#quote');
  }

  get quoteTotal(): Locator {
    return this.page.locator('#quote .total');
  }

  get errors(): Locator {
    return this.page.locator('#form-errors');
  }

  /** The hidden field that carries every member to the Netlify email. */
  get membersField(): Locator {
    return this.page.locator('#members-field');
  }

  async addMembers(count: number): Promise<void> {
    for (let i = 0; i < count; i++) await this.page.locator('#add-member').click();
  }

  /** The family registration form (the footer has its own newsletter form with similar fields). */
  get form(): Locator {
    return this.page.locator('form[name="family-membership"]');
  }

  async fillContact(name: string, email: string): Promise<void> {
    await this.form.locator('input[name="contact-name"]').fill(name);
    await this.form.locator('input[name="email"]').fill(email);
    await this.form.locator('input[name="consent"]').check();
  }

  async submit(): Promise<void> {
    await this.form.locator('button[type="submit"]').click();
  }
}
