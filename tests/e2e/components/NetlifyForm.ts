import type { Locator, Page } from '@playwright/test';

/** A form handled by Netlify Forms (contact, volunteer, family membership, newsletter), found by its name. */
export class NetlifyForm {
  constructor(private readonly page: Page) {}

  form(name: string): Locator {
    return this.page.locator(`form[data-netlify="true"][name="${name}"]`);
  }

  formNameField(name: string): Locator {
    return this.form(name).locator('input[name="form-name"]');
  }

  subjectField(name: string): Locator {
    return this.form(name).locator('input[name="subject"]');
  }

  field(formName: string, label: string): Locator {
    return this.form(formName).getByLabel(label, { exact: true });
  }
}
