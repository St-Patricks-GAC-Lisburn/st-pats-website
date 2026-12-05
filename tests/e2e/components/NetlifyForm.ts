import type { Locator, Page } from '@playwright/test';

/** A form handled by Netlify Forms (contact, volunteer, family membership). */
export class NetlifyForm {
  readonly root: Locator;

  constructor(page: Page) {
    this.root = page.locator('form[data-netlify="true"]');
  }

  get formNameField(): Locator {
    return this.root.locator('input[name="form-name"]');
  }

  get subjectField(): Locator {
    return this.root.locator('input[name="subject"]');
  }
}
