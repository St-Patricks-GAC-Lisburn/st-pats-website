// LOCAL ONLY: fills the local club shop with example products (with pictures), accounts and
// orders, so the shop, My account and the admin reports can be tried with realistic numbers.
// Refuses to run against anything but the local Supabase. Run: npm run shop:demo
// Every name, email and order here is made up (@example.com addresses, never delivered).
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const status = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const env = Object.fromEntries([...status.matchAll(/^([A-Z_]+)="?([^"\r\n]*)"?$/gm)].map((m) => [m[1], m[2]]));
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(env.API_URL)) throw new Error('Local Supabase only.');
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(env.API_URL, env.SERVICE_ROLE_KEY, opts);

// Repeatable "random" numbers.
let seed = 2027;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = (xs) => xs[Math.floor(rand() * xs.length)];
const check = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

// 1. Products with pictures --------------------------------------------------------------------
async function upload(path) {
  const name = `demo/${path.split('/').pop()}`;
  const type = path.endsWith('.png') ? 'image/png' : path.endsWith('.jpg') ? 'image/jpeg' : 'image/webp';
  await service.storage.from('shop-images').upload(name, readFileSync(path), { contentType: type, upsert: true });
  return service.storage.from('shop-images').getPublicUrl(name).data.publicUrl;
}

const days = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
const catalogue = [
  { slug: 'demo-club-jersey', name: 'Club Jersey', category: 'kit', price: 3420, img: 'public/images/club-jersey.jpg', desc: 'Blue and sky club jersey with the crest.', options: [['Age 7-8', 15], ['Age 9-10', 20], ['Age 11-12', 20], ['Small', 25], ['Medium', 30], ['Large', 25], ['XL', 3]] },
  { slug: 'demo-training-half-zip', name: 'Training Half-Zip', category: 'kit', price: 3000, img: 'public/images/crest-275.png', desc: 'Navy half-zip training top.', options: [['Age 9-10', 10], ['Small', 12], ['Medium', 15], ['Large', 0]] },
  { slug: 'demo-club-socks', name: 'Club Socks', category: 'kit', price: 800, img: 'public/images/crest-144.png', desc: 'Sky blue match socks.', options: [['Junior', 60], ['Adult', 60]] },
  { slug: 'demo-gala-dinner', name: 'Gala Dinner 2027', category: 'events', price: 4500, img: 'public/images/ground/ground-evening-960.webp', desc: 'Three-course dinner, music and the club awards.', starts: days(60), venue: 'Example Hotel, Lisburn', closes: days(50), asksAttendeeName: true, asksDietary: true, options: [['Adult', 150, null], ['Under 18', 30, 2000]] },
  { slug: 'demo-easter-camp', name: 'Easter Camp 2027', category: 'camps', price: 2500, img: 'public/images/ground/ground-pitch-960.webp', desc: 'Three mornings of Gaelic football for ages 6 to 12.', starts: days(110), venue: 'Kirkwoods Road', closes: days(105), asksChild: true, options: [['Camp place', 60]] },
  { slug: 'demo-summer-camp', name: 'Summer Camp 2027', category: 'camps', price: 4000, img: 'public/images/ground/ground-hills-960.webp', desc: 'A week of football, games and skills in July.', starts: days(200), venue: 'Kirkwoods Road', closes: days(190), asksChild: true, options: [['Camp place', 80], ['Sibling place', 40, 3500]] },
  { slug: 'demo-last-man-standing', name: 'Last Man Standing', category: 'fundraisers', price: 1000, img: 'public/images/ground/ground-goals-960.webp', desc: 'Premier League Last Man Standing. One entry per ticket.', closes: days(20), asksAttendeeName: true, options: [['Entry', null]] },
  { slug: 'demo-golf-day', name: 'Golf Day', category: 'events', price: 6000, img: 'public/images/ground/ground-goals-960.webp', desc: 'Four-ball team entry, with food after.', starts: days(140), venue: 'Example Golf Club', closes: days(130), asksAttendeeName: true, options: [['Team of four', 25]] },
];

const productIds = {};
for (const p of catalogue) {
  const image = await upload(p.img);
  const row = {
    slug: p.slug, name: p.name, kind: p.category === 'kit' ? 'item' : 'ticket', price_pence: p.price,
    description: p.desc, image_url: image, event_starts_at: p.starts ?? null, venue: p.venue ?? null, sales_close_at: p.closes ?? null,
    asks_attendee_name: !!p.asksAttendeeName, asks_dietary: !!p.asksDietary, asks_child: !!p.asksChild, active: true,
  };
  const saved = check(await service.from('shop_products').upsert(row, { onConflict: 'slug' }).select('id').single(), p.name);
  productIds[p.slug] = saved.id;
  const cats = [p.category, ...(p.slug === 'demo-last-man-standing' ? ['lms'] : [])];
  for (const slug of cats) {
    if (slug === 'lms') await service.from('shop_categories').upsert({ name: 'Last Man Standing', slug: 'lms', sort: 5 }, { onConflict: 'slug' });
    const cat = check(await service.from('shop_categories').select('id').eq('slug', slug).single(), slug);
    await service.from('shop_product_categories').upsert({ product_id: saved.id, category_id: cat.id });
  }
  const existing = check(await service.from('shop_variants').select('id,label').eq('product_id', saved.id), 'variants');
  if (!existing.length) {
    for (const [i, [label, stock, price]] of p.options.entries()) {
      check(await service.from('shop_variants').insert({ product_id: saved.id, label, stock, price_pence: price ?? null, sort: i }), label);
    }
  }
}
const products = check(await service.from('shop_products').select('*, shop_variants(*)').like('slug', 'demo-%'), 'products');
console.log(`Products: ${products.length} (with pictures)`);

// 2. Accounts ------------------------------------------------------------------------------------
const FIRST = ['Aoife', 'Brendan', 'Ciarán', 'Deirdre', 'Eoin', 'Fionnuala', 'Gearóid', 'Hannah', 'Íde', 'Jamie', 'Kevin', 'Laoise', 'Mark', 'Niamh', 'Oisín', 'Pádraig', 'Róisín', 'Seán', 'Tomás', 'Úna', 'Conor', 'Siobhán', 'Declan', 'Orla'];
const LAST = ['Kelly', 'Murphy', 'Doherty', 'Quinn', 'Fegan', 'Rooney', 'Toner', 'Breen', 'Clarke', 'Walsh', 'Lennon', 'Nugent', 'Savage', 'Pollock', 'McCann', 'Hughes'];
const CHILD = ['Ciara', 'Daithí', 'Éabha', 'Fionn', 'Gráinne', 'Liam', 'Méabh', 'Rían', 'Saoirse', 'Tadhg', 'Caoimhe', 'Odhrán'];
const AGE = ['U6', 'U8', 'U10', 'U12'];

async function ensureAccount(email, password, fullName, admin = false) {
  const list = check(await service.auth.admin.listUsers({ perPage: 1000 }), 'users');
  let user = list.users.find((u) => u.email === email);
  if (!user) user = check(await service.auth.admin.createUser({ email, password, email_confirm: true }), email).user;
  await service.from('profiles').update({ full_name: fullName, adult_confirmed_at: new Date().toISOString(), newsletter_opt_in: rand() < 0.6 }).eq('id', user.id);
  if (admin) await service.from('club_admins').upsert({ user_id: user.id });
  return user;
}

const PASSWORD = 'Demo2027';
await ensureAccount('shop.admin@example.com', 'ShopAdmin2027', 'Shop Admin', true);
const aoife = (await service.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === 'walkthrough.aoife@example.com');
if (aoife) await service.from('club_admins').upsert({ user_id: aoife.id });
const members = [];
for (let i = 0; i < 24; i++) {
  const name = `${FIRST[i]} ${LAST[i % LAST.length]}`;
  const email = `demo.${FIRST[i].normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase()}.${LAST[i % LAST.length].toLowerCase()}@example.com`;
  await ensureAccount(email, PASSWORD, name);
  members.push({ name, email });
}
console.log(`Accounts: ${members.length} members, plus shop.admin@example.com (admin)${aoife ? ' and walkthrough.aoife@example.com made an admin' : ''}`);

// 3. Orders ----------------------------------------------------------------------------------------
// Receipts off while filling (no flood of emails), back on afterwards.
const settings = check(await service.from('shop_settings').select('*').single(), 'settings');
await service.from('shop_settings').update({ receipt_provider: 'none' }).eq('id', true);

const ORDERS = 90;
const made = [];
for (let n = 0; n < ORDERS; n++) {
  const asMember = rand() < 0.6;
  const member = pick(members);
  const guest = { name: `${pick(FIRST)} ${pick(LAST)}`, email: `guest.demo${n}@example.com` };
  const buyer = asMember ? member : guest;
  const client = createClient(env.API_URL, env.ANON_KEY, opts);
  if (asMember) check(await client.auth.signInWithPassword({ email: member.email, password: PASSWORD }), 'sign in');

  const items = [];
  const lineCount = rand() < 0.7 ? 1 : 2;
  const chosen = new Set();
  for (let l = 0; l < lineCount; l++) {
    const p = pick(products);
    if (chosen.has(p.id)) continue;
    chosen.add(p.id);
    const v = pick(p.shop_variants.filter((x) => x.stock === null || x.stock > 3));
    if (!v) continue;
    const quantity = p.kind === 'ticket' ? (p.slug === 'demo-gala-dinner' ? pick([1, 2, 2, 4]) : pick([1, 1, 2])) : pick([1, 1, 1, 2]);
    const tickets = p.kind === 'ticket'
      ? Array.from({ length: quantity }, (_, t) => ({
          attendee_name: p.asks_attendee_name ? (t === 0 ? buyer.name : `${pick(FIRST)} ${pick(LAST)}`) : undefined,
          dietary: p.asks_dietary && rand() < 0.25 ? pick(['Vegetarian', 'Gluten free', 'No nuts', 'Vegan']) : undefined,
          child_name: p.asks_child ? `${pick(CHILD)} ${buyer.name.split(' ').pop()}` : undefined,
          child_age_group: p.asks_child ? pick(AGE) : undefined,
        }))
      : [];
    items.push({ variant_id: v.id, quantity, tickets });
  }
  if (!items.length) continue;
  const delivery = rand() < 0.3 ? 'post' : 'collect';
  const phone = rand() < 0.6 ? `07700 9${String(Math.floor(rand() * 100000)).padStart(5, '0')}` : '';
  const result = await client.rpc('place_order', { items, buyer: { full_name: buyer.name, email: buyer.email, phone }, delivery, card: '4242424242424242' });
  if (result.error) {
    console.log(`  skipped one order: ${result.error.message}`);
    continue;
  }
  made.push(result.data.id);
}

// Spread the orders over the last four months, and move older ones along.
const sorted = [];
for (const [i, id] of made.entries()) {
  const daysAgo = Math.floor(((made.length - i) / made.length) * 110 + rand() * 5);
  sorted.push({ id, daysAgo });
  const when = new Date(Date.now() - daysAgo * 86_400_000 - Math.floor(rand() * 36_000_000)).toISOString();
  const status = daysAgo > 14 ? 'fulfilled' : daysAgo > 5 ? pick(['packed', 'fulfilled']) : 'paid';
  await service.from('shop_orders').update({ created_at: when, status }).eq('id', id);
}
// A few refunds, through the admin action (stock and places go back).
const admin = createClient(env.API_URL, env.ANON_KEY, opts);
check(await admin.auth.signInWithPassword({ email: 'shop.admin@example.com', password: 'ShopAdmin2027' }), 'admin sign in');
for (const { id } of sorted.filter((_, i) => i % 17 === 5)) await admin.rpc('admin_refund_order', { order_id: id });
// And a few part refunds: the first unit of orders with more than one thing in them.
for (const { id } of sorted.filter((_, i) => i % 13 === 7)) {
  const items = check(await service.from('shop_order_items').select('id, quantity').eq('order_id', id).order('line_no'), 'items');
  if (items.reduce((n, i) => n + i.quantity, 0) > 1) await admin.rpc('admin_refund_items', { order_id: id, lines: [{ item_id: items[0].id, quantity: 1 }] });
}

await service.from('shop_settings').update({ receipt_provider: settings.receipt_provider }).eq('id', true);
const total = check(await service.from('shop_orders').select('total_pence,refunded_pence'), 'orders');
const sales = total.reduce((n, o) => n + o.total_pence - o.refunded_pence, 0);
console.log(`Orders: ${made.length} new (${total.length} in the shop), sales £${(sales / 100).toFixed(2)}`);
