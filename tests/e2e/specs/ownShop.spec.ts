import { readFileSync } from 'node:fs';
import { expect, test } from '../fixtures';

test.describe('own shop prototype', () => {
  test('buy a jersey: basket, a declined card, then paid; the admin packs, sees it in the reports and refunds', async ({ shopPrototype }) => {
    const errors = shopPrototype.watchForErrors();
    await shopPrototype.open();

    // Customers never see the admin.
    await expect(shopPrototype.tab('Shop admin')).toHaveCount(0);
    await expect(shopPrototype.card('Training Half-Zip').locator('option[value="Age 11-12"]')).toBeDisabled();

    await shopPrototype.addToBasket('Club Jersey', 'Medium');
    await expect(shopPrototype.message).toHaveText('Added Club Jersey (Medium) to your basket.');
    await shopPrototype.tab('Basket (1)').click();
    await shopPrototype.page.getByLabel('Post (£3.50)').check();
    await expect(shopPrototype.page.locator('.sp-total')).toContainText('£37.70');

    await shopPrototype.pay('4000 0000 0000 0002');
    await expect(shopPrototype.message).toHaveText('Your card was declined.');
    await expect(shopPrototype.tab('Basket (1)')).toBeVisible();

    await shopPrototype.page.getByLabel('Test card number').fill('4242 4242 4242 4242');
    await shopPrototype.page.getByRole('button', { name: 'Pay £37.70' }).click();
    await expect(shopPrototype.page.getByRole('heading', { name: 'Thank you: order SP-1001' })).toBeVisible();
    await expect(shopPrototype.tab('Basket (0)')).toBeVisible();

    await shopPrototype.signInAsAdmin();
    const order = shopPrototype.order('SP-1001');
    await expect(order).toContainText('Club Jersey (Medium)');
    await expect(order).toContainText('Paid: to pack');
    await order.getByRole('button', { name: 'Mark packed' }).click();
    await shopPrototype.order('SP-1001').getByRole('button', { name: 'Mark posted' }).click();
    await expect(shopPrototype.order('SP-1001')).toContainText('Posted');

    await shopPrototype.press('Stock and prices');
    await expect(shopPrototype.stockItem('Club Jersey').getByLabel('Medium')).toHaveValue('9');

    await shopPrototype.press('Reports');
    await expect(shopPrototype.tile('Sales')).toHaveText('£37.70');
    await expect(shopPrototype.tile('Orders')).toHaveText('1');
    const download = shopPrototype.page.waitForEvent('download');
    await shopPrototype.press('Download all orders (CSV)');
    const file = await download;
    expect(file.suggestedFilename()).toBe('st-pats-shop-orders.csv');
    expect(readFileSync((await file.path())!, 'utf8')).toContain('SP-1001,');

    await shopPrototype.press('Orders');
    await shopPrototype.order('SP-1001').getByRole('button', { name: 'Refund' }).click();
    await expect(shopPrototype.message).toContainText('refunded through Stripe');
    await shopPrototype.press('Stock and prices');
    await expect(shopPrototype.stockItem('Club Jersey').getByLabel('Medium')).toHaveValue('10');
    expect(errors).toEqual([]);
  });

  test('the admin hides a product and changes stock; customers see it straight away', async ({ shopPrototype }) => {
    await shopPrototype.open();
    await shopPrototype.signInAsAdmin();
    await shopPrototype.press('Stock and prices');
    const calendar = shopPrototype.stockItem('Club Calendar 2027');
    await calendar.getByLabel('Stock').fill('2');
    await calendar.getByRole('button', { name: 'Save' }).click();
    const g4mo = shopPrototype.stockItem('G4MO Entry Fee');
    await g4mo.getByLabel('Hide from the shop').check();
    await g4mo.getByRole('button', { name: 'Save' }).click();
    await shopPrototype.tab('Shop').click();
    await expect(shopPrototype.card('G4MO Entry Fee')).toHaveCount(0);
    await expect(shopPrototype.card('Club Calendar 2027')).toContainText('2 left');
  });

  test('reports with three months of example orders; every screen is accessible and fits a phone', async ({ shopPrototype }) => {
    await shopPrototype.open();
    await shopPrototype.press('Load 3 months of example orders');
    await shopPrototype.signInAsAdmin();
    await expect(shopPrototype.page.locator('.sp-table tbody tr')).toHaveCount(48);
    await shopPrototype.press('Reports');
    await expect(shopPrototype.page.locator('.sp-bars li')).toHaveCount(3);
    await shopPrototype.page.getByLabel('Period').selectOption('2026-10');
    await expect(shopPrototype.page.locator('.sp-bars li')).toHaveCount(1);
    for (const view of ['Orders', 'Stock and prices', 'Reports']) {
      await shopPrototype.press(view);
      expect(await shopPrototype.sidewaysScroll(), view).toBe(0);
      expect(await shopPrototype.accessibilityProblems(), view).toEqual([]);
    }
    await shopPrototype.tab('Shop').click();
    await shopPrototype.addToBasket('Club Socks', 'Adult');
    await shopPrototype.tab(/Basket/).click();
    for (const tab of ['Shop', /Basket/]) {
      await shopPrototype.tab(tab).click();
      expect(await shopPrototype.sidewaysScroll()).toBe(0);
      expect(await shopPrototype.accessibilityProblems()).toEqual([]);
    }
  });
});
