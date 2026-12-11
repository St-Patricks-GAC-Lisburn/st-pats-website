import { readFileSync } from 'node:fs';
import { expect, test as base } from '@playwright/test';
import { LocalSupabase } from '../api/LocalSupabase';
import { Mailbox } from '../api/Mailbox';
import { AccountPage } from '../pages/AccountPage';
import { ClubShopPage, ShopAdminPage } from '../pages/ClubShopPage';

/**
 * The club shop against a local Supabase (docs/plans/club-shop.md). Run with `npm run test:e2e:auth`.
 * Each test makes its own products and accounts (unique names), so tests never clash.
 */
const test = base.extend<{ shop: ClubShopPage; admin: ShopAdminPage; account: AccountPage; mailbox: Mailbox; db: LocalSupabase; tag: string }>({
  shop: async ({ page }, use) => use(new ClubShopPage(page)),
  admin: async ({ page }, use) => use(new ShopAdminPage(page)),
  account: async ({ page }, use) => use(new AccountPage(page)),
  mailbox: async ({ request }, use) => use(new Mailbox(request)),
  tag: async ({}, use, info) => use(`${info.project.name}-${Date.now()}-${info.retry}`),
  db: async ({ tag }, use) => {
    const db = new LocalSupabase();
    await use(db);
    await db.cleanup(tag);
  },
});

async function testProducts(db: LocalSupabase, tag: string) {
  const jersey = await db.product({ slug: `jersey-${tag}`, name: `Test Jersey ${tag}`, category: 'kit', pricePence: 3420, options: [{ label: 'Medium', stock: 5 }, { label: 'Large', stock: 0 }] });
  const gala = await db.product({ slug: `gala-${tag}`, name: `Test Gala ${tag}`, category: 'events', pricePence: 4500, asksAttendeeName: true, asksDietary: true, options: [{ label: 'Adult ticket', stock: 50 }] });
  const camp = await db.product({ slug: `camp-${tag}`, name: `Test Camp ${tag}`, category: 'camps', pricePence: 2500, asksChild: true, options: [{ label: 'Camp place', stock: 10 }] });
  return { jersey, gala, camp };
}

test.describe('club shop: buying', () => {
  test('a guest buys kit and gala tickets, pays and gets a receipt; stock goes down', async ({ shop, mailbox, db, tag }) => {
    const { jersey } = await testProducts(db, tag);
    const email = `guest.${tag}@example.com`;
    await shop.open();
    await expect(shop.card(`Test Jersey ${tag}`)).toContainText('£34.20');

    await shop.openProduct(`Test Jersey ${tag}`);
    await expect(shop.app.getByLabel('Option').locator('option', { hasText: 'Large' })).toBeDisabled();
    await shop.add('Medium', 1);
    await shop.open();
    await shop.openProduct(`Test Gala ${tag}`);
    await shop.add(null, 2);

    await shop.openBasket();
    await shop.fillNth('Name on ticket', 0, 'Ann Guest');
    await shop.fillNth('Dietary needs (optional)', 0, 'Vegetarian');
    await shop.fillNth('Name on ticket', 1, 'Bob Guest');
    await shop.checkout({ name: 'Ann Guest', email, phone: '07700 900123' }, '4242 4242 4242 4242', true);

    await expect(shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ })).toBeVisible();
    await expect(shop.app).toContainText('£127.70'); // 34.20 + 2 × 45.00 + 3.50 postage
    const receipt = await mailbox.latestTo(email);
    expect(receipt.subject).toMatch(/^Your St Pats order SP-\d+$/);
    expect(receipt.html).toContain(`Test Gala ${tag}`);
    expect(receipt.html).toContain('Bob Guest');
    expect(await db.stock(jersey.variants.Medium!)).toBe(4);
  });

  test('checkout explains what is missing; a declined card takes nothing', async ({ shop, db, tag }) => {
    const { camp } = await testProducts(db, tag);
    await shop.open();
    await shop.openProduct(`Test Camp ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    await shop.checkout({ name: 'Cat Parent', email: '' });
    await expect(shop.problem).toContainText('Enter an email address for your receipt.');
    await expect(shop.problem).toContainText("Enter the child's name and age group for each place");
    await shop.fillNth("Child's name", 0, 'Óisín');
    await shop.app.getByLabel('Age group').first().selectOption('U10');
    await shop.checkout({ name: 'Cat Parent', email: `cat.${tag}@example.com` }, '4000 0000 0000 0002');
    await expect(shop.problem).toHaveText('Your card was declined.');
    expect(await db.stock(camp.variants['Camp place']!)).toBe(10);
  });

  test('a guest who signs up later with the same email sees their orders in My account', async ({ shop, account, mailbox, page, db, tag }) => {
    await testProducts(db, tag);
    const email = `later.${tag}@example.com`;
    await shop.open();
    await shop.openProduct(`Test Jersey ${tag}`);
    await shop.add('Medium', 1);
    await shop.openBasket();
    await shop.checkout({ name: 'Later Member', email });
    const heading = shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ });
    await expect(heading).toBeVisible();
    const number = (await heading.textContent())!.match(/SP-\d+/)![0];
    await mailbox.latestTo(email); // the receipt

    await account.open();
    await account.requestLinkAndWait(email);
    await page.goto(await mailbox.signInLink(email));
    await account.giveDetails('Later Member');
    const orders = account.app.locator('.account-orders');
    await expect(orders).toContainText(number);
    await expect(orders).toContainText(`Test Jersey ${tag}`);
  });
});

test('an account deleted elsewhere is signed out quietly (no nameless header)', async ({ account, db, page, tag }) => {
  const email = `deleted.${tag}@example.com`;
  const id = await db.account(email, 'Gone2027a', 'Soon Gone');
  await account.open();
  await account.signInWithPassword(email, 'Gone2027a');
  await expect(account.headerMember).toBeVisible();
  await db.deleteAccount(id);
  await page.goto('/club-shop/');
  await expect(account.headerSignIn).toBeVisible();
  await expect(account.headerMember).toBeHidden();
});

test.describe('club shop: admin', () => {
  test('only admins get the admin screens', async ({ admin, account, db, tag }) => {
    const email = `not.admin.${tag}@example.com`;
    await db.account(email, 'Member2027', 'Not Admin');
    await admin.open();
    await expect(admin.app).toContainText('Sign in with an admin account');
    await account.open();
    await account.signInWithPassword(email, 'Member2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await admin.open();
    await expect(admin.app).toContainText("Your account isn't a shop admin");
    await expect(admin.app.getByRole('tab')).toHaveCount(0);
  });

  test('an admin adds a product with a picture; it sells; reports show who bought; refund; CSV; add an admin', async ({ admin, account, shop, page, db, tag }) => {
    const adminEmail = `admin.${tag}@example.com`;
    await db.account(adminEmail, 'Admin2027', 'Shop Admin', true);
    await db.account(`helper.${tag}@example.com`, 'Helper2027', 'Helper Person');
    await account.open();
    await account.signInWithPassword(adminEmail, 'Admin2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await admin.open();

    // Add an event with a picture and two ticket types.
    await admin.tab('Products');
    await admin.app.getByRole('button', { name: 'Add a product' }).click();
    await admin.app.getByLabel('Name', { exact: true }).fill(`Gala Night ${tag}`);
    await admin.app.getByLabel('Type').selectOption('ticket');
    await admin.app.getByRole('checkbox', { name: 'Events' }).check();
    await admin.app.getByLabel('Description').fill('Dinner and awards.');
    await admin.app.getByLabel('Price (£)').fill('40');
    await admin.app.getByLabel('Picture').setInputFiles('public/images/crest-104.png');
    await expect(admin.app.locator('.sa-preview img')).toBeVisible();
    await admin.app.getByLabel('Ask for a name on each ticket').check();
    await admin.app.getByLabel('Ask about dietary needs').check();
    await admin.app.getByLabel('Option name').first().fill('Adult');
    await admin.app.getByLabel('Places or stock (blank for no limit)').first().fill('80');
    await admin.app.getByRole('button', { name: 'Add another option' }).click();
    await admin.app.getByLabel('Option name').nth(1).fill('Under 18');
    await admin.app.getByLabel('Option price (£, blank for the main price)').nth(1).fill('20');
    await admin.app.getByRole('button', { name: 'Save product' }).click();
    await expect(admin.notice).toContainText(`Saved: Gala Night ${tag}`);

    // It's in the shop with its picture; a guest buys an Under 18 ticket.
    await shop.open();
    await expect(shop.card(`Gala Night ${tag}`).locator('img')).toBeVisible();
    await shop.openProduct(`Gala Night ${tag}`);
    await shop.add('Under 18 (£20.00)', 1);
    await shop.openBasket();
    await shop.fillNth('Name on ticket', 0, 'Young Guest');
    await shop.checkout({ name: 'Parent Buyer', email: `parent.${tag}@example.com`, phone: '07700 900456' });
    const number = (await shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ }).textContent())!.match(/SP-\d+/)![0];

    // Reports: who bought, filtered by the product.
    await admin.open();
    await admin.tab('Reports');
    await admin.app.getByLabel('Product or event').selectOption({ label: `Gala Night ${tag}` });
    const who = admin.app.locator('.sa-who');
    await expect(who).toContainText('Parent Buyer');
    await expect(who).toContainText(`parent.${tag}@example.com`);
    await expect(who).toContainText('07700 900456');
    await expect(who).toContainText('Young Guest');
    await expect(admin.app.locator('.sa-tiles')).toContainText('£20.00');
    const download = page.waitForEvent('download');
    await admin.app.getByRole('button', { name: 'Download CSV' }).click();
    const csv = readFileSync((await (await download).path())!, 'utf8');
    expect(csv).toContain(`${number},`);
    expect(csv).toContain('Young Guest');

    // Orders: mark done, then refund (with a confirm step).
    await admin.tab('Orders');
    await admin.orderRow(number).getByRole('button', { name: 'Refund' }).click();
    await admin.app.getByRole('button', { name: `Yes, refund ${number}` }).click();
    await expect(admin.orderRow(number)).toContainText('Refunded');

    // Admins: make the helper an admin by email.
    await admin.tab('Admins');
    await admin.app.getByLabel('Email of an existing account').fill(`helper.${tag}@example.com`);
    await admin.app.getByRole('button', { name: 'Make admin' }).click();
    await expect(admin.app.locator('.sa-admins')).toContainText('Helper Person');
  });

  test('admin screens are accessible and fit a phone', async ({ admin, account, db, tag }) => {
    const adminEmail = `a11y.admin.${tag}@example.com`;
    await db.account(adminEmail, 'Admin2027', 'A11y Admin', true);
    await account.open();
    await account.signInWithPassword(adminEmail, 'Admin2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await admin.open();
    for (const t of ['Products', 'Orders', 'Reports', 'Admins']) {
      await admin.tab(t);
      expect(await admin.sidewaysScroll(), t).toBe(0);
      expect(await admin.accessibilityProblems(), t).toEqual([]);
    }
  });

  test('shop pages are accessible and fit a phone', async ({ shop, db, tag }) => {
    await testProducts(db, tag);
    await shop.open();
    expect(await shop.sidewaysScroll()).toBe(0);
    expect(await shop.accessibilityProblems()).toEqual([]);
    await shop.openProduct(`Test Gala ${tag}`);
    expect(await shop.accessibilityProblems()).toEqual([]);
    await shop.add(null, 1);
    await shop.openBasket();
    expect(await shop.sidewaysScroll()).toBe(0);
    expect(await shop.accessibilityProblems()).toEqual([]);
  });

  test('categories named by admins; a product in two shows in both; removing a category keeps the product', async ({ admin, account, shop, db, tag }) => {
    const adminEmail = `cats.admin.${tag}@example.com`;
    await db.account(adminEmail, 'Admin2027', 'Cat Admin', true);
    await db.product({ slug: `raffle-${tag}`, name: `Test Raffle ${tag}`, category: 'fundraisers', pricePence: 500, options: [{ label: 'Ticket', stock: null }] });
    await account.open();
    await account.signInWithPassword(adminEmail, 'Admin2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await admin.open();
    await admin.app.getByLabel('New category').fill(`Raffles ${tag}`);
    await admin.app.getByRole('button', { name: 'Add category' }).click();
    await expect(admin.notice).toContainText(`Category added: Raffles ${tag}`);

    await admin.app.getByRole('button', { name: `Edit Test Raffle ${tag}` }).click();
    await admin.app.getByRole('checkbox', { name: `Raffles ${tag}` }).check();
    await admin.app.getByRole('button', { name: 'Save product' }).click();
    await expect(admin.notice).toContainText('Saved');

    await shop.open();
    await expect(shop.app.locator('section', { has: shop.page.getByRole('heading', { name: 'Fundraisers', exact: true }) })).toContainText(`Test Raffle ${tag}`);
    await expect(shop.app.locator('section', { has: shop.page.getByRole('heading', { name: `Raffles ${tag}`, exact: true }) })).toContainText(`Test Raffle ${tag}`);

    await admin.open();
    await admin.app.getByRole('button', { name: `Remove Raffles ${tag}` }).click();
    await expect(admin.notice).toContainText('Category removed');
    await shop.open();
    await expect(shop.card(`Test Raffle ${tag}`).first()).toBeVisible();
    await expect(shop.page.getByRole('heading', { name: `Raffles ${tag}` })).toHaveCount(0);
  });

  test('tickets: confirmed by email straight away (no packing); resend; a refund cancels the entry', async ({ admin, account, shop, mailbox, db, tag }) => {
    const adminEmail = `tickets.admin.${tag}@example.com`;
    await db.account(adminEmail, 'Admin2027', 'Ticket Admin', true);
    await db.product({ slug: `lms-${tag}`, name: `Test LMS ${tag}`, category: 'fundraisers', pricePence: 1000, asksAttendeeName: true, options: [{ label: 'Entry', stock: null }] });
    const email = `entrant.${tag}@example.com`;
    await shop.open();
    await shop.openProduct(`Test LMS ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    await shop.fillNth('Name on ticket', 0, 'Eve Entrant');
    await shop.checkout({ name: 'Eve Entrant', email });
    const number = (await shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ }).textContent())!.match(/SP-\d+/)![0];
    await mailbox.latestTo(email);

    await account.open();
    await account.signInWithPassword(adminEmail, 'Admin2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await admin.open();
    await admin.tab('Orders');
    const row = admin.orderRow(number);
    await expect(row).toContainText('Confirmed');
    await expect(row).toContainText('Email sent');
    await expect(row).toContainText('Eve Entrant (confirmed)');
    await expect(row.getByRole('button', { name: /Mark packed/ })).toHaveCount(0);
    await row.getByRole('button', { name: 'Resend email' }).click();
    await expect(admin.notice).toContainText(`Confirmation email sent again to ${email}`);
    expect((await mailbox.latestTo(email)).subject).toBe(`Your St Pats order ${number}`);

    await admin.orderRow(number).getByRole('button', { name: 'Refund' }).click();
    await admin.app.getByRole('button', { name: `Yes, refund ${number}` }).click();
    await expect(admin.orderRow(number)).toContainText('Refunded – entry cancelled');
    await expect(admin.orderRow(number)).toContainText('(cancelled)');
  });

  test('long lists show 10, 20, 50 or 100 a page', async ({ admin, account, db, tag }) => {
    const adminEmail = `pages.admin.${tag}@example.com`;
    await db.account(adminEmail, 'Admin2027', 'Page Admin', true);
    await account.open();
    await account.signInWithPassword(adminEmail, 'Admin2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await admin.open();
    await admin.tab('Orders');
    const total = Number((await admin.app.locator('.sa-pager__count').first().textContent())!.match(/of (\d+)/)![1]);
    test.skip(total <= 10, 'needs more than 10 orders in the local shop (npm run shop:demo)');
    await admin.app.getByLabel('Show').selectOption('10');
    await expect(admin.app.locator('.sa-table tbody tr')).toHaveCount(10);
    await expect(admin.app.locator('.sa-pager__count').first()).toHaveText(`Showing 1–10 of ${total}`);
    await admin.app.getByRole('button', { name: 'Next page' }).first().click();
    await expect(admin.app.locator('.sa-pager__count').first()).toHaveText(`Showing 11–${Math.min(20, total)} of ${total}`);
    await admin.tab('Reports');
    await admin.app.getByLabel('Show').selectOption('50');
    await expect(admin.app.locator('.sa-who tbody tr')).toHaveCount(Math.min(50, Number((await admin.app.locator('.sa-pager__count').first().textContent())!.match(/of (\d+)/)![1])));
  });

  test('orders with several items stay short: View items opens them all in a pop-up; Close or Escape shuts it', async ({ admin, account, shop, page, db, tag }) => {
    const adminEmail = `items.admin.${tag}@example.com`;
    await db.account(adminEmail, 'Admin2027', 'Items Admin', true);
    await testProducts(db, tag);
    await shop.open();
    await shop.openProduct(`Test Gala ${tag}`);
    await shop.add(null, 3);
    await shop.open();
    await shop.openProduct(`Test Jersey ${tag}`);
    await shop.add('Medium', 1);
    await shop.openBasket();
    for (const [i, n] of ['Ann Items', 'Bob Items', 'Cat Items'].entries()) await shop.fillNth('Name on ticket', i, n);
    await shop.fillNth('Dietary needs (optional)', 1, 'Gluten free');
    await shop.checkout({ name: 'Ann Items', email: `items.buyer.${tag}@example.com` }, '4242 4242 4242 4242', true);
    const number = (await shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ }).textContent())!.match(/SP-\d+/)![0];

    await account.open();
    await account.signInWithPassword(adminEmail, 'Admin2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await admin.open();
    await admin.tab('Orders');
    const row = admin.orderRow(number);
    // One line and a button, not every ticket.
    await expect(row).toContainText('+ 3 more');
    await expect(row).not.toContainText('Bob Items');
    const view = row.getByRole('button', { name: `View items in ${number} (4)` });

    await view.click();
    const dialog = page.getByRole('dialog', { name: `Items in ${number}` });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('tbody tr')).toHaveCount(4);
    for (const t of ['Name: Ann Items', 'Name: Bob Items', 'Dietary: Gluten free', 'Name: Cat Items', `Test Jersey ${tag}`, 'Confirmed', 'Postage', '£172.70']) await expect(dialog).toContainText(t);
    expect(await admin.accessibilityProblems()).toEqual([]);
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    await expect(view).toBeFocused();

    await view.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(view).toBeFocused();
  });

  test('a deleted product still reports: its sales, buyers and CSV lines stay', async ({ admin, account, shop, page, db, tag }) => {
    const adminEmail = `gone.admin.${tag}@example.com`;
    await db.account(adminEmail, 'Admin2027', 'Gone Admin', true);
    await testProducts(db, tag);
    await shop.open();
    await shop.openProduct(`Test Camp ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    await shop.fillNth("Child's name", 0, 'Róisín Gone');
    await shop.app.getByLabel('Age group').first().selectOption('U10');
    await shop.checkout({ name: 'Gone Parent', email: `gone.buyer.${tag}@example.com`, phone: '07700 900789' });
    const number = (await shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ }).textContent())!.match(/SP-\d+/)![0];

    await account.open();
    await account.signInWithPassword(adminEmail, 'Admin2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await admin.open();
    await admin.app.getByRole('button', { name: `Edit Test Camp ${tag}` }).click();
    await admin.app.getByRole('button', { name: 'Delete product' }).click();
    await expect(admin.app.getByRole('alert')).toContainText('untick On sale');
    await admin.app.getByRole('button', { name: `Yes, delete Test Camp ${tag}` }).click();
    await expect(admin.notice).toContainText(`Deleted: Test Camp ${tag}`);
    await expect(admin.app.getByRole('button', { name: `Edit Test Camp ${tag}` })).toHaveCount(0);

    await admin.tab('Orders');
    await expect(admin.orderRow(number)).toContainText(`Test Camp ${tag}`);
    await admin.tab('Reports');
    await admin.app.getByLabel('Product or event').selectOption({ label: `Test Camp ${tag} (removed)` });
    await expect(admin.app.locator('.sa-tiles')).toContainText('£25.00');
    const who = admin.app.locator('.sa-who');
    await expect(who).toContainText('Gone Parent');
    await expect(who).toContainText('07700 900789');
    await expect(who).toContainText('Róisín Gone (U10)');
    const download = page.waitForEvent('download');
    await admin.app.getByRole('button', { name: 'Download CSV' }).click();
    const csv = readFileSync((await (await download).path())!, 'utf8');
    expect(csv).toContain(`${number},`);
    expect(csv).toContain(`Test Camp ${tag},Camp place,1,25.00`);
  });
});
