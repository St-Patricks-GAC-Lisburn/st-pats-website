import { execSync } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, test as base, type APIRequestContext } from '@playwright/test';
import { LocalSupabase } from '../../api/LocalSupabase';
import { Mailbox } from '../../api/Mailbox';
import { AccountPage } from '../../pages/AccountPage';
import { ClubShopPage, ShopAdminPage } from '../../pages/ClubShopPage';

/**
 * AUDIT (emails and account linking): receipts, resend, refunds, sign-in emails, guest orders
 * joining accounts. Bugs it found are fixed; their tests ("fixed:", "Was a bug") now guard them.
 */
const env = Object.fromEntries(
  [...execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).matchAll(/^([A-Z_]+)="?([^"\r\n]*)"?$/gm)].map((m) => [m[1]!, m[2]!]),
);
const URL = process.env.LOCAL_SUPABASE_URL!;
const ANON = env.ANON_KEY!;
const MAILPIT = process.env.MAILPIT_URL!;
const service = () => createClient(URL, process.env.LOCAL_SUPABASE_SERVICE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
async function signedIn(email: string, password: string): Promise<SupabaseClient> {
  const c = anon();
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Mail = { id: string; subject: string; to: string[]; html: string; text: string };
/** Every email to an address (newest first), with its full content. */
async function allTo(request: APIRequestContext, to: string): Promise<Mail[]> {
  const res = await request.get(`${MAILPIT}/api/v1/search`, { params: { query: `to:"${to}"`, limit: '50' } });
  const { messages } = (await res.json()) as { messages: { ID: string }[] };
  const out: Mail[] = [];
  for (const m of messages ?? []) {
    const msg = await (await request.get(`${MAILPIT}/api/v1/message/${m.ID}`)).json();
    out.push({ id: m.ID, subject: msg.Subject, to: (msg.To as { Address: string }[]).map((t) => t.Address), html: msg.HTML ?? '', text: msg.Text ?? '' });
  }
  return out;
}
async function waitForCount(request: APIRequestContext, to: string, n: number, settleMs = 2500): Promise<Mail[]> {
  const until = Date.now() + 15_000;
  let mails: Mail[] = [];
  while (Date.now() < until) {
    mails = await allTo(request, to);
    if (mails.length >= n) break;
    await pause(300);
  }
  await pause(settleMs); // anything extra (a duplicate) has time to arrive
  return allTo(request, to);
}
const gbp = (p: number) => `£${(p / 100).toFixed(2)}`;

const test = base.extend<{ db: LocalSupabase; mailbox: Mailbox; tag: string }>({
  tag: async ({}, use, info) => use(`aude-${info.project.name}-${Date.now()}-${info.workerIndex}-${info.repeatEachIndex}-${info.retry}`),
  db: async ({ tag }, use) => {
    const db = new LocalSupabase();
    await use(db);
    await db.cleanup(tag);
  },
  mailbox: async ({ request }, use) => use(new Mailbox(request)),
});

async function products(db: LocalSupabase, tag: string) {
  const jersey = await db.product({ slug: `jersey-${tag}`, name: `Audit Jersey ${tag}`, category: 'kit', pricePence: 3420, options: [{ label: 'Medium', stock: 50 }] });
  const gala = await db.product({ slug: `gala-${tag}`, name: `Audit Gala ${tag}`, category: 'events', pricePence: 4500, asksAttendeeName: true, asksDietary: true, options: [{ label: 'Adult ticket', stock: 50 }] });
  const camp = await db.product({ slug: `camp-${tag}`, name: `Audit Camp ${tag}`, category: 'camps', pricePence: 2500, asksChild: true, options: [{ label: 'Camp place', stock: 50 }] });
  return { jersey, gala, camp };
}
async function order(c: SupabaseClient, items: unknown[], buyer: { full_name: string; email: string; phone?: string }, delivery: 'post' | 'collect' = 'collect') {
  const { data, error } = await c.rpc('place_order', { items, buyer, delivery, card: '4242 4242 4242 4242' });
  if (error) throw error;
  return data as { id: string; number: number; total_pence: number };
}
async function postage(): Promise<number> {
  const { data } = await service().from('shop_settings').select('postage_pence').single<{ postage_pence: number }>();
  return data!.postage_pence;
}

test.describe('audit: receipts', () => {
  test('a mixed order: one receipt, to the buyer only, every line, postage and the right total', async ({ db, request, tag }) => {
    const p = await products(db, tag);
    const email = `mixed.${tag}@example.com`;
    const o = await order(
      anon(),
      [
        { variant_id: p.jersey.variants.Medium, quantity: 2 },
        { variant_id: p.gala.variants['Adult ticket'], quantity: 2, tickets: [{ attendee_name: 'Ann Audit', dietary: 'Vegetarian' }, { attendee_name: 'Bob Audit' }] },
        { variant_id: p.camp.variants['Camp place'], quantity: 1, tickets: [{ child_name: 'Óisín Audit', child_age_group: 'U10' }] },
      ],
      { full_name: 'Mixed Buyer', email, phone: '07700 900111' },
      'post',
    );
    const post = await postage();
    const expected = 2 * 3420 + 2 * 4500 + 2500 + post;
    expect(o.total_pence).toBe(expected);
    const { data: items } = await service().from('shop_order_items').select('unit_pence, quantity').eq('order_id', o.id);
    expect((items as { unit_pence: number; quantity: number }[]).reduce((n, i) => n + i.unit_pence * i.quantity, 0) + post).toBe(expected);

    const mails = await waitForCount(request, email, 1);
    expect(mails, 'exactly one receipt').toHaveLength(1);
    const m = mails[0]!;
    expect(m.to).toEqual([email]);
    expect(m.subject).toBe(`Your St Pats order SP-${o.number}`);
    expect(m.html).toContain(`SP-${o.number}`);
    expect(m.html).toContain('Thank you, Mixed Buyer');
    expect(m.html).toContain(`Audit Jersey ${tag} (Medium)`);
    expect(m.html).toContain(gbp(2 * 3420));
    expect(m.html).toContain(`Audit Gala ${tag} (Adult ticket) – Ann Audit`);
    expect(m.html).toContain(`Audit Gala ${tag} (Adult ticket) – Bob Audit`);
    expect(m.html).toContain(`Audit Camp ${tag} (Camp place) – Óisín Audit, U10`);
    expect(m.html).toContain(`Postage</td><td style="text-align:right">${gbp(post)}`);
    expect(m.html).toContain(`<strong>${gbp(expected)}</strong>`);
    expect(m.html).toContain('Card ending 4242');
    expect(m.html).toContain("We'll post your kit to you.");
    // Line amounts in the email add up to the total.
    const amounts = [...m.html.matchAll(/<td style="text-align:right">£([\d.]+)<\/td>/g)].map((x) => Math.round(Number(x[1]) * 100));
    expect(amounts.reduce((a, b) => a + b, 0)).toBe(expected);
    // No other address got it.
    expect((await allTo(request, `mixed.${tag}`)).every((x) => x.to.length === 1)).toBe(true);
  });

  test('collect, kit only: collect wording, no postage line', async ({ db, request, tag }) => {
    const p = await products(db, tag);
    const email = `collect.${tag}@example.com`;
    const o = await order(anon(), [{ variant_id: p.jersey.variants.Medium, quantity: 1 }], { full_name: 'Collect Buyer', email }, 'collect');
    expect(o.total_pence).toBe(3420);
    const [m] = await waitForCount(request, email, 1);
    expect(m!.html).toContain('Collect your kit at the club');
    expect(m!.html).not.toContain('Postage');
  });

  test('tickets only, asked for post: no postage charged, door wording', async ({ db, request, tag }) => {
    const p = await products(db, tag);
    const email = `tix.${tag}@example.com`;
    const o = await order(anon(), [{ variant_id: p.camp.variants['Camp place'], quantity: 1, tickets: [{ child_name: 'C', child_age_group: 'U8' }] }], { full_name: 'Tix Buyer', email }, 'post');
    expect(o.total_pence).toBe(2500);
    const [m] = await waitForCount(request, email, 1);
    expect(m!.html).toContain('this email is your ticket');
    expect(m!.html).not.toContain('Postage');
  });

  test('fixed: dietary needs are in the receipt', async ({ db, request, tag }) => {
    // Was a bug (fixed in 20261212120000_shop_receipt_fixes.sql): place_order builds receipt rows from attendee and child only; dietary is stored but never
    // shown in the email (supabase/migrations/20261212090000_club_shop.sql, the v_rows format in place_order).
    const p = await products(db, tag);
    const email = `diet.${tag}@example.com`;
    await order(anon(), [{ variant_id: p.gala.variants['Adult ticket'], quantity: 1, tickets: [{ attendee_name: 'Diet Audit', dietary: 'Coeliac' }] }], { full_name: 'Diet Buyer', email });
    const [m] = await waitForCount(request, email, 1, 0);
    expect(m!.html).toContain('Coeliac');
  });

  test('fixed: kit and tickets together: the receipt mentions the tickets too', async ({ db, request, tag }) => {
    // Was a bug (wording) (fixed in 20261212120000_shop_receipt_fixes.sql): with kit in the order the closing line only talks about the kit, so a buyer of
    // gala tickets plus a jersey isn't told the email is their ticket (same file, the final case expression).
    const p = await products(db, tag);
    const email = `both.${tag}@example.com`;
    await order(anon(), [{ variant_id: p.jersey.variants.Medium, quantity: 1 }, { variant_id: p.gala.variants['Adult ticket'], quantity: 1, tickets: [{ attendee_name: 'Both Audit' }] }], { full_name: 'Both Buyer', email }, 'collect');
    const [m] = await waitForCount(request, email, 1, 0);
    expect(m!.html).toContain('this email is your ticket');
  });

  test('fixed: buyer-typed text is HTML-escaped in the receipt', async ({ db, request, tag }) => {
    // Was a bug (security) (fixed in 20261212120000_shop_receipt_fixes.sql): names, ticket names and children are put into the email HTML as typed (format('%s'))
    // with no escaping, so anyone can inject links, images or markup into an email sent from the club.
    const p = await products(db, tag);
    const email = `esc.${tag}@example.com`;
    await order(
      anon(),
      [{ variant_id: p.gala.variants['Adult ticket'], quantity: 1, tickets: [{ attendee_name: '<a href="https://evil.example">Click</a>' }] }],
      { full_name: '<b>Bold</b> "Q" & \'A\'', email },
    );
    const [m] = await waitForCount(request, email, 1, 0);
    expect(m!.html).not.toContain('<b>Bold</b>');
    expect(m!.html).not.toContain('href="https://evil.example"');
    expect(m!.html).toContain('&lt;b&gt;Bold&lt;/b&gt;');
  });

  test('fadas, apostrophes and emoji come through intact', async ({ db, request, tag }) => {
    const p = await products(db, tag);
    const email = `utf.${tag}@example.com`;
    await order(anon(), [{ variant_id: p.camp.variants['Camp place'], quantity: 1, tickets: [{ child_name: "Seán Ó'Néill 🏐", child_age_group: 'U12' }] }], { full_name: 'Áine Ní Bhriain', email });
    const [m] = await waitForCount(request, email, 1, 0);
    expect(m!.html).toContain('Thank you, Áine Ní Bhriain');
    expect(m!.html).toContain('Seán Ó&#39;Néill 🏐, U12') // the apostrophe is HTML-escaped, which mail apps show as ';
    expect(m!.subject).toMatch(/^Your St Pats order SP-\d+$/);
  });

  test('the receipt has a plain-text part (spam filters and screen readers)', async ({ db, request, tag }) => {
    // Mailpit derives a text part from HTML-only emails, so this checks it's readable, not that one was sent.
    const p = await products(db, tag);
    const email = `text.${tag}@example.com`;
    const o = await order(anon(), [{ variant_id: p.jersey.variants.Medium, quantity: 1 }], { full_name: 'Text Buyer', email });
    const [m] = await waitForCount(request, email, 1, 0);
    expect(m!.text).toContain(`SP-${o.number}`);
    expect(m!.text).toContain('£34.20');
  });

  test('fixed: the receipt gives a way to contact the club (email or link)', async ({ db, request, tag }) => {
    // Was a bug (content) (fixed in 20261212120000_shop_receipt_fixes.sql): "Reply to this email or contact the club" but no address, phone or link is given, and
    // the live sender defaults to shop@example.invalid (shop_settings.receipt_from_email), so replies bounce.
    const p = await products(db, tag);
    const email = `contact.${tag}@example.com`;
    await order(anon(), [{ variant_id: p.jersey.variants.Medium, quantity: 1 }], { full_name: 'Contact Buyer', email });
    const [m] = await waitForCount(request, email, 1, 0);
    expect(m!.html).toMatch(/mailto:|https:\/\/stpatsgac\.com/);
  });

  test('a failed payment sends no receipt', async ({ db, request, tag }) => {
    const p = await products(db, tag);
    const email = `declined.${tag}@example.com`;
    const { error } = await anon().rpc('place_order', { items: [{ variant_id: p.jersey.variants.Medium, quantity: 1 }], buyer: { full_name: 'D', email }, delivery: 'collect', card: '4000 0000 0000 0002' });
    expect(error?.message).toBe('Your card was declined.');
    await pause(2500);
    expect(await allTo(request, email)).toHaveLength(0);
  });

  test('the shop through the browser sends one receipt per order (no double send)', async ({ page, db, request, tag }) => {
    await products(db, tag);
    const shop = new ClubShopPage(page);
    const email = `ui.${tag}@example.com`;
    await shop.open();
    await shop.openProduct(`Audit Gala ${tag}`);
    await shop.add(null, 1);
    await shop.openBasket();
    await shop.fillNth('Name on ticket', 0, 'Ui Audit');
    await shop.checkout({ name: 'Ui Buyer', email });
    const number = (await shop.app.getByRole('heading', { name: /Thank you: order SP-\d+/ }).textContent())!.match(/SP-\d+/)![0];
    const mails = await waitForCount(request, email, 1);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.subject).toBe(`Your St Pats order ${number}`);
  });
});

test.describe('audit: resend and refund', () => {
  test('resend: same email again, newest time recorded; members and guests cannot resend', async ({ db, request, tag }) => {
    const p = await products(db, tag);
    await db.account(`admin.${tag}@example.com`, 'Admin2027', 'Audit Admin', true);
    await db.account(`member.${tag}@example.com`, 'Member2027', 'Audit Member');
    const email = `resend.${tag}@example.com`;
    const o = await order(anon(), [{ variant_id: p.gala.variants['Adult ticket'], quantity: 1, tickets: [{ attendee_name: 'Re Send' }] }], { full_name: 'Resend Buyer', email });
    const [first] = await waitForCount(request, email, 1, 0);

    const member = await signedIn(`member.${tag}@example.com`, 'Member2027');
    const m = await member.rpc('admin_resend_receipt', { order_id: o.id });
    expect(m.error?.message).toContain('Only club admins');
    const a = await anon().rpc('admin_resend_receipt', { order_id: o.id });
    expect(a.error).toBeTruthy();
    // A member can't read the receipts table either.
    expect((await member.from('shop_receipts').select('id').eq('order_id', o.id)).data ?? []).toHaveLength(0);

    await pause(1100);
    const admin = await signedIn(`admin.${tag}@example.com`, 'Admin2027');
    expect((await admin.rpc('admin_resend_receipt', { order_id: o.id })).error).toBeNull();
    const mails = await waitForCount(request, email, 2);
    expect(mails).toHaveLength(2);
    expect(mails[0]!.subject).toBe(first!.subject);
    expect(mails[0]!.html).toBe(first!.html);
    const { data: receipts } = await admin.from('shop_receipts').select('created_at').eq('order_id', o.id).order('created_at');
    expect(receipts).toHaveLength(2);
    expect(new Date(receipts![1]!.created_at).getTime()).toBeGreaterThan(new Date(receipts![0]!.created_at).getTime());
    // Unknown order: a clear message.
    const none = await admin.rpc('admin_resend_receipt', { order_id: '00000000-0000-0000-0000-000000000000' });
    expect(none.error?.message).toBe('No email to resend for that order.');
  });

  test('resend after a refund is refused (it would say "Total paid")', async ({ db, request, tag }) => {
    const p = await products(db, tag);
    await db.account(`radmin.${tag}@example.com`, 'Admin2027', 'Refund Admin', true);
    const email = `refund.${tag}@example.com`;
    const o = await order(anon(), [{ variant_id: p.camp.variants['Camp place'], quantity: 1, tickets: [{ child_name: 'R', child_age_group: 'U8' }] }], { full_name: 'Refund Buyer', email });
    await waitForCount(request, email, 1, 0);
    const admin = await signedIn(`radmin.${tag}@example.com`, 'Admin2027');
    expect((await admin.rpc('admin_refund_order', { order_id: o.id })).error).toBeNull();
    // A refund now emails the buyer (Johny, 11 Dec 2026): the receipt and then the refund email.
    const afterRefund = await waitForCount(request, email, 2, 1000);
    expect(afterRefund.map((m) => m.subject)).toEqual([`Refund for your St Pats order SP-${o.number}`, `Your St Pats order SP-${o.number}`]);
    expect(afterRefund[0]!.html).toContain('£25.00');
    // Was a finding (fixed): the RPC allowed it and sent "Total paid"; now it's refused, as on the admin screen.
    expect((await admin.rpc('admin_resend_receipt', { order_id: o.id })).error?.message).toBe('That order was refunded, so there is no receipt to resend.');
    expect(await waitForCount(request, email, 2, 2000)).toHaveLength(2);
  });

  test('admin Orders shows "Email sent" and Resend updates the list', async ({ page, db, mailbox, tag }) => {
    const p = await products(db, tag);
    await db.account(`uiadmin.${tag}@example.com`, 'Admin2027', 'Ui Admin', true);
    const email = `uiresend.${tag}@example.com`;
    const o = await order(anon(), [{ variant_id: p.jersey.variants.Medium, quantity: 1 }], { full_name: 'Ui Resend', email });
    await mailbox.latestTo(email);
    const account = new AccountPage(page);
    await account.open();
    await account.signInWithPassword(`uiadmin.${tag}@example.com`, 'Admin2027');
    await expect(account.app.getByRole('heading', { name: /^Hello/ })).toBeVisible();
    const admin = new ShopAdminPage(page);
    await admin.open();
    await admin.tab('Orders');
    const row = admin.orderRow(`SP-${o.number}`);
    await expect(row).toContainText('Email sent');
    await row.getByRole('button', { name: 'Resend email' }).click();
    await expect(admin.notice).toContainText(`Confirmation email sent again to ${email} for SP-${o.number}`);
    expect((await mailbox.latestTo(email)).subject).toBe(`Your St Pats order SP-${o.number}`);
  });
});

test.describe('audit: guest orders joining accounts', () => {
  test('a mixed-case email is stored lower-case, and the account sees the order', async ({ db, request, tag }) => {
    const p = await products(db, tag);
    const mixed = `Ann.${tag}@Example.COM`;
    const lower = mixed.toLowerCase();
    const o = await order(anon(), [{ variant_id: p.jersey.variants.Medium, quantity: 1 }], { full_name: 'Ann Mixed', email: `  ${mixed} ` });
    const { data } = await service().from('shop_orders').select('email').eq('id', o.id).single<{ email: string }>();
    expect(data!.email).toBe(lower);
    const [m] = await waitForCount(request, lower, 1, 0);
    expect(m!.to.map((x) => x.toLowerCase())).toEqual([lower]);

    await db.account(mixed, 'Member2027', 'Ann Mixed'); // signs up with the capitals
    const ann = await signedIn(lower, 'Member2027');
    const mine = await ann.from('shop_orders').select('id, shop_order_items(product_name)').eq('id', o.id);
    expect(mine.data).toHaveLength(1);
  });

  test('another member sees none of it; an unconfirmed sign-up cannot sign in to see it', async ({ db, tag }) => {
    const p = await products(db, tag);
    const victim = `victim.${tag}@example.com`;
    const o = await order(anon(), [{ variant_id: p.gala.variants['Adult ticket'], quantity: 1, tickets: [{ attendee_name: 'Vic Tim', dietary: 'Nuts' }] }], { full_name: 'Vic Tim', email: victim, phone: '07700 900222' });

    await db.account(`other.${tag}@example.com`, 'Other2027', 'Other Member');
    const other = await signedIn(`other.${tag}@example.com`, 'Other2027');
    expect((await other.from('shop_orders').select('id').eq('id', o.id)).data).toHaveLength(0);
    expect((await other.from('shop_order_items').select('id').eq('order_id', o.id)).data).toHaveLength(0);
    expect((await other.from('shop_orders').select('id').eq('email', victim)).data).toHaveLength(0);
    // Guests (anon) see nothing either.
    expect((await anon().from('shop_orders').select('id').eq('id', o.id)).data ?? []).toHaveLength(0);

    // Someone signing up with the victim's email but never confirming can't sign in at all.
    const sign = await anon().auth.signUp({ email: victim, password: 'Squat2027x' });
    expect(sign.error).toBeNull();
    const login = await anon().auth.signInWithPassword({ email: victim, password: 'Squat2027x' });
    expect(login.error?.message).toMatch(/confirm/i);
  });

  test('a guest order shows in My account after signing in with the email link', async ({ page, db, mailbox, tag }) => {
    const p = await products(db, tag);
    const email = `later.${tag}@example.com`;
    const o = await order(anon(), [{ variant_id: p.camp.variants['Camp place'], quantity: 1, tickets: [{ child_name: 'Later Child', child_age_group: 'U10' }] }], { full_name: 'Later Parent', email: email.toUpperCase() });
    await mailbox.latestTo(email);
    const account = new AccountPage(page);
    await account.open();
    await account.requestLinkAndWait(email.toUpperCase());
    await page.goto(await mailbox.signInLink(email));
    await account.giveDetails('Later Parent');
    const orders = account.app.locator('.account-orders');
    await expect(orders).toContainText(`SP-${o.number}`);
    await expect(orders).toContainText('Later Child');
  });
});

test.describe('audit: account emails', () => {
  test('sign-in email: St Pats wording, a working link and a 6-digit code', async ({ request, mailbox, tag }) => {
    const email = `signin.${tag}@example.com`;
    const c = anon();
    expect((await c.auth.signInWithOtp({ email, options: { emailRedirectTo: 'http://localhost:4400/account/' } })).error).toBeNull();
    const mail = await mailbox.latestTo(email);
    expect(mail.subject).toBe('Your St Pats sign-in link and code');
    expect(mail.html).toContain('Sign in to St Pats Lisburn GAC');
    expect(mail.html).toContain("St Patrick's GAC Lisburn (Naomh Pádraig)");
    const link = mailbox.linkIn(mail);
    expect(decodeURIComponent(link)).toContain('redirect_to=http://localhost:4400/account/');
    const code = mailbox.codeIn(mail);
    const v = await c.auth.verifyOtp({ email, token: code, type: 'email' });
    expect(v.error).toBeNull();
    expect(v.data.user?.email).toBe(email);
    // The code works once.
    expect((await anon().auth.verifyOtp({ email, token: code, type: 'email' })).error).toBeTruthy();
    void request;
  });

  test('password changed: a St Pats notice to the account email', async ({ db, mailbox, tag }) => {
    const email = `pw.${tag}@example.com`;
    await db.account(email, 'First2027', 'Pw Member');
    const c = await signedIn(email, 'First2027');
    expect((await c.auth.updateUser({ password: 'Second2027' })).error).toBeNull();
    const mail = await mailbox.latestTo(email);
    expect(mail.subject).toBe('Your St Pats password was changed');
    expect(mail.html).toContain(email);
    await signedIn(email, 'Second2027');
  });
});
