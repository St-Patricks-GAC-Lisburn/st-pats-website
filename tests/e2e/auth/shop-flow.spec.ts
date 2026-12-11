import { readFileSync } from 'node:fs';
import { expect, test as base, type Browser } from '@playwright/test';
import { LocalSupabase } from '../api/LocalSupabase';
import { Mailbox } from '../api/Mailbox';
import { AccountPage } from '../pages/AccountPage';
import { ClubShopPage, ShopAdminPage } from '../pages/ClubShopPage';

/**
 * The whole shop, start to finish (docs/plans/club-shop.md): an admin adds products through the
 * admin screens, ten people (guests and members, each in their own browser) buy them at the same
 * time, two race for the last camp place, and the admin's figures add up. Desktop size only: one
 * long run is enough.
 */
const test = base.extend<{ db: LocalSupabase; mailbox: Mailbox; tag: string }>({
  tag: async ({}, use, info) => use(`flow-${Date.now()}-${info.retry}`),
  db: async ({ tag }, use) => {
    const db = new LocalSupabase();
    await use(db);
    await db.cleanup(tag);
  },
  mailbox: async ({ request }, use) => use(new Mailbox(request)),
});

/** "£1,234.50" or "1234.50" in pence; blank is 0. */
const pence = (s: string) => (s.trim() ? Math.round(Number(s.replace(/[£,]/g, '')) * 100) : 0);

/** A small CSV reader: quoted fields may hold commas and doubled quotes. */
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

type Line = { product: string; option?: string; qty: number; names?: string[]; dietary?: string[]; children?: [string, string][] };
type Buyer = { name: string; email: string; password?: string; post?: boolean; lines: Line[] };

/** One person buying, in their own browser: sign in if a member, add to basket, fill details, pay. */
async function buy(browser: Browser, b: Buyer, pay?: Promise<void>): Promise<{ number?: string; problem?: string }> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  try {
    if (b.password) {
      const account = new AccountPage(page);
      await account.open();
      await account.signInWithPassword(b.email, b.password);
      await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    }
    const shop = new ClubShopPage(page);
    for (const line of b.lines) {
      await shop.open();
      await shop.openProduct(line.product);
      await shop.add(line.option ?? null, line.qty);
      await expect(shop.app.getByRole('status')).toContainText('Added');
    }
    await shop.openBasket();
    let name = 0;
    let child = 0;
    for (const line of b.lines) {
      for (const [i, n] of (line.names ?? []).entries()) {
        await shop.fillNth('Name on ticket', name, n);
        if (line.dietary?.[i]) await shop.fillNth('Dietary needs (optional)', name, line.dietary[i]!);
        name++;
      }
      for (const [c, age] of line.children ?? []) {
        await shop.fillNth("Child's name", child, c);
        await shop.app.getByLabel('Age group').nth(child).selectOption(age);
        child++;
      }
    }
    if (pay) await pay; // wait for the starting gun (the race for the last place)
    await shop.checkout({ name: b.name, email: b.email, phone: '07700 900000' }, '4242 4242 4242 4242', b.post);
    const done = shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ });
    await expect(done.or(shop.problem)).toBeVisible();
    if (await done.isVisible()) return { number: (await done.textContent())!.match(/SP-\d+/)![0] };
    return { problem: (await shop.problem.textContent()) ?? '' };
  } finally {
    await context.close();
  }
}

test('an admin adds products in the admin screens; ten people buy at once; the last place goes once; the figures add up', async ({ page, browser, db, mailbox, tag }, info) => {
  test.skip(info.project.name !== 'desktop', 'one long run is enough');
  test.setTimeout(240_000);
  const T = tag;

  // 1. The admin adds three products through the admin screens -------------------------------------
  await db.account(`admin.${T}@example.com`, 'Admin2027', 'Flow Admin', true);
  const account = new AccountPage(page);
  await account.open();
  await account.signInWithPassword(`admin.${T}@example.com`, 'Admin2027');
  await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
  const admin = new ShopAdminPage(page);

  async function addProduct(p: { name: string; type: 'item' | 'ticket'; category: string; price: string; options: [string, string, string][]; asks?: string[] }) {
    await admin.open();
    await admin.app.getByRole('button', { name: 'Add a product' }).click();
    await admin.app.getByLabel('Name', { exact: true }).fill(p.name);
    await admin.app.getByLabel('Type').selectOption(p.type);
    await admin.app.getByRole('checkbox', { name: p.category, exact: true }).check();
    await admin.app.getByLabel('Price (£)').fill(p.price);
    for (const a of p.asks ?? []) await admin.app.getByLabel(a).check();
    for (const [i, [label, price, stock]] of p.options.entries()) {
      if (i > 0) await admin.app.getByRole('button', { name: 'Add another option' }).click();
      await admin.app.getByLabel('Option name').nth(i).fill(label);
      await admin.app.getByLabel('Option price (£, blank for the main price)').nth(i).fill(price);
      await admin.app.getByLabel('Places or stock (blank for no limit)').nth(i).fill(stock);
    }
    await admin.app.getByRole('button', { name: 'Save product' }).click();
    await expect(admin.notice).toContainText(`Saved: ${p.name}`);
  }

  const JERSEY = `Flow Jersey ${T}`;
  const GALA = `Flow Gala ${T}`;
  const CAMP = `Flow Camp ${T}`;
  await addProduct({ name: JERSEY, type: 'item', category: 'Club kit', price: '30', options: [['Small', '', '5'], ['Medium', '', '5']] });
  await addProduct({ name: GALA, type: 'ticket', category: 'Events', price: '45', asks: ['Ask for a name on each ticket', 'Ask about dietary needs'], options: [['Adult', '', '20'], ['Under 18', '20', '10']] });
  await addProduct({ name: CAMP, type: 'ticket', category: 'Camps', price: '25', asks: ["Ask for the child's name and age group (camps)"], options: [['Camp place', '', '3']] });

  // 2. Ten people: five guests, five members (accounts with passwords) ----------------------------
  const member = async (n: number) => {
    const email = `member${n}.${T}@example.com`;
    await db.account(email, 'Member2027', `Member ${n} ${T}`);
    return { name: `Member ${n}`, email, password: 'Member2027' };
  };
  const guest = (n: number) => ({ name: `Guest ${n}`, email: `guest${n}.${T}@example.com` });
  const [m1, m2, m3, m4, m5] = await Promise.all([1, 2, 3, 4, 5].map(member));
  const buyers: Buyer[] = [
    { ...guest(1), lines: [{ product: JERSEY, option: 'Small', qty: 1 }, { product: GALA, option: 'Adult (£45.00)', qty: 2, names: ['Ann One', 'Bob One'], dietary: ['Vegetarian'] }] },
    { ...m1!, post: true, lines: [{ product: JERSEY, option: 'Medium', qty: 2 }] },
    { ...guest(2), lines: [{ product: GALA, option: 'Under 18 (£20.00)', qty: 1, names: ['Young Two'] }] },
    { ...m2!, lines: [{ product: CAMP, qty: 1, children: [['Child Three', 'U10']] }] },
    { ...guest(3), lines: [{ product: GALA, option: 'Adult (£45.00)', qty: 1, names: ['Guest Three'] }] },
    { ...m3!, lines: [{ product: JERSEY, option: 'Small', qty: 2 }] },
    { ...guest(4), lines: [{ product: CAMP, qty: 1, children: [['Child Four', 'U8']] }] },
    { ...m4!, lines: [{ product: GALA, option: 'Adult (£45.00)', qty: 3, names: ['Cat Four', 'Dan Four', 'Eve Four'], dietary: ['', 'Gluten free'] }] },
  ];

  // Eight people buy at the same time, each in their own browser.
  const results = await Promise.all(buyers.map((b) => buy(browser, b)));
  for (const [i, r] of results.entries()) expect(r.number, `${buyers[i]!.name}: ${r.problem}`).toBeTruthy();

  // 3. Two race for the last camp place: exactly one gets it ---------------------------------------
  let go!: () => void;
  const gun = new Promise<void>((resolve) => (go = resolve));
  const racers: Buyer[] = [
    { ...m5!, lines: [{ product: CAMP, qty: 1, children: [['Racer Five', 'U12']] }] },
    { ...guest(5), lines: [{ product: CAMP, qty: 1, children: [['Racer Six', 'U12']] }] },
  ];
  const race = racers.map((b) => buy(browser, b, gun));
  setTimeout(() => go(), 8_000); // both baskets are ready by then
  const [r1, r2] = await Promise.all(race);
  const winners = [r1!, r2!].filter((r) => r.number);
  const losers = [r1!, r2!].filter((r) => r.problem);
  expect(winners).toHaveLength(1);
  expect(losers).toHaveLength(1);
  expect(losers[0]!.problem).toMatch(/Sold out: Flow Camp .* \(Camp place\)|Only 0 left/);

  // 4. Stock went down by exactly what was sold ------------------------------------------------------
  const left = await db.stockByProductName([JERSEY, GALA, CAMP]);
  expect(left).toEqual({
    [`${JERSEY} / Small`]: 2, // 5 − 1 − 2
    [`${JERSEY} / Medium`]: 3, // 5 − 2
    [`${GALA} / Adult`]: 14, // 20 − 2 − 1 − 3
    [`${GALA} / Under 18`]: 9, // 10 − 1
    [`${CAMP} / Camp place`]: 0, // 3 − 3
  });

  // 5. Orders and money add up -------------------------------------------------------------------------
  const orders = await db.ordersByEmailTag(T);
  expect(orders.count).toBe(9);
  // 120 + 63.50 + 20 + 25 + 45 + 60 + 25 + 135 + 25
  expect(orders.totalPence).toBe(51_850);

  // 6. The admin's reports agree -----------------------------------------------------------------------
  await admin.open();
  await admin.tab('Reports');
  const tiles = admin.app.locator('.sa-tiles');
  const who = admin.app.locator('.sa-who');
  await admin.app.getByLabel('Product or event').selectOption({ label: GALA });
  await expect(tiles).toContainText('£290.00'); // 6 × 45 + 20
  await expect(who.locator('tbody tr')).toHaveCount(7); // one line per ticket
  for (const n of ['Ann One', 'Bob One', 'Young Two', 'Guest Three', 'Cat Four', 'Dan Four', 'Eve Four']) await expect(who).toContainText(n);
  await expect(who).toContainText('Vegetarian');
  await expect(who).toContainText('Gluten free');
  await admin.app.getByLabel('Product or event').selectOption({ label: JERSEY });
  await expect(tiles).toContainText('£150.00'); // 5 jerseys × 30 (postage isn't the jersey's)
  await admin.app.getByLabel('Product or event').selectOption({ label: CAMP });
  await expect(tiles).toContainText('£75.00');
  for (const c of ['Child Three', 'Child Four']) await expect(who).toContainText(c);
  await expect(who).toContainText(r1!.number ? 'Racer Five' : 'Racer Six');

  // 6b. The spreadsheet for the whole shop (every order in the local database, not just this test's)
  // adds up to the Sales and Orders tiles: line amounts plus postage, and the order totals.
  await admin.app.getByLabel('Product or event').selectOption({ label: 'All products' });
  await admin.app.getByLabel('Include refunds in the list').uncheck();
  const sales = pence((await tiles.locator('.sa-tile', { hasText: 'Sales' }).locator('dd').textContent())!);
  const orderCount = Number(await tiles.locator('.sa-tile', { hasText: 'Orders' }).locator('dd').textContent());
  const download = page.waitForEvent('download');
  await admin.app.getByRole('button', { name: 'Download CSV' }).click();
  const [head, ...lines] = parseCsv(readFileSync((await (await download).path())!, 'utf8'));
  const col = (name: string) => head!.indexOf(name);
  const sum = (name: string) => lines.reduce((n, l) => n + pence(l[col(name)] ?? ''), 0);
  expect(lines.length).toBeGreaterThan(9);
  expect(new Set(lines.map((l) => l[col('Order')])).size).toBe(orderCount);
  expect(sum('Amount') + sum('Postage')).toBe(sales);
  expect(sum('Order total') - sum('Refunded')).toBe(sales); // part refunds: paid less refunded
  expect(lines.filter((l) => l[col('Status')] === 'refunded')).toHaveLength(0);
  const ours = lines.filter((l) => l[col('Email')]!.includes(T.toLowerCase()));
  expect(ours.reduce((n, l) => n + pence(l[col('Order total')] ?? ''), 0)).toBe(51_850);

  // 7. Everyone got a receipt; members see their order in My account ----------------------------------
  for (const b of [...buyers, ...racers].filter((_, i) => i < 8 || [r1, r2][i - 8]!.number)) {
    expect((await mailbox.latestTo(b.email)).subject).toMatch(/^Your St Pats order SP-\d+$/);
  }
  const m4Page = await browser.newPage();
  const m4Account = new AccountPage(m4Page);
  await m4Account.open();
  await m4Account.signInWithPassword(m4!.email, 'Member2027');
  await expect(m4Account.app.locator('.account-orders')).toContainText(GALA);
  await expect(m4Account.app.locator('.account-orders')).toContainText('Eve Four');
  await m4Page.close();
});
