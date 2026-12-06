import type { Locator, Page } from '@playwright/test';

/** The site header: the menu button on phones and the navigation links. */
export class SiteHeader {
  constructor(private readonly page: Page) {}

  get menuButton(): Locator {
    return this.page.locator('.menu-toggle');
  }

  navLink(name: string): Locator {
    return this.page.locator('#site-nav').getByRole('link', { name, exact: true });
  }

  async toggleMenu(): Promise<void> {
    await this.menuButton.click();
  }
}
