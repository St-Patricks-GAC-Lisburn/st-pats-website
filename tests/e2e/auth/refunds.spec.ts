import { readFileSync } from 'node:fs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';
import { LocalSupabase } from '../api/LocalSupabase';
import { AccountPage } from '../pages/AccountPage';
import { ShopAdminPage } from '../pages/ClubShopPage';

/**
 * Refunds (docs/plans/club-shop.md "Refunds"): whole order or part (single tickets, some of a kit
 * line), the refund pop-up, refund emails, and the formatted + plain-text copies of every email.
 * Test design: equivalence classes (ticket, kit line, whole order), boundaries (nothing ticked, the
 * last unit, all left), state changes (paid → part refunded → refunded), errors (refunded twice,
 * two admins at once, a stale screen) and the buyer's view (emails, My account).
 */
const URL = process.env.LOCAL_SUPABASE_URL!;
const MAILPIT = process.env.MAILPIT_URL!;
const client = () => createClient(URL, process.env.LOCAL_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const service = () => createClient(URL, process.env.LOCAL_SUPABASE_SERVICE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const test = base.extend<{ db: LocalSupabase; tag: string }>({
  tag: async ({}, use, info) => use(`rf-${info.project.name}-${Date.now()}-${info.workerIndex}-${info.repeatEachIndex}-${info.retry}`),
  db: async ({ tag }, use) => {
    const db = new LocalSupabase();
    await use(db);
    await db.cleanup(tag);
  },
});

type Mail = { id: string; subject: string; html: string; text: string; raw: string };
/** Every email to an address, newest first, with both copies and the raw message. */
async function mailsTo(request: APIRequestContext, to: string, atLeast: number): Promise<Mail[]> {
  const until = Date.now() + 15_000;
  for (;;) {
    const res = await request.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:"${to}"`, limit: '50' } });
    const { messages } = (await res.json()) as { messages: { ID: string }[] | null };
    if ((messages?.length ?? 0) >= atLeast || Date.now() > until) {
      const out: Mail[] = [];
      for (const m of messages ?? []) {
        const msg = await (await request.get(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
        const raw = await (await request.get(`${MAILPIT}/api/v1/message/${m.ID}/raw`)).text();
        out.push({ id: m.ID, subject: msg.Subject, html: msg.HTML ?? '', text: msg.Text ?? '', raw });
      }
      return out;
    }
    await pause(300);
  }
}

/** Products and an order placed through place_order (as a shopper would), returning ids by name. */
async function setUp(db: LocalSupabase, tag: string, buyer: SupabaseClient = client()) {
  const gala = await db.product({ slug: `gala-${tag}`, name: `Refund Gala ${tag}`, category: 'events', pricePence: 4500, asksAttendeeName: true, asksDietary: true, options: [{ label: 'Adult', stock: 20 }] });
  const kit = await db.product({ slug: `kit-${tag}`, name: `Refund Jersey ${tag}`, category: 'kit', pricePence: 3000, options: [{ label: 'Medium', stock: 10 }] });
  return { gala, kit, buyer };
}
async function placeOrder(c: SupabaseClient, items: unknown[], email: string, delivery: 'post' | 'collect' = 'collect') {
  const { data, error } = await c.rpc('place_order', { items, buyer: { full_name: 'Rhona Refund', email }, delivery, card: '4242 4242 4242 4242' });
  if (error) throw error;
  return data as { id: string; number: number; total_pence: number };
}
async function itemIds(orderId: string): Promise<Record<string, string>> {
  const { data } = await service().from('shop_order_items').select('id, attendee_name, kind').eq('order_id', orderId);
  return Object.fromEntries((data as { id: string; attendee_name: string | null; kind: string }[]).map((i) => [i.attendee_name ?? i.kind, i.id]));
}
async function orderRow(orderId: string) {
  const { data } = await service().from('shop_orders').select('status, refunded_pence').eq('id', orderId).single<{ status: string; refunded_pence: number }>();
  return data!;
}
async function stockOf(variantId: string) {
  const { data } = await service().from('shop_variants').select('stock').eq('id', variantId).single<{ stock: number | null }>();
  return data!.stock;
}
async function signInAdmin(page: Page, db: LocalSupabase, tag: string): Promise<ShopAdminPage> {
  const email = `admin.${tag}@example.com`;
  await db.account(email, 'Admin2027', 'Refund Admin', true);
  const account = new AccountPage(page);
  await account.open();
  await account.signInWithPassword(email, 'Admin2027');
  await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible({ timeout: 15_000 });
  const admin = new ShopAdminPage(page);
  await admin.open();
  await admin.tab('Orders');
  return admin;
}
async function adminClient(email: string): Promise<SupabaseClient> {
  const c = client();
  const { error } = await c.auth.signInWithPassword({ email, password: 'Admin2027' });
  if (error) throw error;
  return c;
}
const galaTickets = (variant: string, names: string[]) => ({ variant_id: variant, quantity: names.length, tickets: names.map((n) => ({ attendee_name: n })) });

test.describe('refunds', () => {
  test('every email has a formatted copy (shown first) and a plain-text copy', async ({ db, tag, request }) => {
    const { gala, kit, buyer } = await setUp(db, tag);
    const email = `copies.${tag}@example.com`;
    const o = await placeOrder(buyer, [galaTickets(gala.variants.Adult!, ['Ann Copy']), { variant_id: kit.variants.Medium, quantity: 2 }], email, 'post');
    const [m] = await mailsTo(request, email, 1);
    // The formatted copy: a table, the club's link.
    expect(m!.html).toContain('<table');
    expect(m!.html).toContain('mailto:communications.lisburnstpatricks.antrim@gaa.ie');
    // The plain-text copy is ours (not made up by the mail viewer): every line, the sums, no HTML.
    expect(m!.text).toContain(`Order SP-${o.number}`);
    expect(m!.text).toContain(`Refund Gala ${tag} (Adult) – Ann Copy`);
    expect(m!.text).toContain('2 × £30.00 = £60.00');
    expect(m!.text).toContain('Postage: £3.50');
    expect(m!.text).toContain('Total paid: £108.50');
    expect(m!.text).not.toMatch(/<[a-z]/i);
    // One email, two copies: mail apps show the last copy they can, so the formatted one comes last.
    expect(m!.raw).toMatch(/multipart\/alternative/i);
    expect(m!.raw.search(/Content-Type: text\/plain/i)).toBeGreaterThan(-1);
    expect(m!.raw.search(/Content-Type: text\/plain/i)).toBeLessThan(m!.raw.search(/Content-Type: text\/html/i));
  });

  test('one ticket of three, then one jersey of two, then the rest: amounts, stock, emails, reports', async ({ page, db, tag, request }) => {
    test.setTimeout(120_000);
    const { gala, kit, buyer } = await setUp(db, tag);
    const email = `part.${tag}@example.com`;
    // 3 × 45 + 2 × 30 + 3.50 postage = 198.50
    const o = await placeOrder(buyer, [galaTickets(gala.variants.Adult!, ['Ann Part', 'Bob Part', 'Cat Part']), { variant_id: kit.variants.Medium, quantity: 2 }], email, 'post');
    const n = `SP-${o.number}`;
    expect(o.total_pence).toBe(19_850);
    const admin = await signInAdmin(page, db, tag);
    const dialog = page.getByRole('dialog', { name: `Refund ${n}` });

    // Step 1: Bob's ticket. Nothing ticked first: a clear message, nothing refunded.
    await admin.orderRow(n).getByRole('button', { name: `Refund ${n}` }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Nothing ticked yet.');
    await dialog.getByRole('button', { name: 'Refund selected (£0.00)' }).click();
    await expect(dialog.getByRole('alert')).toHaveText('Tick what to refund first (or choose Refund whole order).');
    await dialog.getByRole('checkbox', { name: /Bob Part/ }).check();
    await expect(dialog).toContainText('Refund selected: £45.00');
    await dialog.getByRole('button', { name: 'Refund selected (£45.00)' }).click();
    await expect(dialog).toContainText(`Refund £45.00 to Rhona Refund's card?`);
    await expect(dialog.locator('.sa-refund-list')).toHaveText(`Refund Gala ${tag} (Adult) – Bob Part: £45.00`);
    await dialog.getByRole('button', { name: 'Yes, refund £45.00' }).click();
    await expect(dialog).toBeHidden();
    await expect(admin.notice).toContainText(`${n}: £45.00 refunded. Stock and places are back, and Rhona Refund has been emailed.`);
    await expect(admin.orderRow(n)).toContainText('part refunded £45.00');
    expect(await orderRow(o.id)).toEqual({ status: 'paid', refunded_pence: 4500 });
    expect(await stockOf(gala.variants.Adult!)).toBe(18); // 20 − 3 + 1

    // The buyer's refund email: both copies, the ticket, the amount, the rest still confirmed.
    const [refund1] = await mailsTo(request, email, 2);
    expect(refund1!.subject).toBe(`Refund for your St Pats order ${n}`);
    expect(refund1!.html).toContain('Bob Part');
    expect(refund1!.html).toContain('<strong>£45.00</strong>');
    expect(refund1!.html).toContain('card ending 4242');
    expect(refund1!.html).toContain('still confirmed');
    expect(refund1!.html).not.toContain('Postage');
    expect(refund1!.text).toContain('Refunded: £45.00');
    expect(refund1!.raw).toMatch(/multipart\/alternative/i);

    // Reports for the gala: kept £90, refunded £45; Bob's row says refunded, and the tick box hides it.
    await admin.tab('Reports');
    await admin.app.getByLabel('Product or event').selectOption({ label: `Refund Gala ${tag}` });
    const tile = (label: string) => admin.app.locator('.sa-tile', { hasText: label }).locator('dd');
    await expect(tile('Sales')).toHaveText('£90.00');
    await expect(tile('Refunded')).toHaveText('£45.00');
    const who = admin.app.locator('.sa-who tbody tr');
    await expect(who).toHaveCount(3);
    await expect(who.filter({ hasText: 'Bob Part' })).toContainText('Refunded – cancelled');
    const dl = page.waitForEvent('download');
    await admin.app.getByRole('button', { name: 'Download CSV' }).click();
    const csv = readFileSync((await (await dl).path())!, 'utf8');
    expect(csv).toMatch(new RegExp(`${n},[^\\n]*,refunded,[^\\n]*,1,45\\.00,,,,Bob Part`));
    await admin.app.getByLabel('Include refunds in the list').uncheck();
    await expect(who).toHaveCount(2);
    await expect(admin.app.locator('.sa-who')).not.toContainText('Bob Part');

    // Step 2: one jersey of two (a number to choose, not a tick).
    await admin.tab('Orders');
    await admin.orderRow(n).getByRole('button', { name: `Refund ${n}` }).click();
    await expect(dialog.getByText('Bob Part: refunded')).toBeVisible();
    await dialog.getByLabel(new RegExp(`Refund Jersey ${tag} \\(Medium\\) · £30.00 each \\(2 left\\)`)).selectOption('1');
    await expect(dialog).toContainText('Refund selected: £30.00');
    await dialog.getByRole('button', { name: 'Refund selected (£30.00)' }).click();
    await dialog.getByRole('button', { name: 'Yes, refund £30.00' }).click();
    await expect(admin.orderRow(n)).toContainText('part refunded £75.00');
    expect(await stockOf(kit.variants.Medium!)).toBe(9); // 10 − 2 + 1

    // Items pop-up: each line's state, and the refunds in the totals.
    await admin.orderRow(n).getByRole('button', { name: /View items/ }).click();
    const items = page.getByRole('dialog', { name: `Items in ${n}` });
    await expect(items.locator('tr', { hasText: 'Bob Part' })).toContainText('Cancelled (refunded)');
    await expect(items.locator('tr', { hasText: 'Ann Part' })).toContainText('Confirmed');
    await expect(items.locator('tr', { hasText: 'Refund Jersey' })).toContainText('1 of 2 refunded');
    await expect(items.locator('tfoot')).toContainText('Refunded£75.00');
    await items.getByRole('button', { name: 'Close' }).click();

    // Step 3: the rest, with the postage: 45 + 45 + 30 + 3.50.
    await admin.orderRow(n).getByRole('button', { name: `Refund ${n}` }).click();
    await dialog.getByRole('button', { name: 'Refund whole order (£123.50)' }).click();
    await expect(dialog.locator('.sa-refund-list')).toContainText('Postage: £3.50');
    await expect(dialog).toContainText('Nothing will be left on this order.');
    await dialog.getByRole('button', { name: `Yes, refund ${n} in full (£123.50)` }).click();
    await expect(admin.notice).toContainText(`${n}: £123.50 refunded (the whole order).`);
    await expect(admin.orderRow(n)).toContainText('Refunded');
    await expect(admin.orderRow(n).getByRole('button', { name: `Refund ${n}` })).toHaveCount(0);
    expect(await orderRow(o.id)).toEqual({ status: 'refunded', refunded_pence: 19_850 });
    expect(await stockOf(gala.variants.Adult!)).toBe(20);
    expect(await stockOf(kit.variants.Medium!)).toBe(10);
    const mails = await mailsTo(request, email, 4);
    expect(mails.map((m) => m.subject)).toEqual([`Refund for your St Pats order ${n}`, `Refund for your St Pats order ${n}`, `Refund for your St Pats order ${n}`, `Your St Pats order ${n}`]);
    expect(mails[0]!.html).toContain('Postage');
    expect(mails[0]!.html).toContain('There is nothing left on this order.');
    expect(mails[0]!.text).toContain('Refunded: £123.50');
  });

  test('one ticket bought: straight to "Yes, refund"; Keep, Escape and Close change nothing', async ({ page, db, tag }) => {
    const { gala, buyer } = await setUp(db, tag);
    const o = await placeOrder(buyer, [galaTickets(gala.variants.Adult!, ['Solo Ticket'])], `solo.${tag}@example.com`);
    const n = `SP-${o.number}`;
    const admin = await signInAdmin(page, db, tag);
    const dialog = page.getByRole('dialog', { name: `Refund ${n}` });
    const refund = admin.orderRow(n).getByRole('button', { name: `Refund ${n}` });

    await refund.click();
    await expect(dialog.getByRole('button', { name: `Yes, refund ${n} in full (£45.00)` })).toBeFocused();
    await expect(dialog.getByRole('checkbox')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Keep the order' }).click();
    await expect(dialog).toBeHidden();
    await expect(refund).toBeFocused();
    await refund.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(refund).toBeFocused();
    await refund.click();
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(dialog).toBeHidden();
    expect(await orderRow(o.id)).toEqual({ status: 'paid', refunded_pence: 0 });

    await refund.click();
    await dialog.getByRole('button', { name: `Yes, refund ${n} in full (£45.00)` }).click();
    await expect(admin.orderRow(n)).toContainText('Refunded – entry cancelled');
    await expect(admin.orderRow(n)).toContainText('(cancelled)');
    expect(await orderRow(o.id)).toEqual({ status: 'refunded', refunded_pence: 4500 });
  });

  test('Back and Cancel change nothing; the refund pop-up is accessible and fits the screen', async ({ page, db, tag }) => {
    const { gala, kit, buyer } = await setUp(db, tag);
    const o = await placeOrder(buyer, [galaTickets(gala.variants.Adult!, ['Ann Look', 'Bob Look']), { variant_id: kit.variants.Medium, quantity: 3 }], `look.${tag}@example.com`, 'post');
    const n = `SP-${o.number}`;
    const admin = await signInAdmin(page, db, tag);
    const dialog = page.getByRole('dialog', { name: `Refund ${n}` });
    await admin.orderRow(n).getByRole('button', { name: `Refund ${n}` }).click();
    expect(await admin.accessibilityProblems()).toEqual([]);
    const box = (await dialog.boundingBox())!;
    const width = page.viewportSize()!.width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await admin.sidewaysScroll()).toBe(0);

    // Choosing and going Back keeps the choice; Cancel throws it away.
    await dialog.getByRole('checkbox', { name: /Ann Look/ }).check();
    await dialog.getByLabel(/Refund Jersey .*\(3 left\)/).selectOption('2');
    await expect(dialog).toContainText('Refund selected: £105.00');
    await dialog.getByRole('button', { name: 'Refund selected (£105.00)' }).click();
    expect(await admin.accessibilityProblems()).toEqual([]);
    await dialog.getByRole('button', { name: 'Back' }).click();
    await expect(dialog.getByRole('checkbox', { name: /Ann Look/ })).toBeChecked();
    await expect(dialog.getByLabel(/Refund Jersey .*\(3 left\)/)).toHaveValue('2');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
    await admin.orderRow(n).getByRole('button', { name: `Refund ${n}` }).click();
    await expect(dialog).toContainText('Nothing ticked yet.');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect(await orderRow(o.id)).toEqual({ status: 'paid', refunded_pence: 0 });
  });

  test('two admins refunding the same ticket at once: it is refunded once', async ({ db, tag, request }) => {
    const { gala, buyer } = await setUp(db, tag);
    const email = `race.${tag}@example.com`;
    const o = await placeOrder(buyer, [galaTickets(gala.variants.Adult!, ['Ann Race', 'Bob Race'])], email);
    const ids = await itemIds(o.id);
    await db.account(`admin1.${tag}@example.com`, 'Admin2027', 'Admin One', true);
    await db.account(`admin2.${tag}@example.com`, 'Admin2027', 'Admin Two', true);
    const [a1, a2] = await Promise.all([adminClient(`admin1.${tag}@example.com`), adminClient(`admin2.${tag}@example.com`)]);
    const lines = [{ item_id: ids['Bob Race'], quantity: 1 }];
    const results = await Promise.all([a1.rpc('admin_refund_items', { order_id: o.id, lines }), a2.rpc('admin_refund_items', { order_id: o.id, lines })]);
    expect(results.filter((r) => !r.error)).toHaveLength(1);
    expect(results.find((r) => r.error)!.error!.message).toBe(`Already refunded: Refund Gala ${tag} (Adult) – Bob Race`);
    expect(await orderRow(o.id)).toEqual({ status: 'paid', refunded_pence: 4500 });
    expect(await stockOf(gala.variants.Adult!)).toBe(19);
    await pause(1500);
    expect((await mailsTo(request, email, 2)).filter((m) => m.subject.startsWith('Refund'))).toHaveLength(1);
  });

  test('a stale screen: another admin refunded it first, so the pop-up explains and nothing is doubled', async ({ page, db, tag }) => {
    const { gala, buyer } = await setUp(db, tag);
    const o = await placeOrder(buyer, [galaTickets(gala.variants.Adult!, ['Ann Stale', 'Bob Stale'])], `stale.${tag}@example.com`);
    const n = `SP-${o.number}`;
    const ids = await itemIds(o.id);
    const admin = await signInAdmin(page, db, tag);
    const dialog = page.getByRole('dialog', { name: `Refund ${n}` });
    await admin.orderRow(n).getByRole('button', { name: `Refund ${n}` }).click();
    await dialog.getByRole('checkbox', { name: /Bob Stale/ }).check();
    await dialog.getByRole('button', { name: 'Refund selected (£45.00)' }).click();
    // Meanwhile, on another device:
    const other = await adminClient(`admin.${tag}@example.com`);
    expect((await other.rpc('admin_refund_items', { order_id: o.id, lines: [{ item_id: ids['Bob Stale'], quantity: 1 }] })).error).toBeNull();
    await dialog.getByRole('button', { name: 'Yes, refund £45.00' }).click();
    await expect(dialog.getByRole('alert')).toHaveText(`Already refunded: Refund Gala ${tag} (Adult) – Bob Stale`);
    expect(await orderRow(o.id)).toEqual({ status: 'paid', refunded_pence: 4500 });
  });

  test('the buyer: Resend after a part refund shows it; My account shows the refunded ticket', async ({ page, db, tag, request }) => {
    const email = `member.${tag}@example.com`;
    await db.account(email, 'Member2027', 'Rhona Refund');
    const member = client();
    await member.auth.signInWithPassword({ email, password: 'Member2027' });
    const { gala } = await setUp(db, tag, member);
    const o = await placeOrder(member, [galaTickets(gala.variants.Adult!, ['Ann Mine', 'Bob Mine'])], email);
    const ids = await itemIds(o.id);
    await db.account(`admin.${tag}@example.com`, 'Admin2027', 'Refund Admin', true);
    const admin = await adminClient(`admin.${tag}@example.com`);
    expect((await admin.rpc('admin_refund_items', { order_id: o.id, lines: [{ item_id: ids['Bob Mine'], quantity: 1 }] })).error).toBeNull();
    await pause(1100);
    expect((await admin.rpc('admin_resend_receipt', { order_id: o.id })).error).toBeNull();
    const mails = await mailsTo(request, email, 3);
    const resent = mails.find((m) => m.subject === `Your St Pats order SP-${o.number}`)!;
    expect(mails[0]!.subject).toBe(`Your St Pats order SP-${o.number}`);
    expect(mails[0]!.html).toContain('Bob Mine <em>(refunded)</em>');
    expect(mails[0]!.html).toContain('Refunded</td><td style="text-align:right">£45.00');
    expect(mails[0]!.text).toContain('Bob Mine (refunded)');
    expect(resent).toBeTruthy();

    const account = new AccountPage(page);
    await account.open();
    await account.signInWithPassword(email, 'Member2027');
    const orders = account.app.locator('.account-orders');
    await expect(orders).toContainText(`SP-${o.number}`);
    await expect(orders).toContainText('Confirmed · part refunded £45.00');
    await expect(orders.locator('li li', { hasText: 'Bob Mine' })).toContainText('(refunded)');
    await expect(orders.locator('li li', { hasText: 'Ann Mine' })).not.toContainText('refunded');
  });
});
