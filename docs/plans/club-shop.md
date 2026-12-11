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
| Emails | Every email (receipt, refund) is sent with two copies: the formatted one (shown by mail apps) and a plain-text one (for watches, basic mail apps, people who turn formatting off; spam filters prefer both). The formatted copy is the main one. |

### Refunds (Johny, 11 December 2026)

- **Whole order or part.** An admin can refund the whole order, or, when more than one was bought, single tickets or entries, or some of a kit line (e.g. 1 of 2 jerseys).
- **Amounts are worked out in the database** (`admin_refund_items`, `admin_refund_order`): each refunded unit at the price paid. Postage is refunded only when nothing is left in the order (the last refund, or Refund whole order). Never more than was paid; a unit can't be refunded twice.
- **What changes:** stock and places go back (if the option still exists); a refunded ticket or entry is cancelled; when nothing is left the order is **Refunded**, otherwise it keeps its status and shows "part refunded £X". Every refund is recorded (`shop_refunds`: amount, what, who, when), ready for Stripe.
- **Email:** the buyer gets a refund email: what was refunded, the amount, the card it goes back to (5–10 working days), whether anything is still confirmed, and the club's address.
- **With Stripe (later):** the same button asks Stripe to refund that amount to the card; only when Stripe confirms is the refund recorded. Stripe keeps its fee on the original payment.
- **Reports:** Sales are what the club kept (paid less refunds); Refunded is money sent back (postage included when refunded). Who-bought rows show refunded units as their own "Refunded" rows, which "Include refunds" shows or hides. CSV: Amount and Postage per row, and on each order's first row Order total (paid) and Refunded, so Amount + Postage of kept rows = Order total − Refunded = Sales.
- **Resend:** allowed while anything is left (the receipt then shows what was refunded); refused once the whole order is refunded.
- **In the admin screen:** Orders → **Refund**. One thing bought: straight to "Yes, refund SP-… in full". More than one: tick tickets or entries, or choose how many of a kit line, see the amount, then **Refund selected** or **Refund whole order**, then "Yes, refund £…". Back, Cancel, Close and Escape change nothing. If another admin refunded it first, the pop-up says so and nothing is refunded twice.
- **Tests:** `supabase/tests/database/shop_refunds.test.sql` (53) and `shop_refunds_edges.test.sql` (30: request shapes, quantity bounds, several lines at once, the last unit with postage, posted orders, price changed after the sale, unlimited stock, HTML in names, database rules; main paths: who can refund, bad requests, one ticket, part of a kit line, the rest with postage, never twice, a deleted option, emails and their plain-text copies), `tests/unit/clubShop.test.ts` (refund amounts, status, reports and CSV with part refunds), `tests/e2e/auth/refunds.spec.ts` (the pop-up at phone and desktop size, emails with both copies, stock, reports, two admins at once, a stale screen, Resend, My account).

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
