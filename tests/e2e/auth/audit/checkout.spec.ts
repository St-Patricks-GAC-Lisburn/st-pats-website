import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test as base, type Page } from '@playwright/test';
import { LocalSupabase } from '../../api/LocalSupabase';
import { AccountPage } from '../../pages/AccountPage';
import { ClubShopPage } from '../../pages/ClubShopPage';

/** The local public (anon) key, as the site uses it. */
const ANON = /ANON_KEY="?([^"\r\n]+)/.exec(execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))![1]!;
const anonClient = () => createClient(process.env.LOCAL_SUPABASE_URL!, ANON, { auth: { persistSession: false } });

/**
 * Audit (auditor 2): checkout, basket, stock and money. Runs against the shared preview on 4400
 * (.tmp/playwright.audit.config.ts). Bugs it found are fixed; their tests ("Was a bug") now guard them.
 */
const test = base.extend<{ shop: ClubShopPage; db: LocalSupabase; sql: SupabaseClient; tag: string }>({
  shop: async ({ page }, use) => use(new ClubShopPage(page)),
  tag: async ({}, use, info) => use(`audc-${info.project.name}-${Date.now()}-${info.workerIndex}-${info.repeatEachIndex}-${info.retry}`),
  db: async ({ tag }, use) => {
    const db = new LocalSupabase();
    await use(db);
    await db.cleanup(tag);
  },
  // Direct service access for checks LocalSupabase doesn't offer (local only).
  sql: async ({}, use) => {
    const url = process.env.LOCAL_SUPABASE_URL!;
    if (!/127\.0\.0\.1|localhost/.test(url)) throw new Error('local only');
    await use(createClient(url, process.env.LOCAL_SUPABASE_SERVICE_KEY!, { auth: { persistSession: false } }));
  },
});

type Order = { id: string; number: number; user_id: string | null; total_pence: number; postage_pence: number; delivery: string; status: string; shop_order_items: { unit_pence: number; quantity: number; attendee_name: string | null; dietary: string | null }[] };

async function ordersFor(sql: SupabaseClient, email: string): Promise<Order[]> {
  const { data, error } = await sql.from('shop_orders').select('*, shop_order_items(*)').eq('email', email.toLowerCase());
  if (error) throw error;
  return data as Order[];
}

/** Every order: total = sum(unit × qty) + postage. */
function addsUp(o: Order): boolean {
  return o.total_pence === o.shop_order_items.reduce((n, i) => n + i.unit_pence * i.quantity, 0) + o.postage_pence;
}

async function payLabel(page: Page): Promise<string> {
  return (await page.locator('#club-shop').getByRole('button', { name: /^Pay £/ }).textContent())!.trim();
}

const doneNumber = async (shop: ClubShopPage) => {
  const h = shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ });
  await expect(h).toBeVisible();
  return (await h.textContent())!.match(/SP-(\d+)/)![1]!;
};

test.describe('audit: basket', () => {
  test('add, merge, remove, reload; option prices; postage only for posted kit', async ({ shop, db, sql, tag, page }) => {
    const kit = await db.product({ slug: `kit-${tag}`, name: `Audit Kit ${tag}`, category: 'kit', pricePence: 1000, options: [{ label: 'S', stock: 10 }, { label: 'XL', stock: 10 }] });
    await sql.from('shop_variants').update({ price_pence: 1250 }).eq('id', kit.variants.XL!);
    await db.product({ slug: `lms-${tag}`, name: `Audit LMS ${tag}`, category: 'fundraisers', pricePence: 1000, options: [{ label: 'Entry', stock: null }] });
    const postage = (await sql.from('shop_settings').select('postage_pence').single()).data!.postage_pence as number;

    await shop.open();
    await shop.openProduct(`Audit Kit ${tag}`);
    await shop.app.getByLabel('Option').selectOption(kit.variants.XL!);
    await shop.app.getByLabel('Quantity').fill('2');
    await shop.app.getByRole('button', { name: 'Add to basket' }).click();
    await shop.app.getByLabel('Option').selectOption(kit.variants.XL!);
    await shop.app.getByLabel('Quantity').fill('1');
    await shop.app.getByRole('button', { name: 'Add to basket' }).click();
    await shop.open();
    await shop.openProduct(`Audit LMS ${tag}`);
    await shop.add(null, 2);
    await expect(shop.app.getByRole('link', { name: /^Basket/ })).toHaveText('Basket (5)');

    await page.reload(); // basket survives
    await expect(shop.app.getByRole('link', { name: /^Basket/ })).toHaveText('Basket (5)');
    await shop.openBasket();
    await expect(shop.app.locator('.cs-line')).toHaveCount(2); // kit merged into one line
    await expect(shop.app.locator('.cs-line').first()).toContainText('3 × £12.50');
    expect(await payLabel(page)).toContain('£57.50'); // 3 × 12.50 + 2 × 10, collect
    await shop.app.getByRole('radio', { name: /Post/ }).check();
    expect(await payLabel(page)).toContain(`£${((5750 + postage) / 100).toFixed(2)}`);

    // Remove the kit: tickets only, no delivery choice and no postage.
    await shop.app.getByRole('button', { name: `Remove Audit Kit ${tag}` }).click();
    await expect(shop.app.getByRole('radio', { name: /Post/ })).toHaveCount(0);
    expect(await payLabel(page)).toContain('£20.00');
    const email = `basket.${tag}@example.com`;
    await shop.checkout({ name: 'Basket Buyer', email });
    await doneNumber(shop);
    const [o] = await ordersFor(sql, email);
    expect(o!.total_pence).toBe(2000);
    expect(o!.postage_pence).toBe(0);
    expect(addsUp(o!)).toBe(true);
    await expect(shop.app.getByRole('link', { name: /^Basket/ })).toHaveText('Basket (0)');
  });

  test('posted kit with tickets: postage once; collect: none; totals add up in the database', async ({ shop, db, sql, tag }) => {
    await db.product({ slug: `kit-${tag}`, name: `Audit Kit ${tag}`, category: 'kit', pricePence: 3420, options: [{ label: 'M', stock: 5 }] });
    await db.product({ slug: `gala-${tag}`, name: `Audit Gala ${tag}`, category: 'events', pricePence: 4500, asksAttendeeName: true, asksDietary: true, options: [{ label: 'Adult', stock: 5 }] });
    const postage = (await sql.from('shop_settings').select('postage_pence').single()).data!.postage_pence as number;
    for (const post of [true, false]) {
      await shop.open();
      await shop.openProduct(`Audit Kit ${tag}`);
      await shop.add(null, 2);
      await shop.open();
      await shop.openProduct(`Audit Gala ${tag}`);
      await shop.add(null, 2);
      await shop.openBasket();
      await shop.fillNth('Name on ticket', 0, 'Seán Ó Néill');
      await shop.fillNth('Name on ticket', 1, "Aoife O'Brien 🍀");
      const email = `mix${post ? 'post' : 'coll'}.${tag}@example.com`;
      await shop.checkout({ name: 'Mixed Buyer', email }, '4242 4242 4242 4242', post);
      await doneNumber(shop);
      const [o] = await ordersFor(sql, email);
      expect(o!.postage_pence).toBe(post ? postage : 0);
      expect(o!.total_pence).toBe(2 * 3420 + 2 * 4500 + (post ? postage : 0));
      expect(addsUp(o!)).toBe(true);
      expect(o!.shop_order_items.map((i) => i.attendee_name)).toEqual(expect.arrayContaining(['Seán Ó Néill', "Aoife O'Brien 🍀"]));
      expect(o!.shop_order_items.every((i) => i.dietary === null)).toBe(true); // dietary optional
    }
  });

  // Was a bug (fixed after the shop audit): adding the same kit option again merges into one line without the 20 cap (Basket.add,
  // src/domain/shop/ClubShop.ts ~line 155), so the basket holds 25 and only Pay fails with
  // "Choose between 1 and 20 of each item." The basket should refuse or cap at 20.
  test('the basket refuses more than 20 of one item (merged lines)', async ({ shop, db, tag }) => {
    await db.product({ slug: `socks-${tag}`, name: `Audit Socks ${tag}`, category: 'kit', pricePence: 500, options: [{ label: 'One size', stock: null }] });
    await shop.open();
    await shop.openProduct(`Audit Socks ${tag}`);
    await shop.add(null, 15);
    await shop.add(null, 10);
    await expect(shop.app.getByRole('link', { name: /^Basket/ })).not.toHaveText('Basket (25)', { timeout: 2000 });
  });
});

test.describe('audit: stock', () => {
  test('stock down to exactly 0, then sold out (option disabled); more than left is refused', async ({ shop, db, tag, browser }) => {
    const p = await db.product({ slug: `camp-${tag}`, name: `Audit Camp ${tag}`, category: 'camps', pricePence: 2500, asksChild: true, options: [{ label: 'Morning', stock: 2 }, { label: 'Afternoon', stock: 5 }] });
    await shop.open();
    await shop.openProduct(`Audit Camp ${tag}`);
    await shop.app.getByLabel('Option').selectOption(p.variants.Morning!);
    await shop.app.getByLabel('Quantity').fill('3');
    await shop.app.getByRole('button', { name: 'Add to basket' }).click();
    await expect(shop.problem).toContainText('Only 2 left');
    await shop.app.getByLabel('Option').selectOption(p.variants.Morning!);
    await shop.app.getByLabel('Quantity').fill('2');
    await shop.app.getByRole('button', { name: 'Add to basket' }).click();
    await shop.openBasket();
    for (const i of [0, 1]) {
      await shop.fillNth("Child's name", i, `Kid ${i}`);
      await shop.app.getByLabel('Age group').nth(i).selectOption('U10');
    }
    await shop.checkout({ name: 'Camp Parent', email: `camp.${tag}@example.com` });
    await doneNumber(shop);
    expect(await db.stock(p.variants.Morning!)).toBe(0);

    const other = await browser.newPage();
    const shop2 = new ClubShopPage(other);
    await shop2.open();
    await shop2.openProduct(`Audit Camp ${tag}`);
    await expect(shop2.app.getByLabel('Option').locator(`option[value="${p.variants.Morning}"]`)).toBeDisabled();
    await expect(shop2.app.getByLabel('Option').locator(`option[value="${p.variants.Morning}"]`)).toContainText('sold out');
    await other.close();
  });

  test('sold out between basket and pay: a clear message, nothing charged', async ({ shop, db, sql, tag }) => {
    const p = await db.product({ slug: `kit-${tag}`, name: `Audit Kit ${tag}`, category: 'kit', pricePence: 1000, options: [{ label: 'M', stock: 3 }] });
    await shop.open();
    await shop.openProduct(`Audit Kit ${tag}`);
    await shop.add(null, 2);
    await shop.openBasket();
    await sql.from('shop_variants').update({ stock: 1 }).eq('id', p.variants.M!);
    const email = `late.${tag}@example.com`;
    await shop.checkout({ name: 'Late Buyer', email });
    await expect(shop.problem).toContainText(`Only 1 left: Audit Kit ${tag} (M)`);
    expect(await ordersFor(sql, email)).toHaveLength(0);
    expect(await db.stock(p.variants.M!)).toBe(1);
  });

  test('declined card takes nothing; then a good card works once; double-click Pay makes one order', async ({ shop, db, sql, tag }) => {
    const p = await db.product({ slug: `kit-${tag}`, name: `Audit Kit ${tag}`, category: 'kit', pricePence: 1000, options: [{ label: 'M', stock: 5 }] });
    await shop.open();
    await shop.openProduct(`Audit Kit ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    const email = `card.${tag}@example.com`;
    for (const card of ['4000 0000 0000 0002', '4000 0000 0000 9995', '5555']) {
      await shop.checkout({ name: 'Card Buyer', email }, card);
      await expect(shop.problem).toBeVisible();
    }
    expect(await ordersFor(sql, email)).toHaveLength(0);
    expect(await db.stock(p.variants.M!)).toBe(5);
    // Double-click Pay.
    await shop.app.getByLabel('Test card number').fill('4242 4242 4242 4242');
    await shop.app.getByRole('button', { name: /^Pay £/ }).dblclick();
    await doneNumber(shop);
    await expect.poll(async () => (await ordersFor(sql, email)).length).toBe(1);
    expect(await db.stock(p.variants.M!)).toBe(4);
  });

  test('refund puts the place back; it can be sold again', async ({ shop, db, sql, tag }) => {
    const p = await db.product({ slug: `lms-${tag}`, name: `Audit Draw ${tag}`, category: 'fundraisers', pricePence: 1000, asksAttendeeName: true, options: [{ label: 'Entry', stock: 1 }] });
    const adminEmail = `refund.admin.${tag}@example.com`;
    await db.account(adminEmail, 'Admin2027', 'Refund Admin', true);
    const buy = async (name: string, email: string) => {
      await shop.open();
      await shop.openProduct(`Audit Draw ${tag}`);
      await shop.add(null, 1);
      await shop.openBasket();
      await shop.fillNth('Name on ticket', 0, name);
      await shop.checkout({ name, email });
      return doneNumber(shop);
    };
    await buy('First Buyer', `first.${tag}@example.com`);
    expect(await db.stock(p.variants.Entry!)).toBe(0);
    const [first] = await ordersFor(sql, `first.${tag}@example.com`);
    // Refund as the admin through the database function (the admin screen calls the same one).
    const adminClient = anonClient();
    const s = await adminClient.auth.signInWithPassword({ email: adminEmail, password: 'Admin2027' });
    expect(s.error).toBeNull();
    const r = await adminClient.rpc('admin_refund_order', { order_id: first!.id });
    expect(r.error).toBeNull();
    expect(await db.stock(p.variants.Entry!)).toBe(1);
    const again = await adminClient.rpc('admin_refund_order', { order_id: first!.id });
    expect(again.error?.message).toContain('already refunded');
    expect(await db.stock(p.variants.Entry!)).toBe(1); // not twice
    await buy('Second Buyer', `second.${tag}@example.com`);
    expect(await db.stock(p.variants.Entry!)).toBe(0);
  });
});

test.describe('audit: things change while the basket is open', () => {
  // Was a bug (fixed after the shop audit): the basket keeps the prices it loaded (ClubShopApp.ts start(): products are loaded once).
  // If an admin changes a price before the buyer pays, the Pay button shows the old amount but the
  // database charges the new one, with no warning (ClubShopApp.ts pay(): result.totalPence is not
  // compared with the shown total). With Stripe this means charging a different amount than shown.
  test('a price changed while the basket is open: the buyer is not charged a different amount than shown', async ({ shop, db, sql, tag, page }) => {
    const p = await db.product({ slug: `kit-${tag}`, name: `Audit Kit ${tag}`, category: 'kit', pricePence: 1000, options: [{ label: 'M', stock: 5 }] });
    await shop.open();
    await shop.openProduct(`Audit Kit ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    const shown = await payLabel(page);
    expect(shown).toContain('£10.00');
    await sql.from('shop_products').update({ price_pence: 1500 }).eq('id', p.id);
    const email = `price.${tag}@example.com`;
    await shop.checkout({ name: 'Price Buyer', email });
    await expect(shop.app.getByRole('heading', { name: /Thank you/ }).or(shop.problem)).toBeVisible();
    const orders = await ordersFor(sql, email);
    // Either refused with a "price changed" message, or charged what was shown.
    expect(orders.length === 0 || orders[0]!.total_pence === 1000).toBe(true);
  });

  test('hidden while in the basket: Pay is refused clearly; after reload the line drops out', async ({ shop, db, sql, tag, page }) => {
    const p = await db.product({ slug: `kit-${tag}`, name: `Audit Kit ${tag}`, category: 'kit', pricePence: 1000, options: [{ label: 'M', stock: 5 }] });
    await shop.open();
    await shop.openProduct(`Audit Kit ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    await sql.from('shop_products').update({ active: false }).eq('id', p.id);
    const email = `hidden.${tag}@example.com`;
    await shop.checkout({ name: 'Hidden Buyer', email });
    // Pay checks the shop again first, so the line is taken out before anything is charged.
    await expect(shop.problem).toContainText(`No longer on sale, so taken out of your basket: Audit Kit ${tag} (M).`);
    await expect(shop.problem).toContainText('Nothing was taken.');
    expect(await ordersFor(sql, email)).toHaveLength(0);
    await page.reload();
    await expect(shop.app.getByRole('link', { name: /^Basket/ })).toHaveText('Basket (0)');
  });

  test('sales closed while in the basket: Pay is refused clearly', async ({ shop, db, sql, tag }) => {
    const p = await db.product({ slug: `gala-${tag}`, name: `Audit Gala ${tag}`, category: 'events', pricePence: 4500, asksAttendeeName: true, options: [{ label: 'Adult', stock: 5 }], salesCloseAt: new Date(Date.now() + 3_600_000).toISOString() });
    await shop.open();
    await shop.openProduct(`Audit Gala ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    await shop.fillNth('Name on ticket', 0, 'Late Comer');
    await sql.from('shop_products').update({ sales_close_at: new Date(Date.now() - 60_000).toISOString() }).eq('id', p.id);
    const email = `closed.${tag}@example.com`;
    await shop.checkout({ name: 'Late Comer', email });
    await expect(shop.problem).toContainText(`Sales have closed: Audit Gala ${tag}`);
    expect(await ordersFor(sql, email)).toHaveLength(0);
  });

  test('deleted product while in the basket: after reload the basket still opens', async ({ shop, db, sql, tag, page }) => {
    const p = await db.product({ slug: `kit-${tag}`, name: `Audit Kit ${tag}`, category: 'kit', pricePence: 1000, options: [{ label: 'M', stock: 5 }] });
    await db.product({ slug: `lms-${tag}`, name: `Audit LMS ${tag}`, category: 'fundraisers', pricePence: 1000, options: [{ label: 'Entry', stock: null }] });
    await shop.open();
    await shop.openProduct(`Audit Kit ${tag}`);
    await shop.add(null, 1);
    await shop.open();
    await shop.openProduct(`Audit LMS ${tag}`);
    await shop.add(null, 1);
    await sql.from('shop_products').delete().eq('id', p.id);
    await page.reload();
    await shop.openBasket();
    await expect(shop.app.locator('.cs-line')).toHaveCount(1);
    await shop.checkout({ name: 'Del Buyer', email: `del.${tag}@example.com` });
    await doneNumber(shop);
  });

  // Was a bug (fixed after the shop audit): when an admin removes an OPTION (e.g. a size) that is in someone's saved basket, the basket
  // keeps the line (ClubShopApp.ts start() only drops lines whose product is gone or hidden) and
  // basketView() reads v.label of an undefined variant, so the basket page breaks (TypeError) and the
  // buyer can't even remove the line.
  test('an option removed while in the basket: after reload the basket still opens', async ({ shop, db, sql, tag, page }) => {
    const p = await db.product({ slug: `kit-${tag}`, name: `Audit Kit ${tag}`, category: 'kit', pricePence: 1000, options: [{ label: 'S', stock: 5 }, { label: 'M', stock: 5 }] });
    await shop.open();
    await shop.openProduct(`Audit Kit ${tag}`);
    await shop.app.getByLabel('Option').selectOption(p.variants.S!);
    await shop.app.getByRole('button', { name: 'Add to basket' }).click();
    await sql.from('shop_variants').delete().eq('id', p.variants.S!);
    await page.reload();
    await shop.app.getByRole('link', { name: /^Basket/ }).click();
    await expect(shop.app.getByRole('heading', { name: 'Your basket' })).toBeVisible({ timeout: 5000 });
  });
});

test.describe('audit: buyers', () => {
  test('a signed-in member: the order is linked to their account; a guest order is not', async ({ shop, db, sql, tag, page }) => {
    await db.product({ slug: `lms-${tag}`, name: `Audit LMS ${tag}`, category: 'fundraisers', pricePence: 1000, options: [{ label: 'Entry', stock: null }] });
    const email = `member.${tag}@example.com`;
    const id = await db.account(email, 'Member2027', 'Audit Member');
    const account = new AccountPage(page);
    await account.open();
    await account.signInWithPassword(email, 'Member2027');
    await expect(page.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    await shop.open();
    await shop.openProduct(`Audit LMS ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    await expect(shop.app.getByLabel('Email for your receipt')).toHaveValue(email); // filled in
    await shop.app.getByLabel('Test card number').fill('4242 4242 4242 4242');
    await shop.app.getByRole('button', { name: /^Pay £/ }).click();
    await doneNumber(shop);
    const [o] = await ordersFor(sql, email);
    expect(o!.user_id).toBe(id);
  });

  test('a guest order does not show to an unconfirmed account with that email (it cannot sign in)', async ({ db, sql, tag }) => {
    const p = await db.product({ slug: `lms-${tag}`, name: `Audit LMS ${tag}`, category: 'fundraisers', pricePence: 1000, options: [{ label: 'Entry', stock: null }] });
    const email = `unconf.${tag}@example.com`;
    const anon = anonClient();
    const r = await anon.rpc('place_order', { items: [{ variant_id: p.variants.Entry, quantity: 1 }], buyer: { full_name: 'Guest', email }, delivery: 'collect', card: '4242424242424242' });
    expect(r.error).toBeNull();
    const signup = await anon.auth.signUp({ email, password: 'Unconf2027x' });
    expect(signup.data.session).toBeNull(); // confirmation needed
    const signin = await anon.auth.signInWithPassword({ email, password: 'Unconf2027x' });
    expect(signin.error).not.toBeNull();
    const seen = await anon.from('shop_orders').select('id').eq('email', email);
    expect(seen.data ?? []).toHaveLength(0);
    if (signup.data.user) await sql.auth.admin.deleteUser(signup.data.user.id);
  });

  test('odd input: HTML in names shows as text on the thank-you page; accents and emoji kept', async ({ shop, db, sql, tag, page }) => {
    await db.product({ slug: `gala-${tag}`, name: `Audit Gala ${tag}`, category: 'events', pricePence: 4500, asksAttendeeName: true, asksDietary: true, options: [{ label: 'Adult', stock: 5 }] });
    let dialogs = 0;
    page.on('dialog', (d) => (dialogs++, d.dismiss()));
    await shop.open();
    await shop.openProduct(`Audit Gala ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    await shop.fillNth('Name on ticket', 0, '<img src=x onerror=alert(1)>');
    await shop.fillNth('Dietary needs (optional)', 0, 'Coeliac – no gluten, “strict”');
    const email = `odd.${tag}@example.com`;
    await shop.checkout({ name: 'Ciarán <b>Bold</b>', email, phone: '+44 (0)28 9260 0000' });
    await doneNumber(shop);
    expect(dialogs).toBe(0);
    await expect(shop.app.locator('b', { hasText: 'Bold' })).toHaveCount(0);
    const [o] = await ordersFor(sql, email);
    expect(o!.shop_order_items[0]!.attendee_name).toBe('<img src=x onerror=alert(1)>');
    expect(o!.shop_order_items[0]!.dietary).toBe('Coeliac – no gluten, “strict”');
  });

  // Was a bug (security) (fixed after the shop audit): place_order builds the receipt email with format('%s') and no HTML escaping
  // (supabase/migrations/20261212090000_club_shop.sql, place_order receipt insert). Anyone can type
  // HTML (links, images) as their name or a ticket name, put any email address as the buyer, and the
  // club's shop address sends that HTML to them: a phishing route using the club's name.
  test('the receipt email escapes names typed by the buyer', async ({ db, sql, tag }) => {
    const p = await db.product({ slug: `gala-${tag}`, name: `Audit Gala ${tag}`, category: 'events', pricePence: 4500, asksAttendeeName: true, options: [{ label: 'Adult', stock: 5 }] });
    const anon = anonClient();
    const email = `phish.${tag}@example.com`;
    const r = await anon.rpc('place_order', {
      items: [{ variant_id: p.variants.Adult, quantity: 1, tickets: [{ attendee_name: '<a href="https://evil.example">Claim your refund</a>' }] }],
      buyer: { full_name: '<img src="https://evil.example/t.png">Friend', email },
      delivery: 'collect',
      card: '4242424242424242',
    });
    expect(r.error).toBeNull();
    const { data } = await sql.from('shop_receipts').select('html').eq('order_id', (r.data as { id: string }).id).single();
    expect(data!.html).not.toContain('<a href="https://evil.example">');
    expect(data!.html).not.toContain('<img src="https://evil.example');
  });

  // Was a bug (fixed after the shop audit): no length limits on buyer name, phone, ticket name or dietary (shop_orders / shop_order_items
  // columns and place_order). A 100,000-character name is accepted, stored and emailed.
  test('very long names are refused', async ({ db, tag }) => {
    const p = await db.product({ slug: `lms-${tag}`, name: `Audit LMS ${tag}`, category: 'fundraisers', pricePence: 1000, options: [{ label: 'Entry', stock: null }] });
    const anon = anonClient();
    const r = await anon.rpc('place_order', { items: [{ variant_id: p.variants.Entry, quantity: 1 }], buyer: { full_name: 'A'.repeat(100_000), email: `long.${tag}@example.com`, phone: '1'.repeat(100_000) }, delivery: 'collect', card: '4242424242424242' });
    expect(r.error).not.toBeNull();
  });

  // Was a bug (minor) (fixed after the shop audit): the 1–20 cap is per basket line, so the same option sent as several lines buys any
  // number (place_order checks v_qty per element). Sending the same variant twice also checks stock
  // per line; the stock check constraint then stops it, but with a raw database message.
  test('the same option in several lines still counts towards the 20 cap', async ({ db, tag }) => {
    const p = await db.product({ slug: `lms-${tag}`, name: `Audit LMS ${tag}`, category: 'fundraisers', pricePence: 1000, options: [{ label: 'Entry', stock: null }] });
    const anon = anonClient();
    const r = await anon.rpc('place_order', { items: [1, 2, 3].map(() => ({ variant_id: p.variants.Entry, quantity: 20 })), buyer: { full_name: 'Bulk', email: `bulk.${tag}@example.com` }, delivery: 'collect', card: '4242424242424242' });
    expect(r.error).not.toBeNull();
  });
});
