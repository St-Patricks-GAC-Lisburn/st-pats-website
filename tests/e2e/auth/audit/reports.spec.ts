import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { expect, test as base, type Locator } from '@playwright/test';
import { LocalSupabase } from '../../api/LocalSupabase';
import { AccountPage } from '../../pages/AccountPage';
import { ShopAdminPage } from '../../pages/ClubShopPage';

/**
 * Audit: Reports, figures and CSV against a known, tagged dataset written straight into the local
 * database (backdated orders, postage, refunds, a hidden and a deleted product, 25 orders for paging).
 */
const test = base.extend<{ db: LocalSupabase; tag: string }>({
  tag: async ({}, use, info) => use(`audr-${info.project.name}-${Date.now()}-${info.workerIndex}-${info.repeatEachIndex}-${info.retry}`),
  db: async ({ tag }, use) => {
    const db = new LocalSupabase();
    await use(db);
    await db.cleanup(tag);
  },
});

const service = () => createClient(process.env.LOCAL_SUPABASE_URL!, process.env.LOCAL_SUPABASE_SERVICE_KEY!, { auth: { persistSession: false } });
const pence = (s: string) => (s.trim() ? Math.round(Number(s.replace(/[£,]/g, '')) * 100) : 0);

function parseCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, ''); // the BOM Excel needs
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push(field), (field = '');
    else if (c === '\n') row.push(field), rows.push(row), (row = []), (field = '');
    else field += c;
  }
  return rows;
}

type Item = { product: { id: string; name: string } | null; name?: string; label: string; kind: 'item' | 'ticket'; unit: number; qty?: number; attendee?: string; dietary?: string };
async function placeOrder(tag: string, n: number, o: { createdAt: string; postage?: number; status?: string; name?: string; items: Item[] }): Promise<{ id: string; number: string }> {
  const db = service();
  const total = o.items.reduce((s, i) => s + i.unit * (i.qty ?? 1), 0) + (o.postage ?? 0);
  const { data, error } = await db
    .from('shop_orders')
    .insert({ email: `buyer${n}.${tag}@example.com`, full_name: o.name ?? `Audit Buyer ${n}`, phone: '07700 900111', delivery: o.postage ? 'post' : 'collect', postage_pence: o.postage ?? 0, total_pence: total, status: o.status ?? 'paid', created_at: o.createdAt })
    .select('id, number')
    .single<{ id: string; number: number }>();
  if (error) throw error;
  const items = o.items.map((i) => ({ order_id: data.id, product_id: i.product?.id ?? null, product_name: i.name ?? i.product!.name, variant_label: i.label, kind: i.kind, unit_pence: i.unit, quantity: i.qty ?? 1, attendee_name: i.attendee ?? null, dietary: i.dietary ?? null }));
  const r = await db.from('shop_order_items').insert(items);
  if (r.error) throw r.error;
  return { id: data.id, number: `SP-${data.number}` };
}

const tile = (app: Locator, label: string) => app.locator('.sa-tile', { hasText: label }).locator('dd');

test('reports and CSV agree with an independently computed dataset', async ({ page, db, tag }, info) => {
  test.skip(info.project.name !== 'desktop', 'one dataset run is enough');
  test.setTimeout(180_000);
  const T = tag;
  await db.account(`admin.${T}@example.com`, 'Admin2027', 'Audit Admin', true);
  const jersey = await db.product({ slug: `jersey-${T}`, name: `Audit Jersey ${T}`, category: 'kit', pricePence: 3000, options: [{ label: 'Small', stock: null }] });
  const gala = await db.product({ slug: `gala-${T}`, name: `Audit Gala ${T}`, category: 'events', pricePence: 4500, asksAttendeeName: true, options: [{ label: 'Adult', stock: null }] });
  const hidden = await db.product({ slug: `hidden-${T}`, name: `Audit Hidden ${T}`, category: 'fundraisers', pricePence: 1500, options: [{ label: 'Entry', stock: null }] });
  const gone = await db.product({ slug: `gone-${T}`, name: `Audit Gone ${T}`, category: 'fundraisers', pricePence: 1000, options: [{ label: 'Ticket', stock: null }] });
  const J = { id: jersey.id, name: `Audit Jersey ${T}` };
  const G = { id: gala.id, name: `Audit Gala ${T}` };
  const H = { id: hidden.id, name: `Audit Hidden ${T}` };
  const X = { id: gone.id, name: `Audit Gone ${T}` };

  const o1 = await placeOrder(T, 1, { createdAt: '2026-03-05T10:00:00Z', postage: 350, items: [{ product: J, label: 'Small', kind: 'item', unit: 3000, qty: 2 }] });
  await placeOrder(T, 2, {
    createdAt: '2026-03-31T23:30:00Z',
    name: 'Ó Néill, "Seán"',
    items: [
      { product: G, label: 'Adult', kind: 'ticket', unit: 4500, attendee: 'Aoife Ní Bhriain', dietary: 'Nuts,\nno dairy' },
      { product: G, label: 'Adult', kind: 'ticket', unit: 4500, attendee: 'Bob "BJ" Jones' },
    ],
  });
  const o3 = await placeOrder(T, 3, { createdAt: '2026-04-15T10:00:00Z', postage: 350, status: 'refunded', items: [{ product: J, label: 'Small', kind: 'item', unit: 3000 }, { product: G, label: 'Adult', kind: 'ticket', unit: 4500, attendee: 'Refunded Person' }] });
  await placeOrder(T, 4, { createdAt: '2026-04-20T10:00:00Z', items: [{ product: H, label: 'Entry', kind: 'ticket', unit: 1500 }] });
  await placeOrder(T, 5, { createdAt: '2026-05-01T10:00:00Z', items: [1, 2, 3].map(() => ({ product: X, label: 'Ticket', kind: 'ticket' as const, unit: 1000 })) });
  for (let k = 0; k < 25; k++) {
    await placeOrder(T, 10 + k, { createdAt: `2026-05-${String(2 + k).padStart(2, '0')}T12:00:00Z`, name: k === 0 ? '=HYPERLINK("http://evil.example","Click")' : undefined, items: [{ product: G, label: 'Adult', kind: 'ticket', unit: 4500, attendee: `Guest ${k}` }] });
  }
  const s = service();
  await s.from('shop_products').update({ active: false }).eq('id', hidden.id);
  await s.from('shop_products').delete().eq('id', gone.id);

  const account = new AccountPage(page);
  await account.open();
  await account.signInWithPassword(`admin.${T}@example.com`, 'Admin2027');
  await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  const admin = new ShopAdminPage(page);
  await admin.open();
  await admin.tab('Reports');
  const app = admin.app;
  const product = app.getByLabel('Product or event');

  // Gala: 2 + 1 refunded + 25 tickets.
  await product.selectOption({ label: G.name });
  await expect(tile(app, 'Sales')).toHaveText('£1215.00'); // 9000 + 25 × 4500
  await expect(tile(app, 'Orders')).toHaveText('26');
  await expect(tile(app, 'Refunded')).toHaveText('£45.00'); // the gala line of the refunded order, not its jersey or postage
  await expect(tile(app, 'Lines below')).toHaveText('28');
  const byProduct = app.locator('table', { has: page.getByRole('columnheader', { name: 'Sold' }) });
  await expect(byProduct.locator('tbody tr')).toHaveCount(1);
  await expect(byProduct.locator('tbody tr')).toContainText('27'); // paid tickets
  const bars = app.locator('.sa-bars li');
  // Order 2 was 23:30 UTC on 31 March: 00:30 on 1 April in Lisburn (BST), so April.
  await expect(bars).toHaveText([/April 2026.*£90\.00/, /May 2026.*£1125\.00/]);

  // Paging: 10 a page over 28 lines; changing the filter goes back to page 1.
  await app.getByLabel('Show').selectOption('10');
  const who = app.locator('.sa-who tbody tr');
  const count = app.locator('.sa-pager__count').first();
  await expect(who).toHaveCount(10);
  await expect(count).toHaveText('Showing 1–10 of 28');
  const next = app.getByRole('button', { name: 'Next page' }).first();
  await next.click();
  await expect(count).toHaveText('Showing 11–20 of 28');
  await next.click();
  await expect(count).toHaveText('Showing 21–28 of 28');
  await expect(who).toHaveCount(8);
  await expect(next).toBeDisabled();
  await app.getByLabel('Include refunds in the list').uncheck();
  await expect(count).toHaveText('Showing 1–10 of 27');
  for (const [per, rows] of [['20', 20], ['50', 27], ['100', 27]] as const) {
    await app.getByLabel('Show').selectOption(per);
    await expect(who).toHaveCount(rows);
  }
  await app.getByLabel('Include refunds in the list').check();

  // CSV for Gala: every line, not just the page; escaping; file name.
  await app.getByLabel('Show').selectOption('10');
  const dl = page.waitForEvent('download');
  await app.getByRole('button', { name: 'Download CSV' }).click();
  const file = await dl;
  expect(file.suggestedFilename()).toBe('st-pats-shop-report.csv');
  const [head, ...lines] = parseCsv(readFileSync((await file.path())!, 'utf8'));
  expect(head).toEqual(['Order', 'Date', 'Status', 'Buyer', 'Email', 'Mobile', 'Product', 'Option', 'Qty', 'Amount', 'Postage', 'Order total', 'Refunded', 'Ticket name', 'Dietary', 'Child', 'Age group']);
  expect(lines).toHaveLength(28);
  const col = (n: string) => head!.indexOf(n);
  expect(lines.reduce((t, l) => t + pence(l[col('Amount')]!), 0)).toBe(126_000);
  expect(lines.every((l) => l[col('Postage')] === '' && l[col('Order total')] === '')).toBe(true);
  expect(lines.filter((l) => l[col('Status')] === 'refunded')).toHaveLength(1);
  const fada = lines.find((l) => l[col('Ticket name')] === 'Aoife Ní Bhriain')!;
  expect(fada[col('Buyer')]).toBe('Ó Néill, "Seán"');
  expect(fada[col('Dietary')]).toBe('Nuts,\nno dairy');
  expect(lines.some((l) => l[col('Ticket name')] === 'Bob "BJ" Jones')).toBe(true);

  // Jersey: postage is not the jersey's; the refunded order counts in Refunded only.
  await product.selectOption({ label: J.name });
  await expect(count).toHaveText('Showing 1–2 of 2');
  await expect(tile(app, 'Sales')).toHaveText('£60.00');
  await expect(tile(app, 'Orders')).toHaveText('1');
  await expect(tile(app, 'Refunded')).toHaveText('£30.00');

  // Hidden products are still reportable; deleted ones as "(removed)".
  await product.selectOption({ label: H.name });
  await expect(tile(app, 'Sales')).toHaveText('£15.00');
  await product.selectOption({ label: `${X.name} (removed)` });
  await expect(tile(app, 'Sales')).toHaveText('£30.00');
  await expect(tile(app, 'Lines below')).toHaveText('3');
  await expect(app.locator('table', { has: page.getByRole('columnheader', { name: 'Sold' }) }).locator('tbody tr')).toContainText([`${X.name}`]);

  // Date filters inclusive (UTC dates as the report uses them) and From after To.
  await product.selectOption({ label: G.name });
  await app.getByLabel('From').fill('2026-05-02');
  await app.getByLabel('To').fill('2026-05-02');
  await expect(tile(app, 'Orders')).toHaveText('1');
  await app.getByLabel('From').fill('2026-06-01');
  await app.getByLabel('To').fill('2026-03-01');
  await expect(tile(app, 'Orders')).toHaveText('0');
  await expect(app.locator('.sa-who')).toContainText('No orders match.');
  await app.getByLabel('From').fill('');
  await app.getByLabel('To').fill('');

  // Whole shop, refunds out: CSV from the same page load tallies with the tiles.
  await product.selectOption({ label: 'All products' });
  await app.getByLabel('Include refunds in the list').uncheck();
  const sales = pence((await tile(app, 'Sales').textContent())!);
  const orders = Number(await tile(app, 'Orders').textContent());
  const dl2 = page.waitForEvent('download');
  await app.getByRole('button', { name: 'Download CSV' }).click();
  const [h2, ...all] = parseCsv(readFileSync((await (await dl2).path())!, 'utf8'));
  const c2 = (n: string) => h2!.indexOf(n);
  const sum = (n: string) => all.reduce((t, l) => t + pence(l[c2(n)]!), 0);
  expect(sum('Amount') + sum('Postage')).toBe(sales);
  expect(sum('Order total') - sum('Refunded')).toBe(sales); // part refunds: paid less refunded
  expect(new Set(all.map((l) => l[c2('Order')])).size).toBe(orders);

  // Orders tab: the refunded order with postage; the pop-up's lines + postage = its total.
  await admin.tab('Orders');
  await app.getByLabel('Show').selectOption('100');
  const row = async (number: string) => {
    for (let i = 0; i < 20; i++) {
      const r = admin.orderRow(number);
      if (await r.count()) return r;
      await app.getByRole('button', { name: 'Next page' }).first().click();
    }
    throw new Error(`${number} not found`);
  };
  const r3 = await row(o3.number);
  await expect(r3).toContainText('£78.50');
  await r3.getByRole('button', { name: /View items/ }).click();
  const dialog = page.getByRole('dialog');
  const amounts = await dialog.locator('tbody td.num:nth-of-type(3)').allTextContents();
  expect(amounts.reduce((t, a) => t + pence(a), 0) + 350).toBe(7850);
  await expect(dialog.locator('tfoot')).toContainText('Postage£3.50');
  await expect(dialog.locator('tfoot')).toContainText('£78.50');
  await expect(dialog).toContainText('Cancelled');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await admin.tab('Orders');
  await app.getByLabel('Show').selectOption('100');
  await expect(await row(o1.number)).toContainText('× 2');
});

// Was a bug (fixed after the shop audit): Reports date an order by its UTC day, the Orders tab by UK local time. An order at 00:30 UK time on
// 1 April 2026 (23:30 UTC on 31 March, during BST) shows as "1 Apr 2026" in Orders but "2026-03-31" and
// "March 2026" in Reports, and a From/To of 1 April misses it. src/services/ShopReport.ts (createdAt.slice(0, 10)).
test('an order just after midnight UK time (BST) is dated the same in Orders and Reports', async ({ page, db, tag }, info) => {
  test.skip(info.project.name !== 'desktop', 'one run is enough');
  const T = tag;
  await db.account(`tz.${T}@example.com`, 'Admin2027', 'TZ Admin', true);
  const p = await db.product({ slug: `tz-${T}`, name: `Audit TZ ${T}`, category: 'events', pricePence: 1000, options: [{ label: 'Ticket', stock: null }] });
  const o = await placeOrder(T, 1, { createdAt: '2026-03-31T23:30:00Z', items: [{ product: { id: p.id, name: `Audit TZ ${T}` }, label: 'Ticket', kind: 'ticket', unit: 1000 }] });
  await page.emulateMedia({});
  const account = new AccountPage(page);
  await account.open();
  await account.signInWithPassword(`tz.${T}@example.com`, 'Admin2027');
  await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  const admin = new ShopAdminPage(page);
  await admin.open();
  await admin.tab('Reports');
  await admin.app.getByLabel('Product or event').selectOption({ label: `Audit TZ ${T}` });
  await expect(admin.app.locator('.sa-who tbody tr').first()).toContainText(`${o.number}2026-04-01`);
  await expect(admin.app.locator('.sa-bars')).toContainText('April 2026');
});

test('the items pop-up fits a phone and is accessible', async ({ page, db, tag }, info) => {
  test.skip(info.project.name !== 'mobile', 'phone size');
  const T = tag;
  await db.account(`ph.${T}@example.com`, 'Admin2027', 'Phone Admin', true);
  const p = await db.product({ slug: `ph-${T}`, name: `Audit Phone Product With A Long Name ${T}`, category: 'events', pricePence: 4500, options: [{ label: 'Adult', stock: null }] });
  const P = { id: p.id, name: `Audit Phone Product With A Long Name ${T}` };
  const o = await placeOrder(T, 1, { createdAt: new Date().toISOString(), postage: 350, items: [1, 2, 3].map((k) => ({ product: P, label: 'Adult', kind: 'ticket' as const, unit: 4500, attendee: `Person ${k} With A Long Name`, dietary: 'Vegetarian, no nuts, coeliac' })) });
  const account = new AccountPage(page);
  await account.open();
  await account.signInWithPassword(`ph.${T}@example.com`, 'Admin2027');
  await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  const admin = new ShopAdminPage(page);
  await admin.open();
  await admin.tab('Orders');
  await admin.orderRow(o.number).getByRole('button', { name: /View items/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(await admin.sidewaysScroll()).toBe(0);
  expect(await admin.accessibilityProblems()).toEqual([]);
  await expect(dialog.locator('tfoot')).toContainText('£138.50');
});
