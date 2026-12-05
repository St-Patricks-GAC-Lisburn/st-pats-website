import type { Locator } from '@playwright/test';
import { BasePage } from './BasePage';

/** /shop/: categories, products and the lotto. */
export class ShopPage extends BasePage {
  protected readonly path = '/shop/';

  async categoryHeadings(): Promise<string[]> {
    return this.page.locator('.cats > li > h2').allTextContents();
  }

  get comingSoonCategory(): Locator {
    return this.page.locator('.cat--coming');
  }

  get productImages(): Locator {
    return this.page.locator('.products img');
  }

  productLink(name: RegExp | string): Locator {
    return this.page.getByRole('link', { name });
  }
}

/** /shop/<slug>/: one product, with the link to buy on GoDaddy. */
export class ProductPage extends BasePage {
  protected readonly path = '/shop/';

  async openProduct(slug: string): Promise<void> {
    await this.open(`/shop/${slug}/`);
  }

  get price(): Locator {
    return this.page.locator('.price');
  }

  get image(): Locator {
    return this.page.locator('.product__image');
  }

  get buyLink(): Locator {
    return this.page.getByRole('link', { name: 'Choose your size and buy' });
  }
}
