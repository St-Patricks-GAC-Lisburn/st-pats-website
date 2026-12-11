# Plan: the club's own shop

Status: **working locally with pretend payments** (branch `club-shop`, from `member-login`, 11 December 2026). Next: Stripe test mode, then live email (Resend). Not on the live site. Replaces the GoDaddy shop only if the committee agrees (see ROADMAP, "Shop decision").

## Why

One shop on the club's own site for kit, **event tickets** (gala dinners, club camps, Last Man Standing entries) and fundraisers, with reports the club controls: who bought what, their name, email and phone, by product and event, and a CSV for the treasurer.

## Decisions (Johny, 11 December 2026)

- **Anyone can buy**, signed in or not (guest checkout).
- **Email is required** on every order (for the receipt); **mobile is optional**.
- **Receipts by email** for every order.
- **Guest orders join an account later:** when someone signs up or signs in with the same email, their earlier orders show in My account. Safe because signing in proves the email (link, code, or a password set after one).
- **Payments:** pretend payments (Stripe's published test card numbers) while building; Stripe test mode next, using the club's Stripe test keys (added to `.env.local` by the club, never in chat); live Stripe last.
- **Admins** (Johny): accounts made admins can add and edit products (name, description, price, sizes or ticket types, **a picture**) and run reports, through admin screens only admins see, like GoDaddy or Shopify. Admins make other existing accounts admins by email; the last admin can't be removed.
- **From the GoDaddy shop** (Johny): categories named by admins, a product in several; pages of 10, 20, 50 or 100 in admin lists; tickets confirmed by email (with resend), refunds cancel the entry. No SKU for now.
- **Ticket details:** a name for each ticket; dietary needs (gala dinners); child's name and age group (camps). No medical details on the website.

## What people can do

- **Shop** (`/shop/` when switched on; `/club-shop/` while building): categories Kit, Events, Camps, Fundraisers. Product page: price, sizes or ticket types, places left, "Sold out", "Sales closed".
- **Basket and checkout:** name, email (required), mobile (optional); per ticket the details above; collect at the club or post (kit only); pay; receipt on screen and by email.
- **My account → My orders and tickets:** every order with that email, guest or signed in.
- **Club admins** (`/club-shop/admin/`): products and events (add, edit, price, stock or places, sales close, hide); orders (to pack, packed, collected or posted, refund with stock back); **reports**: filter by product, event or date; who bought what with name, email, phone, ticket names, dietary needs, child details; totals by month, product and event; CSV.

## How it works

| Part | Choice |
| --- | --- |
| Data | Supabase (the same project as member login): `shop_products`, `shop_variants` (sizes or ticket types, each with stock or places), `shop_orders`, `shop_order_items` (with ticket details) |
| Prices and stock | Worked out **in the database** (`place_order`): the browser sends only what's in the basket; the database checks the product is on sale, sales haven't closed, places or stock are left, and works out the total. Nobody can change a price from the browser. Stock goes down in the same step, so two people can't buy the last place. |
| Pictures | Supabase Storage bucket `shop-images`: public to view, only admins upload (JPEG, PNG or WebP, up to 5 MB) |
| Who sees what | Everyone: products on sale. A member: orders with their user id **or** their signed-in email. Admins (`club_admins`): everything. Enforced by row-level security. |
| Payment | Building: Stripe test card numbers checked in `place_order`. Stripe step: a Netlify Function creates the Stripe payment and the order is only marked paid when Stripe confirms it (webhook). |
| Receipts | Sent from the database when an order is paid (pg_net): locally to the local mail viewer, live through Resend from a club address. |
| Website | Static Astro pages; browser code talks to Supabase with the public key, as member login does. Built only when `PUBLIC_SUPABASE_URL` is set. |

## Testing (test first)

| Level | What |
| --- | --- |
| Database (pgTAP) | Products visible only when on sale; only admins change products; `place_order`: prices from the database, stock and places, sold out, sales closed, ticket details required, guest and member orders, a receipt queued; members see their own orders (by id or email), not others'; admins see all; refunds put stock back |
| Unit | Basket, checkout checks (email required, mobile optional, ticket details), reports and CSV, with a fake data provider |
| Browser | Guest buys kit and a gala ticket, gets the receipt email; signs up later and sees the orders; admin adds an event, sees who bought, filters, downloads CSV, refunds; sold out and sales closed; accessibility and phone width |

## Trying it locally

1. Docker running, `npx supabase start`, `npm run supabase:env`, `npm run dev`.
2. `npm run shop:demo` fills the local shop: 8 example products with pictures, 24 example member accounts (password `Demo2027`), an admin `shop.admin@example.com` (password `ShopAdmin2027`), and 90 orders over four months with a few refunds. All made up; `@example.com` addresses are never delivered.
3. Shop: http://localhost:4322/club-shop/ · Admin: http://localhost:4322/club-shop/admin/ (or the header menu → Shop admin) · Receipts: the local mail viewer, http://127.0.0.1:56424. Pay with `4242 4242 4242 4242` (declined: `4000 0000 0000 0002`).

## Steps

1. Database: tests, then the migration (tables, rules, `place_order`, admin actions, receipts).
2. Code: domain, Supabase and fake providers, services (basket, checkout, reports). Unit tests first.
3. Pages: shop, product, basket and checkout, receipt; My orders and tickets; admin (products, orders, reports). Browser tests first.
4. Stripe test mode (needs the club's test keys).
5. Docs, then a walkthrough with Johny.
