import type { Locator } from '@playwright/test';
import { BasePage } from './BasePage';

/** The own-shop prototype (/shop-prototype/): shop, basket and checkout, and the shop admin. */
export class ShopPrototypePage extends BasePage {
  protected readonly path = '/shop-prototype/';

  get message(): Locator {
    return this.page.locator('#sp-message');
  }

  tab(name: string | RegExp): Locator {
    return this.page.getByRole('tab', { name, exact: typeof name === 'string' });
  }

  card(name: string): Locator {
    return this.page.locator('.sp-card', { has: this.page.getByRole('heading', { name, exact: true }) });
  }

  async addToBasket(name: string, size?: string): Promise<void> {
    const card = this.card(name);
    if (size) await card.getByLabel('Size').selectOption(size);
    await card.getByRole('button', { name: 'Add to basket' }).click();
  }

  async pay(card: string, details = { name: 'Test Buyer', email: 'buyer@example.com' }): Promise<void> {
    const form = this.checkoutForm;
    await form.getByLabel('Name').fill(details.name);
    await form.getByLabel('Email for your receipt').fill(details.email);
    await form.getByLabel('Test card number').fill(card);
    await form.getByRole('button', { name: /^Pay £/ }).click();
  }

  get checkoutForm(): Locator {
    return this.page.locator('#checkout');
  }

  async press(name: string | RegExp): Promise<void> {
    await this.page.getByRole('button', { name, exact: typeof name === 'string' }).click();
  }

  async signInAsAdmin(): Promise<void> {
    await this.press('Pretend: sign in as shop admin');
  }

  order(id: string): Locator {
    return this.page.locator(`tr[data-order="${id}"]`);
  }

  stockItem(name: string): Locator {
    return this.page.locator('.stock-item', { has: this.page.getByRole('heading', { name, exact: true }) });
  }

  tile(label: string): Locator {
    return this.page.locator('.sp-tile', { hasText: label }).locator('dd');
  }
}
