import { expect, test } from '../fixtures';

test.describe('shop (fixed test products)', () => {
  test('shows only categories with something on sale, then coming soon, then the lotto', async ({ shopPage }) => {
    await shopPage.open();
    expect(await shopPage.categoryHeadings()).toEqual(['Events and tickets', 'Draws and raffles', 'Club gear', 'G4MO', 'More from the club shop', 'Camps', 'Club lotto']);
    await expect(shopPage.comingSoonCategory).toContainText('Coming 2027');
  });

  test('products list with prices, link to their own page, and show photos only when approved', async ({ shopPage }) => {
    await shopPage.open();
    const jersey = shopPage.productLink(/Club Jersey/);
    await expect(jersey).toHaveAttribute('href', '/shop/club-jersey/');
    await expect(jersey).toContainText('£34.20');
    await expect(shopPage.productImages).toHaveCount(1);
    await expect(shopPage.productLink(/Christmas Raffle/)).toContainText('From £5.00');
  });

  test('a product page shows its details; buying (and choosing a size) happens on the GoDaddy store', async ({ shopPage, productPage }) => {
    await shopPage.open();
    await shopPage.productLink(/Club Jersey/).click();
    await expect(productPage.page).toHaveURL(/\/shop\/club-jersey\/$/);
    await expect(productPage.heading).toHaveText('Club Jersey');
    await expect(productPage.price).toHaveText('£34.20');
    await expect(productPage.image).toBeVisible();
    await expect(productPage.buyLink).toHaveAttribute('href', 'https://naomh-padraig.com/club-online-shop/ols/products/club-jersey');
  });

  test('a product without a photo shows its price range', async ({ productPage }) => {
    await productPage.openProduct('christmas-raffle');
    await expect(productPage.price).toHaveText('From £5.00');
    await expect(productPage.image).toHaveCount(0);
  });

  test('the home page says what is on sale', async ({ homePage }) => {
    await homePage.open();
    await expect(homePage.shopCard).toContainText('On sale now:');
  });
});
