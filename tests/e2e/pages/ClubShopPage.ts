import type { Locator } from '@playwright/test';
import { BasePage } from './BasePage';

/** The club's own shop (/club-shop/): products, basket and checkout. */
export class ClubShopPage extends BasePage {
  protected readonly path = '/club-shop/';

  get app(): Locator {
    return this.page.locator('#club-shop');
  }

  get problem(): Locator {
    return this.app.getByRole('alert');
  }

  card(name: string): Locator {
    return this.app.locator('.cs-card', { has: this.page.getByRole('heading', { name, exact: true }) });
  }

  async openProduct(name: string): Promise<void> {
    await this.card(name).getByRole('link', { name: 'View' }).click();
    await this.app.getByRole('heading', { level: 2, name, exact: true }).waitFor();
  }

  async add(option: string | null, quantity = 1): Promise<void> {
    if (option) await this.app.getByLabel('Option').selectOption({ label: option });
    await this.app.getByLabel('Quantity').fill(String(quantity));
    await this.app.getByRole('button', { name: 'Add to basket' }).click();
  }

  async openBasket(): Promise<void> {
    await this.app.getByRole('link', { name: /^Basket/ }).click();
    await this.app.getByRole('heading', { name: 'Your basket' }).waitFor();
  }

  /** Fills the n-th field with this label in the basket (ticket details repeat per ticket). */
  async fillNth(label: string, n: number, value: string): Promise<void> {
    await this.app.getByLabel(label, { exact: true }).nth(n).fill(value);
  }

  async checkout(buyer: { name: string; email: string; phone?: string }, card = '4242 4242 4242 4242', post = false): Promise<void> {
    if (post) await this.app.getByRole('radio', { name: /Post/ }).check();
    await this.app.getByLabel('Your name').fill(buyer.name);
    await this.app.getByLabel('Email for your receipt').fill(buyer.email);
    await this.app.getByLabel('Mobile (optional)').fill(buyer.phone ?? '');
    await this.app.getByLabel('Test card number').fill(card);
    await this.app.getByRole('button', { name: /^Pay £/ }).click();
  }
}

/** Shop admin (/club-shop/admin/): products, orders, reports, admins. */
export class ShopAdminPage extends BasePage {
  protected readonly path = '/club-shop/admin/';

  get app(): Locator {
    return this.page.locator('#shop-admin');
  }

  get notice(): Locator {
    return this.app.getByRole('status');
  }

  get problem(): Locator {
    return this.app.getByRole('alert');
  }

  async tab(name: string): Promise<void> {
    await this.app.getByRole('tab', { name }).click();
  }

  orderRow(number: string): Locator {
    return this.app.locator('tr', { hasText: number });
  }
}
