import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test as base, type Page } from '@playwright/test';
import { LocalSupabase } from '../../api/LocalSupabase';
import { AccountPage } from '../../pages/AccountPage';
import { ClubShopPage, ShopAdminPage } from '../../pages/ClubShopPage';

/**
 * Audit 1: products, admin screens and permissions. Each test tags everything it makes and removes it
 * afterwards. Bugs it found are fixed; their tests ("Was a bug") now guard them.
 */
const test = base.extend<{ shop: ClubShopPage; admin: ShopAdminPage; account: AccountPage; db: LocalSupabase; tag: string }>({
  shop: async ({ page }, use) => use(new ClubShopPage(page)),
  admin: async ({ page }, use) => use(new ShopAdminPage(page)),
  account: async ({ page }, use) => use(new AccountPage(page)),
  tag: async ({}, use, info) => use(`audp-${info.project.name}-${Date.now()}-${info.workerIndex}-${info.repeatEachIndex}-${info.retry}`),
  db: async ({ tag }, use) => {
    const db = new LocalSupabase();
    await use(db);
    await db.cleanup(tag);
  },
});

const env = Object.fromEntries([...readFileSync('.env.local', 'utf8').matchAll(/^([A-Z_]+)=(.*)$/gm)].map((m) => [m[1]!, m[2]!.trim()]));
const URL = process.env.LOCAL_SUPABASE_URL!;
const ANON = env.PUBLIC_SUPABASE_ANON_KEY!;
const service = () => createClient(URL, process.env.LOCAL_SUPABASE_SERVICE_KEY!, { auth: { persistSession: false } });
const anon = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
async function member(email: string, password: string): Promise<SupabaseClient> {
  const c = anon();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

async function signInAdmin(page: Page, db: LocalSupabase, tag: string): Promise<ShopAdminPage> {
  const email = `audp.admin.${tag}@example.com`;
  await db.account(email, 'Admin2027', 'Audit Admin', true);
  const account = new AccountPage(page);
  await account.open();
  await account.signInWithPassword(email, 'Admin2027');
  await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible({ timeout: 15_000 });
  const admin = new ShopAdminPage(page);
  await admin.open();
  return admin;
}

type Opt = [label: string, price: string, stock: string];
async function fillProduct(admin: ShopAdminPage, p: { name: string; type?: 'item' | 'ticket'; categories?: string[]; price: string; options?: Opt[]; description?: string }) {
  await admin.app.getByRole('button', { name: 'Add a product' }).click();
  await admin.app.getByLabel('Name', { exact: true }).fill(p.name);
  await admin.app.getByLabel('Type').selectOption(p.type ?? 'item');
  for (const c of p.categories ?? []) await admin.app.getByRole('checkbox', { name: c, exact: true }).check();
  if (p.description) await admin.app.getByLabel('Description').fill(p.description);
  await admin.app.getByLabel('Price (£)').fill(p.price);
  for (const [i, [label, price, stock]] of (p.options ?? [['Standard', '', '']]).entries()) {
    if (i > 0) await admin.app.getByRole('button', { name: 'Add another option' }).click();
    await admin.app.getByLabel('Option name').nth(i).fill(label);
    await admin.app.getByLabel('Option price (£, blank for the main price)').nth(i).fill(price);
    await admin.app.getByLabel('Places or stock (blank for no limit)').nth(i).fill(stock);
  }
}
async function save(admin: ShopAdminPage) {
  await admin.app.getByRole('button', { name: 'Save product' }).click();
}
async function saved(admin: ShopAdminPage, name: string) {
  await save(admin);
  await expect(admin.notice).toContainText('Saved: ' + name.trim());
}
async function productRows(name: string) {
  const { data } = await service().from('shop_products').select('id, slug, name, price_pence, active, image_url, shop_variants(label, price_pence, stock)').eq('name', name);
  return data ?? [];
}

test.describe('audit: adding and editing products in the admin screens', () => {
  test('an item with several options, its own option price, and stock blank or numbered shows right in the shop', async ({ page, db, tag, shop }) => {
    const admin = await signInAdmin(page, db, tag);
    const name = `Audit Hoodie ${tag}`;
    await fillProduct(admin, { name, categories: ['Club kit'], price: '30', options: [['Small', '', '3'], ['Large', '35', ''], ['XL', '', '0']] });
    await save(admin);
    await expect(admin.notice).toContainText(`Saved: ${name}`);
    const [row] = await productRows(name);
    expect(row!.price_pence).toBe(3000);
    expect(row!.shop_variants).toEqual(expect.arrayContaining([
      { label: 'Small', price_pence: null, stock: 3 },
      { label: 'Large', price_pence: 3500, stock: null },
      { label: 'XL', price_pence: null, stock: 0 },
    ]));
    await shop.open();
    await expect(shop.card(name)).toBeVisible();
    await shop.openProduct(name);
    const opts = shop.app.getByLabel('Option');
    await expect(opts.locator('option', { hasText: 'Large (£35.00)' })).toBeEnabled();
    await expect(opts.locator('option', { hasText: 'XL' })).toBeDisabled();
    await expect(shop.app).toContainText('Only 3 left: Small');
  });

  test('validation: no name, £0 price and a blank option name are explained and nothing is saved', async ({ page, db, tag }) => {
    const admin = await signInAdmin(page, db, tag);
    await fillProduct(admin, { name: '   ', price: '10' });
    await save(admin);
    await expect(admin.problem).toHaveText('Give the product a name.');
    await admin.app.getByLabel('Name', { exact: true }).fill(`Audit Valid ${tag}`);
    await admin.app.getByLabel('Price (£)').fill('0');
    await save(admin);
    await expect(admin.problem).toHaveText('Enter a price above £0.');
    await admin.app.getByLabel('Price (£)').fill('10');
    await admin.app.getByLabel('Option name').first().fill('');
    await save(admin);
    await expect(admin.problem).toContainText('Give every option a name');
    expect(await productRows(`Audit Valid ${tag}`)).toHaveLength(0);
  });

  test('a negative option price is refused before anything is saved', async ({ page, db, tag }) => {
    // Was a bug (fixed after the shop audit): only the main price is checked in the browser. The product row (and its categories) is saved
    // first, then the option insert fails the database check; the admin sees a raw database message and a
    // product with no options is left behind. Pressing Save again then says the web address is taken.
    const admin = await signInAdmin(page, db, tag);
    const name = `Audit Negative ${tag}`;
    await fillProduct(admin, { name, price: '10', options: [['Adult', '-5', '']] });
    await save(admin);
    await expect(admin.problem).toBeVisible();
    expect(await productRows(name)).toHaveLength(0);
  });

  test('a name with no letters or numbers gets a plain message, not a database error', async ({ page, db, tag }) => {
    // Was a bug (fixed after the shop audit): slugify('!!!') is '' and the slug check in the database rejects it; the admin sees
    // 'new row for relation "shop_products" violates check constraint …'.
    const admin = await signInAdmin(page, db, tag);
    await fillProduct(admin, { name: '!!! ???', price: '5' });
    await save(admin);
    await expect(admin.problem).toBeVisible();
    await expect(admin.problem).not.toContainText('violates');
  });

  test('two products with the same name: the second is refused with a plain message', async ({ page, db, tag }) => {
    const admin = await signInAdmin(page, db, tag);
    const name = `Audit Twin ${tag}`;
    await fillProduct(admin, { name, price: '5' });
    await save(admin);
    await expect(admin.notice).toContainText(`Saved: ${name}`);
    await fillProduct(admin, { name, price: '6' });
    await save(admin);
    await expect(admin.problem).toHaveText('Another product already uses that web address. Change the name slightly.');
    expect(await productRows(name)).toHaveLength(1);
  });

  test('HTML, quotes and Irish fadas are shown as text everywhere (shop, product page, admin list, basket)', async ({ page, db, tag, shop }) => {
    const admin = await signInAdmin(page, db, tag);
    const name = `<img src=x onerror="window.__pwned=1"> Ó'Néill "Gala" ${tag}`;
    await fillProduct(admin, { name, type: 'ticket', categories: ['Events'], price: '12', description: '<script>window.__pwned=2</script> Fáilte & céad míle', options: [['<b>Adult</b>', '', '']] });
    await save(admin);
    await expect(admin.notice).toContainText("Ó'Néill");
    await expect(admin.app.locator('.sa-table')).toContainText(name);
    await shop.open();
    await expect(shop.card(name)).toBeVisible();
    await shop.openProduct(name);
    await expect(shop.app).toContainText('<script>window.__pwned=2</script> Fáilte & céad míle');
    await shop.add(null, 1);
    await shop.openBasket();
    await expect(shop.app).toContainText(name);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    const [row] = await productRows(name);
    expect(row!.slug).toMatch(/^img-src-x-onerror-window-pwned-1-o-neill-gala-/);
  });

  test('a 120-character name (normal words) saves and fits a phone screen', async ({ page, db, tag, shop }) => {
    const admin = await signInAdmin(page, db, tag);
    const name = `Audit ${tag} ${'Gala Dinner and Awards Night '.repeat(5)}`.slice(0, 120).trim();
    await fillProduct(admin, { name, price: '5' });
    await expect(admin.app.getByLabel('Name', { exact: true })).toHaveValue(name);
    await save(admin);
    await expect(admin.notice).toContainText('Saved');
    await shop.open();
    await expect(shop.card(name)).toBeVisible();
    const fits = await shop.card(name).evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= window.innerWidth);
    expect(fits).toBe(true);
    await admin.open();
    expect(await admin.sidewaysScroll()).toBe(0);
  });

  test('a long name with no spaces (e.g. a pasted web link) still fits a phone screen', async ({ page, db, tag, shop }) => {
    // Was a bug (low) (fixed after the shop audit): product titles have no overflow-wrap, so one very long unbroken word (40+ letters) makes
    // the shop page scroll sideways at 390px (405px page width measured with a 100-letter word; the card's title also covers the next card's View button). Real names rarely do
    // this; adding overflow-wrap: anywhere to .cs-card h3 / .cs-product h2 and the admin tables fixes it.
    const admin = await signInAdmin(page, db, tag);
    const name = `Audit ${tag} ${'Long'.repeat(18)}`;
    await fillProduct(admin, { name, price: '5' });
    await saved(admin, name);
    await shop.open();
    await expect(shop.card(name)).toBeVisible();
    const fits = await shop.card(name).evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= window.innerWidth);
    expect(fits).toBe(true);
  });

  test('hide and show again: a hidden product leaves the shop; its direct link says not found to buyers', async ({ page, browser, db, tag, shop }) => {
    const admin = await signInAdmin(page, db, tag);
    const name = `Audit Hidden ${tag}`;
    await fillProduct(admin, { name, price: '8', categories: ['Fundraisers'] });
    await saved(admin, name);
    const slug = (await productRows(name))[0]!.slug;
    await admin.app.getByRole('button', { name: `Edit ${name}` }).click();
    await admin.app.getByLabel('On sale (shown in the shop)').uncheck();
    await saved(admin, name);
    await expect(admin.app.locator('tr', { hasText: name })).toContainText('Hidden');

    const guest = await browser.newPage();
    await guest.goto('/club-shop/');
    await expect(guest.locator('#club-shop .cs-card').first()).toBeVisible();
    await expect(guest.locator('#club-shop')).not.toContainText(name);
    await guest.goto(`/club-shop/?product=${slug}`);
    await expect(guest.getByRole('heading', { name: 'Not found' })).toBeVisible();

    await admin.app.getByRole('button', { name: `Edit ${name}` }).click();
    await admin.app.getByLabel('On sale (shown in the shop)').check();
    await saved(admin, name);
    await expect(admin.app.locator('tr', { hasText: name })).toContainText('On sale');
    await guest.goto('/club-shop/');
    await expect(guest.locator('#club-shop')).toContainText(name);
    await guest.close();
    await shop.open();
  });

  test('an admin opening a hidden product link cannot add it to the basket', async ({ page, db, tag }) => {
    // Was a bug (low) (fixed after the shop audit): ClubShopApp.productView doesn't check "On sale". An admin (who can read hidden products)
    // gets a normal product page with Add to basket for a hidden product; the basket then drops it on
    // reload and place_order refuses it, so no harm beyond confusion.
    const admin = await signInAdmin(page, db, tag);
    await db.product({ slug: `hid-${tag}`, name: `Audit Hid ${tag}`, category: 'kit', pricePence: 500, options: [{ label: 'One', stock: null }] });
    await service().from('shop_products').update({ active: false }).eq('slug', `hid-${tag}`);
    await admin.page.goto(`/club-shop/?product=hid-${tag}`);
    await expect(admin.page.locator('#club-shop h2')).toBeVisible();
    await expect(admin.page.locator('#club-shop').getByRole('button', { name: 'Add to basket' })).toHaveCount(0, { timeout: 1000 });
  });

  test('sales close: in the past the product says closed and cannot be bought, even by calling the database', async ({ page, db, tag, shop }) => {
    await signInAdmin(page, db, tag);
    const past = await db.product({ slug: `closed-${tag}`, name: `Audit Closed ${tag}`, category: 'events', pricePence: 1000, salesCloseAt: '2020-01-01T12:00:00Z', options: [{ label: 'Adult', stock: null }] });
    await db.product({ slug: `open-${tag}`, name: `Audit Open ${tag}`, category: 'events', pricePence: 1000, salesCloseAt: '2099-01-01T12:00:00Z', options: [{ label: 'Adult', stock: null }] });
    await service().from('shop_products').update({ event_starts_at: '2099-02-01T19:30:00Z', venue: 'Down Royal & Co' }).eq('slug', `open-${tag}`);
    await shop.open();
    await expect(shop.card(`Audit Closed ${tag}`)).toContainText('Sales closed');
    await shop.openProduct(`Audit Closed ${tag}`);
    await expect(shop.app).toContainText('Sales have closed.');
    await expect(shop.app.getByRole('button', { name: 'Add to basket' })).toHaveCount(0);
    const r = await anon().rpc('place_order', { items: [{ variant_id: past.variants.Adult, quantity: 1, tickets: [{}] }], buyer: { full_name: 'X', email: `late.${tag}@example.com` }, delivery: 'collect', card: '4242424242424242' });
    expect(r.error).not.toBeNull();
    await shop.open();
    await shop.openProduct(`Audit Open ${tag}`);
    await expect(shop.app).toContainText('Where: Down Royal & Co');
    await expect(shop.app).toContainText('When:');
    await expect(shop.app).toContainText('Sales close');
    await expect(shop.app.getByRole('button', { name: 'Add to basket' })).toBeVisible();
  });

  test('changing price or name later: old orders keep what was paid and the name sold under', async ({ page, db, tag, shop }) => {
    const admin = await signInAdmin(page, db, tag);
    const p = await db.product({ slug: `price-${tag}`, name: `Audit Price ${tag}`, category: 'kit', pricePence: 2000, options: [{ label: 'One', stock: null }] });
    const r = await anon().rpc('place_order', { items: [{ variant_id: p.variants.One, quantity: 2, tickets: [] }], buyer: { full_name: 'Old Price', email: `old.${tag}@example.com` }, delivery: 'collect', card: '4242424242424242' });
    expect(r.error).toBeNull();
    await admin.open();
    await admin.app.getByRole('button', { name: `Edit Audit Price ${tag}` }).click();
    await admin.app.getByLabel('Name', { exact: true }).fill(`Audit Renamed ${tag}`);
    await admin.app.getByLabel('Price (£)').fill('25');
    await save(admin);
    await expect(admin.notice).toContainText(`Saved: Audit Renamed ${tag}`);
    const { data } = await service().from('shop_orders').select('total_pence, shop_order_items(product_name, unit_pence)').eq('email', `old.${tag}@example.com`).single();
    expect(data).toMatchObject({ total_pence: 4000, shop_order_items: [{ product_name: `Audit Price ${tag}`, unit_pence: 2000 }] });
    await shop.open();
    await expect(shop.card(`Audit Renamed ${tag}`)).toContainText('£25.00');
  });

  test('delete: Keep it leaves the product; Yes removes it from the shop and the admin list', async ({ page, db, tag, shop }) => {
    const admin = await signInAdmin(page, db, tag);
    await db.product({ slug: `del-${tag}`, name: `Audit Delete ${tag}`, category: 'kit', pricePence: 500, options: [{ label: 'One', stock: null }] });
    await admin.open();
    await admin.app.getByRole('button', { name: `Edit Audit Delete ${tag}` }).click();
    await admin.app.getByRole('button', { name: 'Delete product' }).click();
    expect(await admin.accessibilityProblems()).toEqual([]);
    await admin.app.getByRole('button', { name: 'Keep it' }).click();
    await expect(admin.app.getByRole('button', { name: 'Delete product' })).toBeVisible();
    await admin.app.getByRole('button', { name: 'Cancel' }).click();
    await expect(admin.app.getByRole('button', { name: `Edit Audit Delete ${tag}` })).toBeVisible();
    await admin.app.getByRole('button', { name: `Edit Audit Delete ${tag}` }).click();
    await expect(admin.app.getByRole('button', { name: 'Delete product' })).toBeVisible(); // no stale confirm
    await admin.app.getByRole('button', { name: 'Delete product' }).click();
    await admin.app.getByRole('button', { name: `Yes, delete Audit Delete ${tag}` }).click();
    await expect(admin.notice).toContainText(`Deleted: Audit Delete ${tag}`);
    expect(await productRows(`Audit Delete ${tag}`)).toHaveLength(0);
    await shop.open();
    await expect(shop.app).not.toContainText(`Audit Delete ${tag}`);
  });

  test('a new product has no Delete button (nothing to delete yet)', async ({ page, db, tag }) => {
    const admin = await signInAdmin(page, db, tag);
    await admin.app.getByRole('button', { name: 'Add a product' }).click();
    await expect(admin.app.getByRole('button', { name: 'Delete product' })).toHaveCount(0);
  });
});

test.describe('audit: pictures', () => {
  test('upload, replace and remove a picture; the saved product follows', async ({ page, db, tag, shop }) => {
    const admin = await signInAdmin(page, db, tag);
    const name = `Audit Picture ${tag}`;
    await fillProduct(admin, { name, price: '5', categories: ['Club kit'] });
    await admin.app.getByLabel('Picture').setInputFiles('public/images/crest-104.png');
    await expect(admin.app.locator('.sa-preview img')).toHaveAttribute('src', /crest-104\.png$/);
    await admin.app.getByLabel('Picture').setInputFiles('public/images/crest-144.png');
    await expect(admin.app.locator('.sa-preview img')).toHaveAttribute('src', /crest-144\.png$/);
    // What was typed survives the upload redraw.
    await expect(admin.app.getByLabel('Name', { exact: true })).toHaveValue(name);
    await saved(admin, name);
    expect((await productRows(name))[0]!.image_url).toMatch(/crest-144\.png$/);
    await shop.open();
    await expect(shop.card(name).locator('img')).toHaveAttribute('src', /crest-144\.png$/);
    await admin.open();
    await admin.app.getByRole('button', { name: `Edit ${name}` }).click();
    await admin.app.getByRole('button', { name: 'Remove picture' }).click();
    await saved(admin, name);
    expect((await productRows(name))[0]!.image_url).toBeNull();
  });

  test('a file that is not a picture, or over 5 MB, is refused with a message and no preview', async ({ page, db, tag }) => {
    const admin = await signInAdmin(page, db, tag);
    await admin.app.getByRole('button', { name: 'Add a product' }).click();
    await admin.app.getByLabel('Picture').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') });
    await expect(admin.problem).toBeVisible();
    await expect(admin.app.locator('.sa-preview')).toHaveCount(0);
    await admin.app.getByLabel('Picture').setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(6 * 1024 * 1024, 1) });
    await expect(admin.problem).toBeVisible();
    await expect(admin.app.locator('.sa-preview')).toHaveCount(0);
  });

  test('picture problems are explained in plain words', async ({ page, db, tag }) => {
    // Was a bug (low) (fixed after the shop audit): the storage error is shown as-is, e.g. "mime type text/plain is not supported" or
    // "The object exceeded the maximum allowed size", instead of "Use a JPEG, PNG or WebP under 5 MB".
    const admin = await signInAdmin(page, db, tag);
    await admin.app.getByRole('button', { name: 'Add a product' }).click();
    await admin.app.getByLabel('Picture').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    await expect(admin.problem).toContainText(/JPEG, PNG or WebP/);
  });
});

test.describe('audit: categories', () => {
  test('a product with no category shows under Other; in several shows in each; a category with no letters is refused plainly', async ({ page, db, tag, shop }) => {
    const admin = await signInAdmin(page, db, tag);
    await fillProduct(admin, { name: `Audit Nocat ${tag}`, price: '5' });
    await saved(admin, `Audit Nocat ${tag}`);
    await fillProduct(admin, { name: `Audit Twocat ${tag}`, price: '5', categories: ['Events', 'Fundraisers'] });
    await saved(admin, `Audit Twocat ${tag}`);
    await shop.open();
    const section = (h: string) => shop.app.locator('section', { has: shop.page.getByRole('heading', { name: h, exact: true }) });
    await expect(section('Other')).toContainText(`Audit Nocat ${tag}`);
    await expect(section('Events')).toContainText(`Audit Twocat ${tag}`);
    await expect(section('Fundraisers')).toContainText(`Audit Twocat ${tag}`);

    await admin.open();
    await admin.app.getByLabel('New category').fill(`Audit Cat ${tag}`);
    await admin.app.getByRole('button', { name: 'Add category' }).click();
    await expect(admin.notice).toContainText(`Category added: Audit Cat ${tag}`);
    await admin.app.getByLabel('New category').fill(`audit cat ${tag}`);
    await admin.app.getByRole('button', { name: 'Add category' }).click();
    await expect(admin.problem).toBeVisible(); // same web address as the first
    await admin.app.getByRole('button', { name: `Remove Audit Cat ${tag}` }).click();
    await expect(admin.notice).toContainText('Category removed');
  });

  test('a category name with no letters or numbers gets a plain message', async ({ page, db, tag }) => {
    // Was a bug (low) (fixed after the shop audit): addCategory makes an empty slug for "!!!" and the database check rejects it with a raw
    // 'violates check constraint' message. Also "Café" and "Cafe" clash with "already a category with
    // that name", which is close enough.
    const admin = await signInAdmin(page, db, tag);
    await admin.app.getByLabel('New category').fill('!!!');
    await admin.app.getByRole('button', { name: 'Add category' }).click();
    await expect(admin.problem).toBeVisible();
    await expect(admin.problem).not.toContainText('violates');
  });

  test('product form at phone width: no sideways scroll, no accessibility problems', async ({ page, db, tag }) => {
    const admin = await signInAdmin(page, db, tag);
    await admin.app.getByRole('button', { name: 'Add a product' }).click();
    await admin.app.getByRole('button', { name: 'Add another option' }).click();
    expect(await admin.sidewaysScroll()).toBe(0);
    expect(await admin.accessibilityProblems()).toEqual([]);
  });
});

test.describe('audit: permissions (database rules, called directly)', () => {
  test('signed out: no hidden products, no changes, no admin actions, no orders, no uploads', async ({ db, tag }) => {
    const hidden = await db.product({ slug: `perm-h-${tag}`, name: `Audit Perm Hidden ${tag}`, category: 'kit', pricePence: 500, options: [{ label: 'One', stock: 5 }] });
    await service().from('shop_products').update({ active: false }).eq('id', hidden.id);
    const shown = await db.product({ slug: `perm-s-${tag}`, name: `Audit Perm Shown ${tag}`, category: 'kit', pricePence: 500, options: [{ label: 'One', stock: 5 }] });
    const c = anon();
    expect((await c.from('shop_products').select('id').eq('id', hidden.id)).data).toEqual([]);
    expect((await c.from('shop_variants').select('id').eq('product_id', hidden.id)).data).toEqual([]);
    expect((await c.from('shop_products').select('id').eq('id', shown.id)).data).toHaveLength(1);

    expect((await c.from('shop_products').insert({ slug: `perm-x-${tag}`, name: 'x', kind: 'item', price_pence: 1 })).error).not.toBeNull();
    await c.from('shop_products').update({ price_pence: 1 }).eq('id', shown.id);
    await c.from('shop_variants').update({ stock: 999 }).eq('product_id', shown.id);
    await c.from('shop_products').delete().eq('id', shown.id);
    expect(await db.stock(shown.variants.One!)).toBe(5);
    expect((await service().from('shop_products').select('price_pence').eq('id', shown.id).single()).data!.price_pence).toBe(500);

    expect((await c.from('shop_categories').insert({ name: `x ${tag}`, slug: `x-${tag}` })).error).not.toBeNull();
    const cats = (await service().from('shop_categories').select('id')).data!.length;
    await c.from('shop_categories').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    expect((await service().from('shop_categories').select('id')).data!.length).toBe(cats);
    expect((await c.from('shop_product_categories').insert({ product_id: shown.id, category_id: (await service().from('shop_categories').select('id').limit(1).single()).data!.id })).error).not.toBeNull();

    for (const [fn, args] of [['admin_list_admins', {}], ['admin_add_admin', { email: 'x@example.com' }], ['admin_remove_admin', { user_id: '00000000-0000-0000-0000-000000000000' }], ['admin_refund_order', { order_id: '00000000-0000-0000-0000-000000000000' }], ['admin_set_order_status', { order_id: '00000000-0000-0000-0000-000000000000', status: 'packed' }], ['admin_resend_receipt', { order_id: '00000000-0000-0000-0000-000000000000' }]] as const) {
      expect((await c.rpc(fn, args)).error, fn).not.toBeNull();
    }
    expect((await c.from('shop_orders').select('id')).data ?? []).toEqual([]);
    expect((await c.from('shop_order_items').select('id')).data ?? []).toEqual([]);
    expect((await c.from('shop_receipts').select('*')).data ?? []).toEqual([]);
    expect((await c.from('club_admins').select('*')).data ?? []).toEqual([]);
    expect((await c.storage.from('shop-images').upload(`products/${tag}.png`, readFileSync('public/images/crest-104.png'), { contentType: 'image/png' })).error).not.toBeNull();
    // Hidden product can't be bought.
    const buy = await c.rpc('place_order', { items: [{ variant_id: hidden.variants.One, quantity: 1, tickets: [] }], buyer: { full_name: 'X', email: `perm.${tag}@example.com` }, delivery: 'collect', card: '4242424242424242' });
    expect(buy.error).not.toBeNull();
  });

  test("a signed-in member: no admin powers, no one else's orders, can't make themselves admin or change settings", async ({ db, tag }) => {
    const email = `audp.member.${tag}@example.com`;
    const id = await db.account(email, 'Member2027', 'Audit Member');
    const p = await db.product({ slug: `perm-m-${tag}`, name: `Audit Perm Member ${tag}`, category: 'kit', pricePence: 700, options: [{ label: 'One', stock: 5 }] });
    // Someone else's order, and one of the member's own as a guest with the same email.
    const a = anon();
    expect((await a.rpc('place_order', { items: [{ variant_id: p.variants.One, quantity: 1, tickets: [] }], buyer: { full_name: 'Other', email: `audp.other.${tag}@example.com` }, delivery: 'collect', card: '4242424242424242' })).error).toBeNull();
    expect((await a.rpc('place_order', { items: [{ variant_id: p.variants.One, quantity: 1, tickets: [] }], buyer: { full_name: 'Me', email: email.toUpperCase() }, delivery: 'collect', card: '4242424242424242' })).error).toBeNull();

    const c = await member(email, 'Member2027');
    expect((await c.rpc('is_club_admin')).data).toBe(false);
    const mine = (await c.from('shop_orders').select('email, shop_order_items(product_name)')).data!;
    expect(mine.map((o) => o.email)).toEqual([email]);
    expect(mine[0]!.shop_order_items).toHaveLength(1);

    expect((await c.from('club_admins').insert({ user_id: id })).error).not.toBeNull();
    expect((await c.rpc('admin_add_admin', { email })).error).not.toBeNull();
    expect((await c.rpc('is_club_admin')).data).toBe(false);
    expect((await c.from('shop_products').insert({ slug: `perm-y-${tag}`, name: 'y', kind: 'item', price_pence: 1 })).error).not.toBeNull();
    await c.from('shop_products').update({ price_pence: 1, active: false }).eq('id', p.id);
    await c.from('shop_variants').update({ stock: 999 }).eq('product_id', p.id);
    await c.from('shop_variants').delete().eq('product_id', p.id);
    expect(await db.stock(p.variants.One!)).toBe(3);
    const after = (await service().from('shop_products').select('price_pence, active').eq('id', p.id).single()).data!;
    expect(after).toEqual({ price_pence: 700, active: true });

    // Their own order: can't change its total or status, can't add orders or items directly.
    const orderId = (await service().from('shop_orders').select('id').eq('email', email).single()).data!.id;
    await c.from('shop_orders').update({ total_pence: 1, status: 'refunded' }).eq('id', orderId);
    expect((await service().from('shop_orders').select('total_pence, status').eq('id', orderId).single()).data).toEqual({ total_pence: 700, status: 'paid' });
    expect((await c.from('shop_orders').insert({ email, full_name: 'x', delivery: 'collect', total_pence: 1, postage_pence: 0 })).error).not.toBeNull();
    expect((await c.from('shop_order_items').insert({ order_id: orderId, product_name: 'free', variant_label: 'x', kind: 'item', unit_pence: 0, quantity: 1 })).error).not.toBeNull();
    expect((await c.rpc('admin_refund_order', { order_id: orderId })).error).not.toBeNull();

    // Settings: can read postage only; can't change it or read the email set-up.
    expect((await c.from('shop_settings').select('postage_pence')).data).toHaveLength(1);
    expect((await c.from('shop_settings').select('receipt_endpoint')).error).not.toBeNull();
    await c.from('shop_settings').update({ postage_pence: 0 }).eq('id', true);
    expect((await service().from('shop_settings').select('postage_pence').single()).data!.postage_pence).toBe(350);

    // Pictures: no upload, no delete.
    expect((await c.storage.from('shop-images').upload(`products/${tag}.png`, readFileSync('public/images/crest-104.png'), { contentType: 'image/png' })).error).not.toBeNull();
    const existing = (await service().storage.from('shop-images').list('products', { limit: 1 })).data ?? [];
    if (existing[0]) {
      await c.storage.from('shop-images').remove([`products/${existing[0].name}`]);
      expect((await service().storage.from('shop-images').list('products', { search: existing[0].name })).data).toHaveLength(1);
    }
  });

  test('a member who has not confirmed their email does not see guest orders made with that email', async ({ db, tag }) => {
    const email = `audp.unconf.${tag}@example.com`;
    const s = service();
    const { data, error } = await s.auth.admin.createUser({ email, password: 'Member2027', email_confirm: false });
    if (error) throw error;
    const p = await db.product({ slug: `perm-u-${tag}`, name: `Audit Perm Unconf ${tag}`, category: 'kit', pricePence: 700, options: [{ label: 'One', stock: null }] });
    await anon().rpc('place_order', { items: [{ variant_id: p.variants.One, quantity: 1, tickets: [] }], buyer: { full_name: 'Me', email }, delivery: 'collect', card: '4242424242424242' });
    // Can't sign in with a password before confirming (enable_confirmations), which is the protection.
    const c = anon();
    const signIn = await c.auth.signInWithPassword({ email, password: 'Member2027' });
    expect(signIn.error).not.toBeNull();
    await s.auth.admin.deleteUser(data.user.id);
  });

  test('admins: add another admin by email (any case, spaces); unknown email explained; remove them again', async ({ page, db, tag }) => {
    const admin = await signInAdmin(page, db, tag);
    await db.account(`audp.helper.${tag}@example.com`, 'Helper2027', 'Audit Helper One');
    await admin.tab('Admins');
    await admin.app.getByLabel('Email of an existing account').fill(`  AUDP.HELPER.${tag.toUpperCase()}@EXAMPLE.COM `);
    await admin.app.getByRole('button', { name: 'Make admin' }).click();
    await expect(admin.app.locator('.sa-admins')).toContainText('Audit Helper');
    await admin.app.getByLabel('Email of an existing account').fill(`nobody.${tag}@example.com`);
    await admin.app.getByRole('button', { name: 'Make admin' }).click();
    await expect(admin.problem).toContainText('No account with that email');
    await admin.app.getByRole('button', { name: `Remove audp.helper.${tag}@example.com` }).click();
    await expect(admin.notice).toContainText('Admin removed');
    await expect(admin.app.locator('.sa-admins')).not.toContainText('Audit Helper One');
    // An admin can't remove themselves from the screen (no button on their own line).
    await expect(admin.app.locator('.sa-admins li', { hasText: `audp.admin.${tag}` })).toContainText('You');
  });

  test('a removed admin loses admin powers straight away, even with the page open', async ({ page, db, tag }) => {
    const helperEmail = `audp.helper2.${tag}@example.com`;
    const helperId = await db.account(helperEmail, 'Helper2027', 'Audit Helper Two', true);
    const admin = await signInAdmin(page, db, tag);
    const helper = await member(helperEmail, 'Helper2027');
    expect((await helper.rpc('is_club_admin')).data).toBe(true);
    await admin.tab('Admins');
    await admin.app.getByRole('button', { name: `Remove ${helperEmail}` }).click();
    await expect(admin.notice).toContainText('Admin removed');
    expect((await helper.rpc('is_club_admin')).data).toBe(false);
    expect((await helper.from('shop_orders').select('id').limit(5)).data).toEqual([]);
    expect(helperId).toBeTruthy();
  });
});
