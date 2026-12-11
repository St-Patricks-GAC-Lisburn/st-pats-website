# Progress

Newest session first. Item numbers refer to section 4 of `docs/CLAUDE_CODE_BRIEF.md`.

---

## Next session: start here

**Decide before 28 Feb 2027 (committee):** the shop: A (keep GoDaddy, the default), B (GoDaddy checkout inside our site, needs GoDaddy Payments) or C (Shopify, alongside GoDaddy for the newsletter); see ROADMAP "Shop decision" and Session 5 "Shop options".

**Club shop: Stripe (waiting on access).** The club's Stripe account (already connected to the GoDaddy shop) will be reused. Johny is getting an invite (Settings → Team) to create **test** keys; he pastes them into `.env.local` himself (never in chat), then the Stripe CLI and `stripe login`. Nothing is built for Stripe until then. Plan: Stripe's hosted payment page, orders paid only when Stripe confirms, the Refund button refunds through Stripe (docs/plans/club-shop.md).

**Last Man Standing plan:** for the committee: [docs/plans/last-man-standing.md](plans/last-man-standing.md) (prize split, NI legal check, organisers).

**Privacy page (/privacy/):** built; Johny to confirm the contact address for privacy requests (the communications email) and the "kept only as long as needed" wording for contact and volunteer forms.

1. **New site live on stpatsgac.com (9 Dec 2026).** The GoDaddy site, shop, checkout and Email Marketing stay on naomh-padraig.com, so the Buy links keep working and nothing has to move before the GoDaddy renewal on 28 Feb 2027. Moving naomh-padraig.com itself is optional and later (it needs the shop moved first: ROADMAP). Still to do: decide about the "Powered by Netlify" badge (Session 5); let search engines in when the club is happy (`docs/UPDATING.md`, "Search engines"); a "Visit our new website" link on the naomh-padraig.com GoDaddy site; the new address on Facebook and Instagram; the club-owned Netlify account (ROADMAP).
2. **Committee, next meeting:** the **2027 membership fees** (set each `price` in `src/data/membership.json`; the Join page then shows them and the family calculator comes back); the pitchside advertising price (the old site said "from £300" in 2021; Johny to find out). Confirm the Children's Officer's email address (the old site had `childrensofficer.stpatrickslisburn...`, the 2025 statement `childrensofficer.lisburnstpatricks...`); until then the page shows no email for the role.
3. **2027 fixtures (about 10 March 2027):** check the sync picks them up and archives 2026.
4. **Waiting on the club:** newer policy documents; crests for Black Mountain Gaels and Moneyglass Gaels' other clubs; a high-resolution Draynes Farm logo; a second admin on GitHub and Netlify.
5. **Later, optional:** naomh-padraig.com to the new site, once the committee approves and the shop has its own address.

## Session 6: 2026-12-11

### The club's own shop (branch `club-shop`, pushed to GitHub 11 Dec 2026, no pull request yet)

- **Refunds of single tickets and part of an order, refund emails, plain-text copies (Johny asked).** Orders → Refund opens a pop-up: with more than one thing bought, tick tickets or entries, or choose how many of a kit line, or refund the whole order; then "Yes, refund £…". The database works out every amount (`admin_refund_items`, `admin_refund_order`, migration `20261212130000_shop_refunds.sql`): the price paid per unit, postage only when nothing is left, never more than was paid, never twice (two admins at once: one refund). Stock and places go back; refunded tickets are cancelled; "part refunded £X" in Orders and My account; every refund recorded in `shop_refunds` (ready for Stripe, which will send the money back to the card; Stripe keeps its fee). The buyer gets a refund email. Every email (receipts and refunds) now carries a formatted copy (what mail apps show) and a plain-text copy. Reports: Sales are what was kept, refunded units are their own rows ("Include refunds" shows or hides them), the CSV has a Refunded column, and Amount + Postage of kept rows = Order total − Refunded = Sales. Plan: docs/plans/club-shop.md "Refunds".
  - Tests: 53 database (172 in all), 12 unit (167), 14 refund browser tests (phone and desktop), and the existing shop tests updated for the new column, wording and refund email; 192 shop browser and 239 site browser tests pass, twice in a row for the shop. Checked in Johny's browser on a made-up order (SP-2958): one ticket £45, then the rest £82.70 with postage; emails and both copies checked in the local mail viewer.
  - Local demo data: three demo orders part-refunded (SP-1047, SP-1052, SP-1053); `npm run shop:demo` now makes a few part refunds too.
  - Still for Stripe: refunds go through Stripe first and are recorded when Stripe confirms.

- **Shop audit (Johny asked for agents to test every scenario before pushing).** Four auditors ran in parallel against the local shop: products and admin screens and permissions; checkout, basket, stock and money (including tampering with `place_order` directly); emails and account linking; reports, figures and CSV (600 generated orders plus a known dataset). About 250 scenarios; 19 findings (18 different bugs: two auditors both found the receipt escaping), all fixed with tests:
  - Receipts (high): buyer-typed names went into the email HTML unescaped (a phishing route using the club's name). Now escaped; dietary needs shown; kit + tickets get both sentences; the receipt gives the club's email (`shop_settings.contact_email`, the communications address); Resend rebuilds from the order and is refused for refunded orders. Migration `20261212120000_shop_receipt_fixes.sql`.
  - CSV (medium): cells starting with = + - @ are made plain text (spreadsheet formula injection); a UTF-8 BOM so Excel shows fadas; Reports date orders in UK time like the Orders tab (an order at 00:30 BST on 1 July is July, not June).
  - Checkout (medium/low): a saved basket with a removed option no longer breaks the basket page (lines no longer on sale are taken out and the buyer told); Pay re-checks the shop first, so nobody pays a different amount from the one shown; at most 20 of one option even over several lines (basket and database); length limits on names, mobile, ticket names and dietary (browser and database).
  - Admin (medium/low): a negative option price no longer leaves a half-saved product (plain checks before saving); names or categories with no letters or numbers get a plain message; picture problems in plain words; long unbroken words wrap on phones; an admin opening a hidden product's page sees "Hidden: not on sale" instead of Add to basket.
  - Still to set for live: `shop_settings.receipt_from_email` (defaults to `shop@example.invalid`) once Resend is set up; the live site address in Supabase Auth settings. Questions for the club: should a refund send the buyer an email; is a plain-text copy of receipts wanted.
  - Tests: 14 database (119), 17 unit (159), 127 audit browser (178 shop browser in all), 239 site browser; all pass.

- Johny asked: do the spreadsheets tally with many orders; can reports still be made after products are removed; can the long Items column in Orders (e.g. SP-1304) be shortened with a pop-up. Done: the CSV gains **Postage** and **Order total** columns (on each order's first line only), so Amount + Postage and Order total both add up to the Sales figure; the full-flow test downloads the CSV for the whole local shop (every order, demo ones included) and checks it against the Sales and Orders tiles. Products can now be **deleted** (Edit → Delete product, with a confirm that suggests unticking On sale instead); orders keep the product's name, option and price, so Reports still list it as "Name (removed)" with its buyers, totals and CSV. Orders with more than one line show the first and "+ N more" with a **View items** button: a pop-up (native dialog) lists every item with ticket names, dietary needs, children, postage and total; Close, Escape or a click outside shuts it and focus goes back to the button. Bug found by the test: the admin screen kept the old product link after a delete until reload; it now reloads orders. 3 more unit (144 incl. 2 for removed products and tallies), 4 more browser (51 auth). All suites pass.
- From Johny's GoDaddy shop notes: **categories named by admins** (a product can be in several; the four fixed ones became the first named ones; manage them under the Products list; product form has a **Type**: item or ticket/entry); **pages of 10, 20, 50 or 100** in Orders and the Reports list (CSV still has every line); **tickets and entries** are "Confirmed" with the time the confirmation email went out, a ✓ per ticket, **Resend email**, and after a refund "Refunded – entry cancelled" (no packing steps for tickets). Name, description, price, picture and optional stock were already there. SKU: not needed (orders keep product, option and price); can be added later if the accounting software wants one.
- Full-flow browser test (`tests/e2e/auth/shop-flow.spec.ts`): an admin adds three products in the admin screens; ten people (guests and members, each in their own browser) buy at the same time; two race for the last camp place and exactly one gets it; stock, order totals (£518.50), the Reports figures, receipts and My account all agree. Passed three runs. The menu's Shop link goes to the club shop when it's switched on (local only for now); otherwise to the current shop page. 13 more database tests (105), 2 more unit (142), 6 more browser (46 auth).

- Johny asked for the club's own shop on top of member login: products including event tickets (gala dinners, camps, Last Man Standing), admin screens for adding products with pictures and running reports (who bought what, name, email, phone), admins able to make other accounts admins. Decisions: anyone can buy (guest checkout), email required (receipt), mobile optional, guest orders join an account later by confirmed email, pretend payments first then Stripe test mode, ticket details (name per ticket, dietary, child's name and age group). Plan: [docs/plans/club-shop.md](plans/club-shop.md).
- Database (test-first, 57 new pgTAP tests): `shop_products`, `shop_variants`, `shop_orders`, `shop_order_items`, `shop_receipts`, `place_order` (prices, stock, sales close and ticket details decided in the database; stock taken in the same step), receipts sent through pg_net (local mail viewer locally), admin actions (status, refund with stock back), admins by email (last admin can't be removed), Storage bucket `shop-images` (admins upload). Security point found while planning: guest orders join accounts by email only when the email is **confirmed**, and password sign-ups must confirm their email (on locally, the default on live Supabase).
- Code and pages: `src/domain/shop`, `src/services/ShopReport.ts`, `src/providers/shop`, `src/lib/shop`; `/club-shop/` (products, product page, basket, checkout, receipt), `/club-shop/admin/` (Products with picture upload and options, Orders, Reports with filters and CSV, Admins), My account → My orders and tickets, header menu → Club shop and (admins) Shop admin. Built only when `PUBLIC_SUPABASE_URL` is set.
- Tests: 11 unit, 16 shop browser tests (40 login and shop browser tests in all), each cleaning up its own data. All suites pass: 92 database, 140 unit, 40 auth browser, 239 browser.
- `npm run shop:demo` fills the local shop (8 products with pictures, 24 accounts, 90 orders). Walked through in Johny's browser as walkthrough.aoife@example.com (now an admin): bought two Gala Dinner tickets, receipt in the mail viewer, order in My account, admin products list, reports (£5,669.60 from 86 orders; Gala Dinner who-bought list).
- Mistakes and fixes: a local `supabase db reset` while fixing the shop migration wiped the local test accounts, including Aoife's (recreated with the same email, password and name); after that, a browser still signed in to the deleted account showed a nameless header button, so the site now checks the account still exists and signs out quietly (browser test added).

### Member login, first version (branch `member-login`, local only)

- Johny chose Supabase (free plan) and created the project "St Patricks GAC website" under his own account for now (to move to the club's account later). Nothing is connected to it yet: everything was built and tested against a **local** Supabase in Docker.
- Plan first: [docs/plans/member-login.md](plans/member-login.md). Then test-first at each level:
  - Database (`supabase/migrations/20261211120000_member_login.sql`): `profiles` (made automatically for each login), `club_admins`, row-level security (own profile only; only name and 18+ can be changed; nobody can make themselves admin), `delete_my_account()`. 24 pgTAP tests.
  - Code: `src/domain/Member.ts`, `src/providers/auth` (Supabase and fake), `src/services/AccountService.ts`. 8 unit tests.
  - Page `/account/` (only built when `PUBLIC_SUPABASE_URL` is set, so not on the live site): sign in by email link, check your email, first-time name and 18+, my account (change name, sign out), delete my account. 8 browser tests (4 at phone and desktop size) that read the real sign-in emails from the local mail viewer.
- Local Supabase runs on ports 56420–56429: Johny's other local Supabase projects use the default ports, and Windows reserves 54346–55475.
- Found while testing: Supabase allows one sign-in email per person per second locally (about a minute live); the page shows "Too many sign-in emails just now. Wait a minute and try again."
- Johny tried it and asked for an account area at the top right and a newsletter choice in the account. Added, test-first: header account button (name, or initials on narrow screens) with My account and Sign out on every page; newsletter tick at first sign-in and in My account (one setting per account, so never twice; `newsletter_subscribers()` for admins); the footer newsletter box knows when you're signed in. 11 more database tests (35), 3 more unit tests (11), 4 more browser tests (12).
- Walked through it in Johny's browser (Claude in Chrome): sign in by link, welcome with newsletter, header name and menu on another page, sign out from the header. Found and fixed: the header wrapped at 1366px once the account button was added (nav links now never wrap; initials only between 1080 and 1280px).
- Test helper lesson: wait for "Check your email" before opening the link, and always read a new email (a link works once), or the tests flake.
- Johny couldn't see how to sign in to an existing account (only an email-link box). Now one page, "Sign in or create an account": email and password, or "Email me a sign-in link and code" (the email has both; type the code on the page or click the link). Set or change a password in My account (8+ characters, a letter and a number), with a "password changed" email. Local email wording in `supabase/templates`. Google sign-in to follow. 4 more unit tests (15), 6 more browser tests (18).
- Walked through it in Johny's browser at phone width as the existing account (walkthrough.aoife@example.com): code sign-in, set a password, safety email, header sign-out, wrong password, right password. Fixed from the walkthrough: the email box emptied after a wrong password; "Password saved" appeared off-screen above the form.
- Johny: the password boxes shouldn't always show. Now a **Change password** button opens them (cursor in the first box, Cancel closes); saving closes them, a mistake keeps them open. Browser test added (20 login tests).
- Two more browser tests (24): a link asked for in one browser signs you in from another (laptop and phone); the header menu closes with Escape. They found a real race: the header closed its menu when the account page announced the member, so it could shut right after opening; now it only closes on sign-out. Escape now works however the menu was opened. Test fix: hidden text counts for toContainText, so footer checks now wait for the visible message.

## Session 5: 2026-12-09

### Plan: Last Man Standing (docs only)

Branch: `plan-last-man-standing`.

- Johny wants LMS on the site: entrants-only page, live board during matches, no manual downloading of orders, and maybe no WhatsApp group. Rules agreed with Johny: Premier League only, by matchweek; win = through, draw or loss = out; no team twice per entry; Friday 12 noon deadline, picks hidden until then; no pick = auto-assigned; postponed = pick another; 2 entries bought = 2 entries; all out together = share the prize; the club keeps a percentage (60/40 suggested from Johny's £100 example).
- Live scores: the Fantasy Premier League data is free, has no key, and has the 2026-27 season with live score, minute and full-time flags (checked 9 Dec 2026); unofficial, so the organiser confirms each matchweek. API-Football's free plan (100 requests a day) is too small for minute-by-minute; football-data.org's free plan is delayed.
- Written up in [docs/plans/last-man-standing.md](plans/last-man-standing.md); linked from ROADMAP and docs/README. Committee decisions listed at the end of the plan.

### Privacy page

Branch: `privacy-page`.

- New page **/privacy/**: who the data controller is (the club), what each of the four forms collects and why (contact, volunteer, family registration, newsletter), where details go (Netlify, the club's email, the registrar and Foireann, GoDaddy Email Marketing; the shop on GoDaddy), how long they're kept, no cookies or tracking, your rights (in plain English from the GAA's "Individual Privacy Rights" PDF, with the GAA Data Protection Officer), and complaints to the ICO.
- Linked from the footer (after Club policies), a small "How we use your details: Privacy" line on the contact, volunteer and newsletter forms, and the Join page's privacy note. Added to the sitemap and e2e routes; a new e2e test checks every form links to it.
- Fixes found by the tests: the footer link is yellow on navy (contrast), and long email addresses wrap at 390px.

### Shop options: checkout on our own domain? (research, docs only)

Branch: `roadmap-shop-options`.

Johny asked whether people could buy on stpatsgac.com without going to GoDaddy, and whether Shopify embedded in our site would be cheaper; the aim is one shop for all the club's domains, with reports. Prices checked 9 Dec 2026 (public list prices; check again before deciding):

| Option | Yearly cost | Card fee per sale | Checkout on our domain |
| --- | --- | --- | --- |
| A. GoDaddy as now | the current plan (£388.66 a year, includes Email Marketing) | Stripe, about 1.5% + 20p for UK cards | naomh-padraig.com (club domain, GoDaddy pages) |
| B. GoDaddy embedded checkout | same plan | GoDaddy Payments 1.5% + 25p (UK Card Acquirer Index 2026) | yes, inside stpatsgac.com |
| C. Shopify Basic | £19 a month on yearly billing (£25 monthly) | Shopify Payments 2% + 25p | yes, e.g. shop.stpatsgac.com |
| Shopify Starter | £5 a month | 5% | no: checkout on Shopify's own domain |

- Shopify Email: 10,000 free emails a month on Basic and above, then about $1 per 1,000; a weekly email to the 1,246 contacts is about 5,400 a month.
- Rough comparison: C costs about £160 a year less than the GoDaddy plan but about 0.5% + 5p more per sale; on £9,000 of sales a year, roughly £60 more in fees, so C comes out about £100 a year cheaper. The treasurer's real yearly sales decide it.
- GoDaddy's embedded checkout (Unified Checkout) needs a GoDaddy Payments account: "Without the GoDaddy Payments account, you can still create a session, but the payment fails." The club uses Stripe today.
- Recommendation given: keep A for now (works, paid to February, nothing on sale); decide A or C before the 28 Feb 2027 renewal; skip B.
- Follow-up: Johny wants to **keep GoDaddy for the newsletter**, so the GoDaddy plan stays whatever the shop does; Shopify (C) becomes an extra cost rather than a saving. Checked whether the GoDaddy shop could sit on **shop.stpatsgac.com**: GoDaddy's help (connecting a domain you own picks from the account's domains; external domains set only `@` and `www`) only covers whole domains, and a GoDaddy help result says "A sub-domain can't be used as your domain name". GoDaddy didn't reply, so the idea is dropped. The committee will choose; the site waits on that decision.
- Johny suggested a **club history page** around *The GAA in Lisburn* (2016). Waterstones (read in Chrome): Clovercorry, 3 June 2016, paperback, 232 pages, ISBN 9780993131110, "currently unavailable", no description. The book isn't online, so I couldn't read or summarise it; content would come from the club's copy, the cover and long quotes only with permission. Added to ROADMAP (Next). All four options (and the own Stripe shop) are in ROADMAP under "Shop decision". The old "move the GoDaddy store to stpatricksgac.com" plan is now part of the naomh-padraig.com item (only needed if the shop leaves naomh-padraig.com).


### Join page: membership types match Foireann; type from the date of birth

Branch: `membership-foireann-types`.

- Johny shared the club's 2026 Foireann packages (screenshots): U10 Boy/Girl Player £40 (under 10 on 1 Jan: Fundamentals, U6, U8, U10), Juvenile Boy/Girl Player £110 (10th birthday before 1 Jan, 18th on or after: U12 to U18), Non-Playing Adult £50, Men's Senior Player £150, Ladies Senior Player £150 (LGFA playing, GAA non-playing), G4MAO £80, Dad & Lads £80. No family package. Adults should register before 17 March to keep membership and AGM voting rights.
- The Join page's placeholder types (Adult, Youth U12–U21, Juvenile U6–U12, Student/unemployed) are replaced by these seven, boys and girls sharing a type, each with `ageGroup`. **2027 prices stay "to be confirmed"** (Johny); the 2026 fees aren't shown.
- `ageGroupFor()` and `birthYears()` in `src/domain/Membership.ts` apply Foireann's 1 January rule: for 2027, U10 born 2017 or later, juvenile born 2009 to 2016, adult born 2008 or earlier. Someone who turned 18 in December 2026 is an adult in 2027 (can't play U18); someone turning 18 during 2027 is still juvenile. A 10th birthday exactly on 1 January counts as juvenile.
- Join page: "Which type?" with the season's birth years; "Adults: register before 17 March"; in the family form a date of birth selects the matching type and disables the others (adults choose among the five adult types); sending is blocked if a type doesn't match the age. Registrar's email unchanged apart from the type names.
- Tests: 6 new unit tests (age rule incl. the turning-18 case, birth years, mismatch message), 1 new e2e test (date of birth picks the type). e2e test fees updated to the new types. 114 unit, 233 e2e passing. Checked at 390 px.
- **Worth a coach or the registrar confirming** the age rule wording against GAA/LGFA competition rules before announcing it; it follows Foireann's package descriptions.


### B3 done: the new site is live on stpatsgac.com

Branch: `launch-stpatsgac`.

- Johny chose to launch on **stpatsgac.com** and leave GoDaddy on naomh-padraig.com (shop, checkout, customer accounts, Email Marketing untouched). He asked me to make the changes.
- **Netlify:** custom domain `stpatsgac.com` with alias `www.stpatsgac.com` added to the stpatsgac project (API). stpatsgac.netlify.app keeps working.
- **GoDaddy DNS for stpatsgac.com** (in Johny's signed-in Chrome, with his OK; "before" screenshot taken): the A record `@` "WebsiteBuilder Site" (13.248.243.5 and 76.223.105.230, the unused free "coming soon" page) edited to **75.2.60.5**; the CNAME `www` changed from `@` to **stpatsgac.netlify.app**. NS, SOA and the `_domainconnect` record untouched; no MX/TXT on the domain. naomh-padraig.com and stpatricksgac.com not touched.
- **To undo:** set the A record `@` back to the GoDaddy website builder (or 13.248.243.5 and 76.223.105.230) and the `www` CNAME back to `@`.
- Checked straight after: GoDaddy's nameserver and Google DNS answered 75.2.60.5; http://stpatsgac.com served the site from Netlify; HTTPS waited on Netlify's Let's Encrypt certificate.
- **HTTPS live at 10:41** (Let's Encrypt via Netlify). http://, www and http://www all redirect to https://stpatsgac.com. Live checks: home, fixtures, a team page, news, shop, join, wellbeing, contact, sponsors and /api/shop.json all 200; shop links go out only to naomh-padraig.com (GoDaddy) and oneills.com; contact and newsletter forms published and registered; share images use stpatsgac.com; no page errors; checked at 390 px.
- **Netlify badge:** Netlify injects a "Powered by Netlify" badge (bottom-right, `/.netlify/scripts/hud`, `built_with_badge_enabled`) on free-plan projects created after 19 Aug 2026, ours included; it was on stpatsgac.netlify.app too, unnoticed because tests run locally. Only a paid plan can switch it off; hiding it with CSS would get round a free-plan condition, so not done. Johny to decide: live with it, a paid Netlify plan, or another free host.
- Still `noindex` until the club is happy; the hourly shop check stays on stpatsgac.netlify.app (same deploy). UPDATING "Search engines" rewritten for stpatsgac.com; ROADMAP: B3 ticked, search engines and the club-owned Netlify account added.
- Answered: updates stay the same (branch, pull request with a Netlify deploy preview, merge → live on stpatsgac.com in a few minutes), including future features such as a login or Last Man Standing (Netlify Functions, a database and secrets added, same workflow). Products are added once in GoDaddy: there is one store, on the naomh-padraig.com site; the new site reads it through the API wherever it's hosted.

## Session 4: 2026-12-06

### Shop empty on GoDaddy and on the site; "Your orders" idea

- Johny noticed GoDaddy has no products on sale and the new site shows the same: `/api/shop.json` on the live site reads `godaddy-commerce`, 2 sections, 0 products, so "show only what's on sale" works against the real store.
- Idea for member login: a "Your orders" page. Checked the GoDaddy reference: `filterOrders` can filter by email, so a Netlify Function could show a verified member their GoDaddy orders. Written into ROADMAP (member login), with the safety rules and the free shortcut (GoDaddy's own shop accounts). No code.
- **Next session (Johny): the privacy page**, based on the club's "Website: individual privacy rights" document.


### Newsletter: live, double opt-in against fake sign-ups

Branch: `newsletter-double-opt-in`.

- After PRs #17 and #18 deployed, Netlify lists the **newsletter** form; Johny's test sign-up arrived with name, email and the consent tick (checked by field names only, not the details).
- Johny asked how to guard against spam. Already in place: the honeypot on every form, and Netlify's Akismet filter (flagged messages go to Spam submissions, no email). Added to UPDATING: upload website sign-ups to GoDaddy as **Subscribed (Double Opt-In)** so each person confirms by email (stops someone signing up other people's addresses, and the spam reports that would follow), a quick look at the CSV before uploading, and how to add reCAPTCHA if bots ever get through (off for now).


### Newsletter sign-up form

Branch: `newsletter-signup`.

- **"Get the club newsletter"** at the top of the footer on every page (`NewsletterSignup.astro`): name, email and a required tick ("Yes, send me the St Pats club newsletter"), a Netlify form named `newsletter` with the honeypot, sending people to a new thank-you page, **/thanks/newsletter/** ("You're signed up"; left out of the sitemap like /thanks/). Sign-ups are emailed to the club (the existing all-forms notification) and kept in Netlify; GoDaddy can't take sign-ups from another site, so the PRO downloads them as a CSV and uploads them to GoDaddy Email Marketing every week or two, then deletes them from Netlify (`docs/UPDATING.md`, "Club newsletter").
- The **Monday email builder is on hold** (Johny): much of the news goes on Facebook and Instagram, not the website, so the content stays partly manual for now; a fully automatic news workflow is the longer-term goal (ROADMAP).
- Every page now has two Netlify forms (its own and the footer's), so the e2e `NetlifyForm` component finds a form by name and `JoinPage` works inside the family form. New `newsletter.spec.ts` (form on every page, required fields, thank-you page). Checked at 390 and 1366 px. Before relying on it, check in Netlify that the **newsletter** form appears under Forms after the first deploy.


### Newsletter on GoDaddy Email Marketing; member login options (docs only)

Branch: `docs-newsletter-login`.

- Johny moved the club's emails from Mailchimp (now a paid plan) to **GoDaddy Email Marketing**, part of the club's GoDaddy plan: 100,000 email credits a month, the contacts imported (1,246 on 6 Dec 2026) and a "St Pats Club News" template, set up with Claude in Chrome. Looked at read-only: GoDaddy adds contacts only by hand, file upload or paste; there's **no sign-up form code or connection for another website**.
- **UPDATING.md, "Club newsletter":** where it is, the allowance, sending (duplicate the template, test, schedule), a Monday routine (last week's results and news, this week's fixtures, the "Games this week" picture), adding people (only those who asked; never re-add unsubscribes), access (User Permissions). The contact list never goes in this repository: the repository is **public** (anyone can read it; only the organisation's two members can change it), so the docs hold how-tos only.
- **ROADMAP:** newsletter sign-up on the website (Netlify form with consent → PRO uploads to GoDaddy); a weekly club email put together by the site from the API, ready to paste (sending stays a person's click); member login expanded with free database/login options (Supabase free and its pausing, Neon + Better Auth, Firebase, Clerk + Neon), a recommendation and ground rules; the shop-address item now notes the alternative of launching on stpatsgac.com and leaving GoDaddy (shop, checkout, Email Marketing) on naomh-padraig.com.


### News: LGFA Level 1 coaches; 2027 fees not set yet

Branch: `news-coaches-and-fees`.

- **Story:** "Congratulations to our new LGFA Level 1 coaches" (Paul, Gavin, Grant, Conor and Christina, course on 5 December), text as Johny posted on Facebook and Instagram, with the photo he supplied (five adult coaches; added at his request, so approved): `public/images/news/2026-12-lgfa-level-1-coaching-course-1080.webp` and `-540.webp` (metadata stripped). Story pictures now take their real size from the file (portrait posters and landscape photos); landscape pictures can be wider (760 px).
- **2027 membership fees aren't set** (Johny). The example prices (£150, £100, £80, £80, £30) are gone from `src/data/membership.json`: each `price` is `null` until the committee sets it, replacing the old `pricesArePlaceholders` flag. While any fee is unset, the Join page says the 2027 fees haven't been set yet and lists the membership types as "To be confirmed"; the family form still takes registrations with "Price to be confirmed", and the registrar's email says the price is to be confirmed and gives the family rules. Johny confirmed the **20% family discount (2 or more) and the £350 cap are real**, so they stay. The e2e build uses its own test fees (`tests/e2e/data/membership.json`) so the calculator stays tested. 4 new unit tests.

### Fixtures: "Select team" dropdown, Senior Reserves on their own

Branch: `fixtures-team-select`.

- Johny asked for the Senior Men's reserves to have their own section, and the dropdown ordered men first (Senior Men, then U21, Minor, U16, U14, U12), a divider, then ladies (Senior Ladies, Minor (U18), U16, U14, U12), with "Select team" instead of "Show".
- New `TeamFilter` service and `src/data/team-filter.json` (groups, order, labels). The dropdown uses native option groups ("Men and boys", "Ladies and girls"); only teams with games that season appear; unlisted teams go under "Other teams". Labels say boys/girls so the closed dropdown is never ambiguous (e.g. "Boys U16", "Minor Girls (U18)"). Senior Reserves sit straight after Senior Men.
- **Reserves rule** (no data changes): a Senior Men game or table is reserves when our team is "… II" (2026) or the competition name has "Res"/"Reserve" (2023 to 2025 used "ACFL Div 2 Res", "Res Football Shield", "Reserve F Shield"). Checked: 2026 and 2024 show reserves separately, 2019 (none) leaves the choice out. Fixture rows on all-team lists say "Senior Reserves"; the reserves league table is headed "Senior Reserves: …". The Senior Men team page still shows both teams' games.
- Tests: 7 unit (`tests/unit/teamFilter.test.ts`), 2 e2e × 2 sizes (dropdown label and order; reserves separate from Senior Men in results and tables). Checked at 390 and 1366 px.

## Session 3: 2026-12-05

### Tests restructured: unit/data folders, Page Object Model (2026-12-05)

Branch: `test-page-objects`. Johny (SDET) asked how the tests link together and to use abstraction / the Page Object Model.

- Vitest files moved to `tests/unit/` (logic) and `tests/data/` (content and contract; saved county pages in `tests/data/county-pages/`).
- Playwright: specs in `tests/e2e/specs/` (journeys split into navigation, fixtures, membership, shop); page objects in `tests/e2e/pages/` (`BasePage` with shared behaviour, one class per page), components (`SiteHeader`, `FixtureRow`, `NetlifyForm`), `SiteApi` for the API and SEO specs, and `fixtures.ts` (`test.extend`) giving specs their page objects plus `desktopOnly()`. `pages.ts` renamed `routes.ts`. No selectors left in specs. Same tests and results as before (97 unit, 213 e2e passed, 9 skipped). TESTING.md has the layout and the rules for adding tests.
- **Source images moved out of `public/`** into a new `assets/` folder (not published): the 32 full-size opponent crests (6.7 MB, only the poster script uses them) to `assets/opponents/`, and the master crest to `assets/brand/crest.png`. `BrandKit.assetData()` reads them; `npm run crests` makes the web copies from there; a unit test fails if a listed crest has no master. `assets/README.md` says what every image is for, who uses it and where its web copy is.
- **Docs brought up to date** for the next agent: DESIGN (current hero and page headings, new components, images, test paths), ROADMAP (finished items removed, new ideas from this session), README and AGENTS (folder map with `assets/` and the test layout, reading list with DESIGN, page-object rule, commands), UPDATING (crest steps, test locations), the PR template (routes.ts, photo rule), and a "history" note on the original brief.
- **Repo tidy (Johny):** removed `docs/screenshots/` (12 stale PNGs, 3 MB, shown nowhere; the e2e tests check every page at 390 and 1366 px) and git-ignored it, so `npm run screenshots` output stays local. Removed the accidentally committed `.vitest/json/output.json` (test-run output) and git-ignored `.vitest/`. Audit: every source file and public file is used (the full-size `public/images/crest.png` is the master for the sized crests, kept). Local ignored clutter cleared.

### Home hero: correct pitch lines, half the height (2026-12-05)

Branch: `pitch-lines`.

- Johny spotted the pitch background was slightly wrong. `PitchLines.astro` is redrawn to scale in metres (145 x 90 m) from the diagram Johny pointed to (gaelicfootballguide.com/pitch, which cites the GAA Official Guide): 13, 20 and 45 m lines and a solid halfway line, small (14 x 4.5 m) and large (19 x 13 m) rectangles, the 13 m arc on each 20 m line, the 40 m arc outside the 20 m line, goals and penalty spots. No labels or text. Used on the home hero and every page header.
- Home hero cut to about half (phone 629 to 316 px, desktop 851 to 375 px): smaller headline on two lines on desktop, the buttons side by side on phones.
- Home page shorter (desktop 3962 to 3218 px, phone 5733 to 4911 px; then "Find your team" removed too, as the Teams page has it): **Latest news** (was "Club news") moved up straight after the hero; the senior league table removed (every team's tables are on /fixtures#tables, filtered by team), with a "League tables" link next to "All fixtures and results". The faded crest is centred top to bottom in the pitch.
- **County draw story** (Johny's idea, to support the county): "Support St Pats and Antrim in the Club & County Draw". Facts from antrim.gaa.ie and the ClubSpot ticket page (looked at, nothing bought or selected): 3 draws left (24 Dec 2026 to 24 Feb 2027, incl. the January super draw), £36 for those 3 or £12 monthly, £110,000 total prize fund; buyers choose **St.Patricks Lisburn** under "What Club are you affiliated with?". The £90-per-ticket club share on the launch page applied to the £120 ticket, so the story doesn't quote it. For 2027: a new story when the next draw launches; possibly a permanent "County draw" card in Get involved.
- On review: the "Originally posted on the club's Facebook page" line removed from all stories (`source` kept as a hidden record). The Minor Boys story shows its poster from Facebook (no people; 540/1080 px WebP, metadata stripped; new `image`/`imageAlt` fields) and ends with the contact page or Messenger (m.me/stpatricksgac).
- **Facebook posts as news** (read in Johny's signed-in browser, read-only): three posts became stories, text as posted, nothing added: **Juvenile Players' Prize Night 2026** (Balmoral Hotel, 15 November; dated the event), **Dinner Dance and Senior Awards Night** (posted 16 November; the post gives no date for the night), **Minor Boys: additional coaches wanted** (5 December). Johny chose **full names of the award winners, as on Facebook**, including under-18s (I recommended leaving children's names out or first names only). No photos (the prize-night photos show players). New optional `source` field on stories: "Originally posted on the club's Facebook page". Each story links to its own Facebook post, and the two awards stories have a "See the photos on Facebook" button (new optional `photos` field). Johny (PRO) then changed the photo rule: player photos may go on the site when already on the club's Facebook with parents' permission, with his approval each time (AGENTS.md, CLAUDE.md, DESIGN.md, UPDATING.md updated; the brief keeps its original line with a dated note). Uploading optimised copies to stories is possible later (lazy-loaded thumbnails, so no slower page). The death notice, the profile picture change and the past safeguarding course reminder were skipped. Other recent posts available later: 24 Skills of Christmas, the Foodbank appeal thank-you, U14 Girls recruiting (16 Nov; its poster shows a coach's mobile number, so leave that out), AGM reminder, £2,000 holiday voucher draw.
- **Drone photos in the home hero** (Johny's 13 aerials of Kirkwoods Road, August 2026, kept in his Pictures folder; 4 used: two evening shots, one of the pitch and goals, one with the hills). `GroundSlideshow.astro`: each photo drifts and zooms slowly and dissolves into the next every 7 s, pure CSS, under a navy tint for readable text; reduced-motion users get the first photo still. Web copies in `public/images/ground/` (960 and 1600 px WebP, about 400 KB on phones and 830 KB on desktop for all four), **all metadata stripped (the originals carry the drone's GPS)**. Photos 12 and 13 (top-down, players clearer) left out under the no-player-photos rule; people are dots in the rest and number plates unreadable at web size. The home hero no longer shows the pitch lines; page headers keep them with the faded crest. Other ideas for the photos (ground guide with labels, a Club page strip, pitchside photo on Sponsors, poster backgrounds) noted for later.
- Johny asked about the 2026 U21 team ("Antrim - U21B FC", lost 0-9 v 5-8): already on the site under Boys U18 – U21 (U21 B Football Championship, 1 Nov, v Naomh Seosamh). Added to ROADMAP: player stats (later) and Facebook posts as Latest news (opt-in tag recommended so death notices never show).
- Then, on review: the club crest is faded into the pitch at the top centre (over the halfway line) as part of PitchLines, so the home hero and every page header match; the yellow diagonal sash is gone from both, and the separate hero crest with it; the home hero is about 4 cm (150 px) taller than the halved version (phone 442 px, desktop 525 px).

### Safeguarding updates (2026-12-05)

Branch: `safeguarding-updates`.

- Johny confirmed the **Children's Officer is now Roisin McGarry** (not Annie Doran, as on the old site and the 2025 statement). Updated on the Wellbeing page and the committee list (was "TBC"). No email shown for the role until the address is confirmed (two spellings in the old sources); concerns can also go to the Designated Liaison Person's address.
- **Child Safeguarding Statement PDF published** (`public/documents/child-safeguarding-statement.pdf`), on Johny's go-ahead because the old site already publishes it (its address, 54 Greer Park Drive, was the open question). Listed on Club policies (May 2025, with a note that the Children's Officer is now Roisin McGarry) and linked from the Wellbeing page.
- Pitchside price: Johny will ask at the next committee meeting; the page still shows no price.

### Old-site pages moved: Wellbeing page, pitchside advertising (2026-12-05)

Branch: `old-site-pages`.

- The old site's Wellbeing menu was 6 pages (hub, adults and teens, parents and carers, under 12s, additional needs, coaches) plus Club Safeguarding, Coaching Materials, Cardiac Screening and First Aid: about 140 outside links, mostly from 2020. A check found 31 dead links, 22 that block automated checks, and 2 old domains now serving spam (a payday-loan page and an unrelated site). Johny chose **one tidy page**: new **/club/wellbeing/** from `src/data/wellbeing.json`: the club's wellbeing values, the safeguarding team (names and role emails), the statement's dates (agreed 7 May 2025, review by 7 May 2027), cardiac screening with the blank GAA form (`public/documents/gaa-cardiac-screening-form.pdf`), first aid (CPR and defibrillator steps, BHF links), and 22 support links that still work in 4 groups. COVID-era content, the 2020 contests and dead links dropped.
- **Left out on purpose:** personal mobile numbers (Children's Officer, Designated Liaison Person, Health & Well-Being Officer, the pitchside contact), the cardiac cover letter PDF (it has a mobile number; its text is on the page without it), the safeguarding statement PDF (a street address that may be a home address), the 2021 coaching enrolment key and its dead course links, the wellbeing Gmail address (not known to be monitored; the page points to the contact form).
- Club page: the Wellbeing, Safeguarding and Cardiac screening links go to the new page; the "Coaching materials" section is gone (every link was dead; Access NI is on Club policies). Footer links updated. Santa 2026 on the old site is the separate "24 Skills of Christmas" advent site; not moved.
- **Sponsors page:** "Advertise pitchside" now lists the old page's benefits; no price (the 2021 "from £300") and no phone number until the committee confirms them (Johny's choice).
- Tests: `tests/wellbeing.test.ts` (no personal phone numbers or emails, full link addresses, the form file exists); the page is in the e2e page list (390px and 1366px, axe) and the sitemap. Checked by eye at 390px and 1366px, no sideways scroll.

### Upcoming games with crests (2026-12-05)

Branch: `upcoming-games`.

- Upcoming games already showed on the home page ("Next up"), the fixtures page and every team page through `FixtureRow`; each row now shows **our crest and the opponent's** next to the names (both clubs' for an amalgamation, initials when we have no crest, nothing for a bye), and **"Home · venue" / "Away · venue"** under the game. Results get the crests too. Throw-in time was already there.
- `TeamCrest.astro` + `opponentLogos` in `services.ts` (the same `OpponentLogoLibrary` as the posters). The 512px poster crests total 6.7 MB, too heavy for phones, so `npm run crests` makes 72px WebP copies in `public/opponents/web/` (144 KB for all 32); a unit test fails if a crest has no web copy.
- Until the 2027 fixtures are out the site shows "No fixtures scheduled"; the e2e test checks an upcoming row on the frozen test data (both crests, Home/Away line). Checked at 390px and 1366px. Tests: 94 unit, 193 e2e.
- Answered: the graphics fit Instagram and Facebook (feed 4:5 and stories) and X (feed); auto-posting is possible later (Meta Graph API for Facebook and Instagram, X API), added to ROADMAP.

- **PR #1 merged by Johny** (`70fd471`); Netlify deployed it to production.
- Repo setting **"Automatically delete head branches" turned on** (Johny's rule: never reuse a merged branch; always cut a new branch from an up-to-date `main`). Added to `CONTRIBUTING.md` and `AGENTS.md`. Local clean-up: only `main` remains locally; every old branch is preserved on the `archive` remote (the old private repo). The `public-repo` prep branch was removed after confirming its tree was identical to the public starting commit.
- **External links:** the Marsden Recovery sponsor link was out of date; it's now https://www.marsdenrecoveryspecialists.co.uk/ (Johny's correction, checked: 200). O'Neills returns 403 to automated checks but works in a browser (Johny confirmed), so it joins social media in the link checker's skip list.

### C2 accountant's report: closed with documented exports (2026-12-05)

- GoDaddy → Reports → **Interactive Product Sales Report** (checked read-only in Johny's browser): any date range, a row per product or per SKU (quantity, subtotal, discounts, fees, tax, total), **Export CSV**; grouping only by SKU or Product, **not by month** (one export per month). The legacy reports need GoDaddy Payments, which the club doesn't use (it uses Stripe).
- **Doubt about completeness:** 2026 year to date showed far less than the shop's known volume (75 items), and the last week showed payments but no product rows. GoDaddy says the store "moved to new infrastructure", so the report may only cover part of the year. Johny chose not to reconcile; documented in UPDATING ("Sales reports") with Stripe → Payments → Export as the record of money received. **No script built.** Reports stay in GoDaddy and Stripe: no logins or sales data on the website.
- Johny asked whether a future own shop could work (Stripe + Supabase + logins + an admin view of all purchases): yes; outline added to ROADMAP under "Later" (decision due Feb 2028).

### C3/C4 social graphics (2026-12-05)

Branch: `social-graphics`.

- `npm run graphics -- week | results | changes | volunteers | logos [--date yyyy-mm-dd]` (`scripts/graphics.ts`) writes PNGs to `graphics/` (git-ignored), each at **feed 1080×1350** and **story 1080×1920**.
- **Games this week:** every team's games Monday–Sunday (2026: typically 4, at most 8); busy weeks split into pages (6 per feed image, 8 per story) for a carousel. **Match-day poster for every game:** our crest v the opponent's crest, opponent, competition, date, throw-in, home/away and venue. **Result:** scoreboard-style scores, win/loss/draw, walkovers. **Fixture change:** "Was" (struck through) and "Now". **Volunteers wanted:** the same areas as the Volunteer form (moved to `src/data/volunteering.json`).
- **Opponents' crests (Johny's idea was AI fetching and designing; changed by agreement):** a human-checked library, `src/data/opponents.json` (the 35 clubs played in 2025–26, `logo: null` for now) + `public/opponents/`. Never fetched automatically or AI-drawn (wrong or distorted crests). Without a crest, the poster shows the club's initials in a badge. `npm run graphics -- logos` lists what's missing. **32 of 35 crests added** from the county board club pages (antrim.gaa.ie/clubs; Aeracha Uladh from antrimlgfa.ie/clubs; men's and ladies' teams share a crest), each checked by eye and saved as a 512px PNG. Opponent crests sit on a white disc so dark ones show on navy. **Amalgamations** list their member clubs (`"clubs": [...]` in opponents.json) and the poster shows both crests side by side: Eire Og / St Agnes = Éire Óg + St Agnes. Still needed: Black Mountain Gaels, which shows initials. Moneyglass Gaels (U16 boys) shows the St Ergnat's Moneyglass crest; its other member clubs are unknown.
- Code: `src/services/graphics/`: `BrandKit` (fonts, crest, colours; the share images now use it too), `OpponentLogoLibrary`, `GraphicsPlanner` (picks games; no drawing), `GraphicRenderer` with a template class per graphic. `FixtureChangeDetector` now records the kind and the old/new fixture; the sync also writes `fixture-changes.json` for the change graphic.
- Checked by eye on June 2026 data (4 games that week; results; volunteers story).
- Restyled the same day after Johny said the first version looked "done with MS Paint": Barlow Condensed 900 italic headlines, navy gradient lit from the centre, faint diagonal lines, a large faint crest watermark, yellow/sky/white stripes in two corners, slanted yellow tags, glowing crest discs, a two-tone slanted date/time banner, slanted score boxes.
- Match-day poster reworked with ideas from Canva game-day templates (layout only; no people, so no male figures on ladies' posters or vice versa): giant stacked "MATCH / DAY" with an outlined echo, team tag and competition beside it, a split slanted bar with both crests and a yellow VS disc, names under the bar, and a date | throw-in | venue strip. Halftone dots and vertical side text added to every graphic.
- **Draynes Farm logo on every graphic** (agreement with the club as a major donor): first in the footer; then, at Johny's request, the yellow footer was removed and every graphic ends with a line under the main info: "Supported by" + the logo on a white card, and the site address in yellow (stories keep the bottom 230px clear of Instagram's reply bar), driven by `"onGraphics": true` in sponsors.json (`SponsorService.onGraphics()`). Tests: 88 unit (new `tests/graphics.test.ts`), `npm run test:graphics`.

### Club policies page (2026-12-05)

Branch: `club-policies-page`.

- The 9 files from naomh-padraig.com/club-policies (hosted on GoDaddy's file servers, so they'd vanish with the GoDaddy plan) are now in `public/documents/`: 6 PDFs, 3 Word files, about 6.9 MB. Copied as they are, on Johny's go-ahead; newer versions to come from the committee.
- **Checked before publishing:** no filled-in forms; the only contact details are official ones (the club's secretary and children's officer role addresses, the GAA, the Access NI and data-protection helplines). No personal numbers.
- `src/data/documents.json` (groups: Club policies; Access NI vetting, with the old page's note that applications go through Foireann since 16 April 2024), plus the 2 external links (GAA safeguarding policy, Access NI guidance). Dates only where the document states one (May 2018, December 2020, 2019 edition, August 2019).
- `ClubDocument` (type label, size text) and `DocumentService` (sizes read from `public/` at build; `missingFiles()`). New page **/club/policies/**; the Club page and footer link to it instead of the old site. In the sitemap and e2e page list.
- Tests: 83 unit (every listed file exists; type and size labels). Answered without action: the Christmas advent site and the coaches' review hub (another member's Netlify sites) stay separate for now; GoDaddy `/m/` sign-ins are shop customer accounts that stay with GoDaddy (passwords can't be migrated).

### Product pages (2026-12-05)

Branch: `product-pages` (built on top of `c5-sitemap-og-images`).

- Checked the API first (read-only): products have `attributes` (e.g. Size, Menu, Attendance) with ordered `values`, and each SKU has `attributeValues` and its price. Example from a draft product: Dry Robe sizes 1-4/5-9/10-13 at £33, X Small/S-M/L-XL/2XL at £42.
- `Product` gains `slug` (the GoDaddy name), `options` (each choice with its values in store order and their price range), `pageUrl` (`/shop/<slug>/`), `optionPriceLabel()` (only when choices cost different amounts), and `description` that's blank when it only repeats the name. `GoDaddyCommerceShopProvider.options()` builds options from attributes + active SKUs (choices only on inactive SKUs are left out). `ShopService.productBySlug()`.
- **New page `/shop/<slug>/`** for every product on sale: title and price, photo only if approved, description, options as chips (with a price per choice when they differ), **"Buy on the club shop"** to the GoDaddy product page, "Choose your options and pay securely on the club's online store." The Shop list now links to these pages instead of straight to GoDaddy. Product pages are in the sitemap.
- The hourly shop check now also compares descriptions and options, so a new size or description change triggers a rebuild.
- Live: `/shop/g4mo-jersey/` shows Size 8–18, £34.20, Buy → GoDaddy.
- **Can our page pre-select the size on GoDaddy? No.** Checked on the live store (read-only, nothing added to a cart): choosing a size on the GoDaddy product page doesn't change its address, and sizes are stored under internal IDs; GoDaddy documents no link that opens a product with a size chosen. So sizes are shown as plain text ("Size: 8, 10, 12…", not buttons, so nothing looks clickable that isn't), and the button says **"Choose your size and buy"** (`Product.buyLabel`, `optionSummary`). Johny noticed the boxes looked selectable.
- **Then removed the size list** (Johny: the size is chosen on GoDaddy when buying). The page shows name, price, description, photo (if approved) and "Choose your size and buy". Options are still read from GoDaddy for that button; the hourly check compares option names only, so a new size doesn't trigger a rebuild.
- Tests: 79 unit (options mapping, per-choice price, slug lookup, change check on options, repeated descriptions), 187 e2e (product pages get the page, axe and link checks; journeys: list → product page → Buy link, price per choice).

### C5 finished: sitemap, share images, image and font fixes (2026-12-05)

Branch: `c5-sitemap-og-images`.

- **Sitemap and robots.txt:** `/sitemap.xml` from a `Sitemap` service fed by the same services as the pages (static pages, every team, every past season, every published story with its date; the thank-you and 404 pages left out). `/robots.txt` allows everything and points to the sitemap. It deliberately has no "Disallow" while the site is noindex (blocked crawlers can't see noindex).
- **Share images:** `ShareImageRenderer` (Satori + resvg, build time only) draws 1200×630 PNGs: navy, yellow sash, crest, Barlow Condensed headline that shrinks for long titles, no photos. `/og/news/<slug>.png` per story (headline + story type) and `/og/site.png` (club card) for other pages. `BaseLayout` now sets og:image (with size and alt), og:url, og:site_name, og:type (article for stories) and twitter:card summary_large_image.
- **Crest:** 109 KB master kept; sized copies used on pages (header 6.7 KB, footer 11 KB, home 31 KB, favicon 3.5 KB; checked by eye, no visible loss).
- **Sponsor logos:** real width/height recorded in `sponsors.json` and set on every logo (test checks they match the files).
- **Layout shift on Fixtures (0.164):** caused by web fonts arriving late. The two above-the-fold fonts are now preloaded.
- **Lighthouse (mobile, test data):** Home, Fixtures, Senior men: **performance 100, accessibility 100, best practices 100, layout shift 0** on all three (Fixtures was 93).
- Tests: 75 unit (new: sitemap, share images, sponsor sizes), 163 e2e (new `seo.spec.ts`). `npm run test:seo`.

### main fully protected (2026-12-05)

- Deploy keys were **disabled by the organisation's default policy**; Johny enabled them (org → Settings → Member privileges → Deploy keys) and added the **"Fixtures bot"** deploy key (read-write, this repo only) and the `SYNC_DEPLOY_KEY` secret. The key was generated on his PC; the public half was checked against GitHub's copy.
- Ruleset **"Protect main"** now enforces: no deletion, no force push, **pull request required** (0 approvals for now), **required checks** "Type check and unit tests" and "End-to-end and accessibility". Bypass: the deploy key (always, so the fixtures bot can commit) and repository admins (only through a pull request).
- Verified: a manual run of "Sync fixtures" checked out over SSH with the deploy key ([run 47521568511](https://github.com/St-Patricks-GAC-Lisburn/st-pats-website/actions/runs/47521568511)): no data changes, success. Its push path gets its first real use when fixtures change (2027 season, about 10 March).
- PRs #2 and #3 merged by Johny.

### Docs reorganised, test commands, roadmap, design, drafts (2026-12-05)

Branch: `docs-tests-roadmap`.

- **Form emails:** a Netlify notification now emails **every form submission** (contact, volunteer, family membership) to communications.lisburnstpatricks.antrim@gaa.ie (created with the Netlify CLI on Johny's go-ahead). Before this, submissions only appeared in Netlify's Forms list. Netlify may send a confirmation email to that inbox first.
- **Docs:** `UPDATING.md` moved to `docs/`; new `docs/README.md` index, `docs/DESIGN.md` (tokens, components, how to change the look), `docs/ROADMAP.md` (launch steps, next, later, including Johny's "website membership" idea alongside Foireann). Top-level files stay where tools expect them (README, AGENTS, CLAUDE, CONTRIBUTING).
- **README:** stack table (Astro + TypeScript, Netlify, GitHub, county sites, GoDaddy Commerce API, Vitest/Playwright/axe/Lighthouse; not Next.js), a Mermaid architecture diagram, and a short Testing section. **TESTING.md:** test levels and types, a feature-by-feature matrix (unit / e2e / API), commands.
- **Targeted test commands:** `test:unit`, `test:e2e`, `test:all`, `test:shop`, `test:fixtures`, `test:join`, `test:news`, `test:committee`, `test:pages`, `test:a11y`, `test:api`. CI is unchanged.
- **News drafts:** `draft: true` in a story's front matter hides it from lists, its page and the API without deleting it (`NewsService` and the story page; unit test).
- **Deploy key for the fixtures bot:** my attempt to create it was blocked by the safety checks (creating an access key is for Johny to do). `sync-fixtures.yml` now checks out with `secrets.SYNC_DEPLOY_KEY` when it exists (falls back to the normal token until then). Johny's steps are in the chat; after that, the ruleset gets "pull request required" and the two required checks, with the deploy key exempt.

## C5 quality: tests, CI and contributor docs (2026-12-04)

Branch: `ci-and-tests` (the first pull request on the club repo). Johny (an SDET) chose: required checks for unit, e2e and accessibility; Lighthouse and external links warn only; no visual regression; PRs with protected `main`; fixed test data.

- **CI** (`.github/workflows/ci.yml`, on every PR and push to `main`): **Type check and unit tests** (`astro check`, Vitest, production build) and **End-to-end and accessibility** (Playwright), both required; **Lighthouse (warning only)** with `continue-on-error`. Nightly **External links (warning only)** (`links.yml`).
- **Frozen test data:** `E2E_DATA=1` builds from `tests/e2e/data/` (fixtures and the 2024/2025 seasons as at 2026-12-04, date fixed at 2026-06-15) with a made-up shop (`tests/e2e/data/shop.json`, via the new `StaticShopProvider`). Same pages on every run.
- **Playwright** (`playwright.config.ts`, mobile 390×844 and desktop 1366×900): every page (200, one h1, title, no console errors, no sideways scroll, the 404 page), axe on every page, journeys (menu, fixtures filter and season switch, walkovers, previous seasons, family form cap and validation, form markup, shop sections and links, the home shop line), internal links, API shapes. **160 passed, 6 deliberately skipped** (size-specific).
- **axe found real issues, now fixed:** the header logo link's label didn't contain its visible text (every page); scrollable league tables weren't reachable by keyboard (now a focusable, named region); low contrast on news story-type labels (3.47:1 → new `--sky-text` #2a73b0, 5.0:1) and the big year headings on News (1.35:1 → `--quiet-large` #7a90a6, 3.3:1).
- **Lighthouse (mobile, test data):** Home 100 / Fixtures 93 / Senior men 100 for performance; 100 accessibility and best practices on all three. SEO 66 only because of `noindex`. Later improvements: unsized images, about 100 KB of image savings (sponsor logos), one layout shift on Fixtures.
- **External links (first run, 28 links):** 2 warnings: the Marsden Recovery sponsor site didn't respond, and O'Neills (shop page) returns 403 to automated checks. **Johny to check both in a browser.**
- **Docs for people and agents:** `AGENTS.md` (read by Codex and others), `CONTRIBUTING.md` (the PR flow), `docs/TESTING.md`, a PR template; `CLAUDE.md` and `README.md` point to them.

### Protecting main: partly done, one decision for Johny

- PR #1 on the club repo: all CI checks green on GitHub (Type check and unit tests: 68 passed; End-to-end and accessibility: 160 passed, 6 skipped; Lighthouse passed), plus a Netlify deploy preview (https://deploy-preview-1--stpatsgac.netlify.app). **Left open for Johny to review and merge.**
- **Ruleset "Protect main" (active now):** no deleting `main`, no force pushes.
- **Not yet active: "pull request required" and "required checks".** The fixtures sync (and the season archive) commits straight to `main` as the GitHub Actions bot. GitHub won't let the GitHub Actions app bypass a ruleset ("Actor GitHub Actions integration must be part of the ruleset source or owner organization"), so turning those rules on now would silently stop March's fixtures arriving.
- **Proposed fix (needs Johny's OK, since it creates an access key):** a **deploy key** with write access to this repo only (rulesets accept `DeployKey` as a bypass actor). The private half is stored as the repo secret `SYNC_DEPLOY_KEY`; the sync workflow checks out and pushes with it. Then the ruleset gets: pull request required (0 approvals for now; raise when more people contribute), required checks "Type check and unit tests" and "End-to-end and accessibility", and bypass for the deploy key (always) and repository admins (only via a pull request).

## Repository moved to the club's GitHub organisation (2026-12-04)

- The project now lives at **https://github.com/St-Patricks-GAC-Lisburn/st-pats-website** (public, organisation on GitHub's free plan; Johny is an owner). Johny chose this (option A) so `main` can be protected and PRs required, which GitHub only allows free on public repos (checked: the private repo returned "Upgrade to GitHub Pro or make this repository public").
- The public repo **starts from a single commit** of the code as of 2026-12-04. Before publishing, the git history was scanned: no `.env`, tokens or build hook URLs were ever committed. The two private sales figures (shop revenue in the brief, a week's order count in these notes) were removed, and a personal email that had been written into these notes was taken out.
- The original private repo **digiborg91/st-patricks-website** is kept as an archive with the full history (links to its Actions runs below only work for Johny).

## Session 2: 2026-12-04

### Shop: only what's on sale (Johny's questions 1–2): done

Branch: `shop-on-sale-only`

- Renamed "Shop and lotto" → **"Shop"**: page title, intro and the menu label. The home tile "Shop and tickets" is now "Shop".
- With live GoDaddy data, a category shows only if something in it is on sale; otherwise it's hidden. A `comingSoon` note in `shop.json` shows it greyed out instead. Camps: "Coming 2027: Easter and summer camps. Dates to be confirmed." (Johny's info). The lotto has `alwaysShow`. Order: on sale, then coming soon, then the lotto. If GoDaddy can't be read (no token or an outage), every category shows as a store link, as before.
- Each tile no longer has its own "See the full shop" button. One line under the grid ("Browse the whole club shop") replaces them. If nothing at all is on sale, a note points to Facebook and Instagram.
- The home page Shop tile now says what's on sale ("On sale now: club gear."), or a generic line without live data.
- `ShopProvider.live` (link-out false, Commerce true, Fallback true only while the API works); `ShopService.sections()` returns a `state` for each section, plus `onSaleNow()`.
- Today GoDaddy has 1 product on sale (G4MO Jersey); the End of Season Party has come off since 2026-11-19, and the local site picked that up on its own. The live Netlify site only updates on a deploy until `NETLIFY_BUILD_HOOK` is set.
- Tests: 38 passing (4 ShopService cases rewritten for the new rules). `astro check` 0 errors. /shop and / at 390px and 1366px: no sideways scroll. The sponsor marquee shows at 390px in today's screenshots, so the blank row noted in C1 was a screenshot-timing artefact.
- Johny's "sync with the main home page" question: handled both ways, since the shop and the home tile both follow GoDaddy now.

### Family registration form, option 1 (email + manual payment): done

Branch: `family-form`. Johny chose option 1 for now: the form sends the registration, and he replies with the price and payment details. Online payment (Stripe) is a later step, once the 2027 fees are set.

- Each family member has a **date of birth** (required, can't be in the future), so the registrar can identify them on Foireann.
- New `FamilyRegistration` domain class (`src/domain/Membership.ts`): `problems()` (missing names, missing or impossible dates such as 30 Feb, future dates), `ageInSeason()` (age on 31 Dec of the season, as GAA grades use), and `summary()`, the plain text sent in the `members` field. One line per member: name, date of birth, age, membership, price; then the subtotal, discount, cap and total, flagged "(example fees …)" while `pricesArePlaceholders` is true.
- The form checks before sending and shows a "Please check" list that updates as people fix things. The summary goes in a hidden `<textarea name="members">` so the line breaks reach the email.
- **Privacy note and a required consent tick box** (parent/guardian, or all members 18+), because the form collects children's dates of birth. It says the details go only to the registrar for Foireann, aren't published or shared, and are deleted from the form service once registered. **Johny to confirm the wording**, and to delete submissions after Foireann entry (step added to `UPDATING.md`).
- Intro text explains what happens next (the registrar emails the price and how to pay, then adds everyone to Foireann).
- `UPDATING.md`: new "Family registrations" section (reading the email, processing, deleting, where notifications go).
- Tests: 41 passing (3 new `FamilyRegistration` tests). Checked in Chrome at 390px with Playwright: a missing date of birth blocks sending with the right message, which clears once fixed; the summary text is right; no sideways scroll. Screenshot: `docs/screenshots/join-390.png`.

### GoDaddy dashboard review (read-only, via Claude in Chrome, 2026-12-04)

At Johny's request I looked around the new GoDaddy dashboard in his signed-in browser. Nothing was changed or clicked beyond navigation.

- **New layout:** the club's venture (Naomh Padraig GAC) → **Store** opens GoDaddy's new commerce hub (`spa.commerce.godaddy.com`): Dashboard, Orders, Transactions, Payouts, **Reports**, Catalog, Customers, **Pay Links**, Invoicing, Virtual Terminal, Online Store, Sales Channels, Settings.
- **The store is busy:** it was taking orders for the G4MO Jersey, several unfulfilled.
- **Payments:** under Settings → Payment Methods, the GoDaddy Payments application is **unfinished**, so the online store still takes cards through Stripe (as the brief says). Pay Links, Invoicing and ACH need GoDaddy Payments.
- **Sales Channels:** only the Online Store is in use. On offer: Sell In Person, the Airo AI Builder and eBay. **There's no embeddable "buy button" or headless-checkout channel.**
- **Pay Links** (not set up): a hosted, branded checkout page on `pay.naomh-padraig.com` (logo, image, text), shareable by link or QR code. It needs GoDaddy Payments; the page states **2.9% + £0.00 per transaction**, no monthly fee. *Interesting for the domain move:* it lives on a subdomain, which can keep pointing at GoDaddy after naomh-padraig.com itself moves to Netlify. To verify.
- **Reports → Product Sales Report** (interactive, filter/group/export), plus legacy "Product Sales", "Itemized Orders" and others. **This may already give the accountant sales by product by month, so C2 could be a documented export instead of a script.** To check with a date range and grouping.
- **The UX gap Johny raised:** the public store (`naomh-padraig.com/club-online-shop`) is the old Website Builder site: a plain white page, the old site's menu (Home, Join St Patricks, Latest News, About Us, Club Policies), and nothing of the new design. Shoppers leave our site for a page that looks unrelated.
- The G4MO Jersey's store image is a product shot of the jersey (no people). It's a candidate for `imageAllowlist` if Johny agrees.

### Shop runs itself from GoDaddy: done (GoDaddy and GitHub steps for Johny)

Branch: `shop-autonomous`. Goal (Johny): products are added in one place only, GoDaddy, and the website follows by itself.

- **GoDaddy categories drive the sections.** The API's `lists` are the store's categories (`name` slug + `label`, confirmed live: `club-holiday` / "Club Holiday"). `ShopCategoriser.place()`:
  1. A GoDaddy category matching a site category by id or name (`Events`, `Draws`, `Camps`, `Golf Day`, `Club Gear`, or a rule's `lists`) puts the product in that site section.
  2. Any other GoDaddy category (e.g. `G4MO`) becomes **its own section, automatically**, named as in GoDaddy (`store:<slug>`), listed A–Z after the site categories.
  3. No category: the name keywords, then "More from the club shop".
- **"Website photo OK" GoDaddy category** (`photoCategory` in `shop.json`) approves a product's photo for the site. It's never shown as a section. `imageAllowlist` still works too.
- Removed the expired lists (`juvenile-awards`, `club-dinner-dance`, `club-holiday`) from the events rule; Johny is deleting those categories in GoDaddy.
- **Hourly check instead of a blind daily rebuild:** `scripts/check-shop.ts` (`npm run shop:check`) builds the shop exactly as the site would (shared `src/lib/shop.ts` factory, also used by `services.ts`) and compares it with the live `/api/shop.json` using the new `ShopSnapshot` service (sections plus each product's name, price, link and photo). It triggers the Netlify build hook only when they differ. Safeguards:
  - if GoDaddy can't be read, it skips;
  - if the live site was built without store data, it rebuilds once and warns;
  - `--force` (the workflow's manual button) always rebuilds.
  Workflow `.github/workflows/rebuild-site.yml`, renamed **"Shop check and rebuild"**: hourly 07:23–22:23 UTC, so GitHub Actions minutes stay modest (about 16 short runs a day). It needs the secrets `GODADDY_PAT` + `NETLIFY_BUILD_HOOK`; the repo variable `SITE_URL` changes at launch.
- Ran `npm run shop:check` locally against the real store and the live site: "The live shop matches GoDaddy. No rebuild needed." (both show only the G4MO Jersey).
- GoDaddy Products list (read-only look): several products have no tell-tale name word ("Sponsor A Hole", "Tee Box Sponsor", "Dry Robe", "WIN A TRIP TO NEW YORK!"), which is why categories matter when they're re-published. GoDaddy also shows "Your online store has moved to new infrastructure" on that page.
- `UPDATING.md`: the shop section rewritten as the volunteer process (create in GoDaddy → category → "Website photo OK" if no people → visible → on the site within the hour); the launch step now includes `SITE_URL`.
- Tests: 47 passing (new: category matching, own sections for GoDaddy-only categories, the photo category, ShopSnapshot diffing). `astro check` 0 errors.

### Domains: correction from Johny (2026-12-04)

The brief says stpatricksgac.com is "unused for now". In fact **stpatricksgac.com redirects to naomh-padraig.com**. stpatsgac.com is the test domain for the new site (DNS not changed yet; B3 deferred). So no domain is genuinely spare. For the store's future address, a subdomain such as `shop.naomh-padraig.com` is the cleaner option; to be checked in GoDaddy's docs.

### Netlify CLI access (2026-12-04)

The Netlify CLI on Johny's PC was already logged in (his own Netlify account, "digiborg91's team"). Linked this folder to the **stpatsgac** project (id `7cd62247-1554-4317-a715-73c46403e67b`); `.netlify/` is git-ignored. I can now list deploys, form definitions and env var names (`GODADDY_PAT`, `NODE_VERSION`), and manage build hooks. All three forms are detected, and `family-membership` has the new `members` and `consent` fields.

### Walkovers, postponements and byes: done (the A3 display question)

Branch: `conceded-postponed`.

- `Fixture.state`: `played | conceded | postponed | bye | scheduled`, read from the county markers. **"(C)" sits next to the team that conceded.** Proved on the 2026 U16 ladies' league: our W9 L1 only adds up if both "(C)" games against bottom sides are wins for us. `concededBy` is `us`/`them`, and `outcome` counts a walkover as a win or loss. "(P)" means postponed (listed, never counted). No opponent or "TBC" means a bye (hidden). **"0-0 v 0-0" against a real opponent is a draw**: I first treated it as a placeholder, but the county's own tables count it as a draw (2018 ladies' Senior Division, 2024 ACMFL), so I dropped that rule.
- `FixtureService.results()` lists past postponed games too; `record()` counts only games with an outcome. `isUpcoming` includes future postponed games and excludes byes.
- `FixtureRow`: walkovers show the Won/Lost badge, a "Walkover" tag and "<team> conceded the game." (no invented scores); postponed games get "P–P" and a "Postponed" tag.
- **Data check, now a permanent test (`tests/fixtureStates.test.ts`):** for every club league table in every season (2013–2026), our P/W/D/L from the fixtures must equal the county table. **46 of 49 agree** (the old scores-only rule: 24). The 3 exceptions are gaps in the county's data, listed in `KNOWN_COUNTY_GAPS` with reasons: the 2026 U16 Div 2 table was reset to P0 when the league was revised; the 2018 men's Senior League table has 18 games but the listing 13; the 2025 girls' U14 League table has 12 but the listing 11.
- Example: Girls U14–U16 2026 record was P11 W10 L1; now **P13 W12 L1**, with the two walkover wins.
- Removed the dead "AGM 2026" link on the Club page (old site returns 404). Checked all 14 links to the old site: the other 13 return 200. **Launch note:** these links are built from `club.existingSite`; when the GoDaddy site moves to stpatricksgac.com, change `existingSite` (and `shop.storeUrl`) too.
- Tests: 68 passing.

### Committee page: done

Branch: `committee-and-girls-minor`. Johny: the new committee is set and listed at naomh-padraig.com/committee.

- I read the page in Johny's browser from a zoomed screenshot of the grid. **An automated text summary of the same page had every role shifted by one person** (e.g. Chris O'Neill as Chairman), so names and roles were checked by eye against the page, not taken from the summary.
- `src/data/committee.json` (as of 2026-12-04): Chairman Tony Ewing, Vice Chairman Martin McMullan, Secretary Chris O'Neill, Treasurer Emmett McGinley, PRO Johnathan French, Registrar *vacant*, Development Officer Sean Toal, Health & Well-Being Officer Martin McMullan, Coaching Officer Stephen Brannigan, Children's Officer Roisin McGarry (from 2026-12-05), Cultural Officer *TBC*; LGFA Chair Niamh Begley, LGFA Secretary Paul Holmes; LGFA Players' Rep Aisling Koenck, GAA Players' Rep Adam Patterson; members Peter Burns, Gerard Dixon. **Names and roles only, no contact details** (tested).
- `Committee` domain + `CommitteeService` (groups, "Vacant" / "To be confirmed", `openPosts()`). New page **/club/committee/** (grouped cards; a "Could you help?" line listing open posts, linking to Volunteer and Contact; "Last checked December 2026"). The Club page now links there instead of the old site. New `/api/committee.json`.
- Note: the brief calls Johny "PRO and temporary registrar"; the committee page lists PRO = Johnathan French and Registrar = vacant. Shown as the page has it.

### Girls U16–U18 (minor) team: done

- Johny confirmed the club has girls' minor teams in years with enough players. New team **`girls-u16-u18`** "Girls U16 – U18" (intro says so; coaches and training TBC like the others; order between U14–U16 and Senior Ladies).
- `CompetitionTeamMatcher`: ladies' minor (U18) → `girls-u16-u18` (tests updated). 2026 **Minor B Ladies Championship** added to `competitions.json`; the live sync now gives 114 matches (+2).
- Rebuilt 2023, 2024 and 2025 with `season:backfill --force` and compared before and after: **only the 23 ladies' minor matches were added** (2023: Minor League + Minor C Championship, 11; 2024: Minor League, 11; 2025: Minor B Championship, 1) plus 2 league tables; **0 other matches removed or changed** (the ACMFL move survived).
- The team page shows its 2026 results and previous seasons 2025, 2024, 2023.

### Season history: done (2013–2026 on the site)

Branch: `season-history`. Built from the plan below.

- **Archive:** past seasons in `src/data/seasons/<year>.json` (same shape as `fixtures.json`). `seasonToArchive()` (`SeasonArchive.ts`, tested) makes `npm run sync:fixtures` archive the old season automatically when `competitions.json` moves to a new one, **before** overwriting it, so March can't lose a year. `sync-fixtures.yml` now commits `src/data/seasons/` too (guarded for when the folder doesn't exist). The manual version is `npm run season:archive` (`--force` to replace).
- **`SeasonArchive` service** (wired in `services.ts` via `import.meta.glob`): seasons newest first, the live one, a team's past seasons, and season URLs that keep `?team=`.
- **Pages:** the Fixtures page body moved into `components/FixturesSeason.astro`. `/fixtures/` is the live season; **`/fixtures/<year>/`** (one static page per past season, "Results <year>") shows results and tables with no "Fixtures" section. A **Season** selector appears once there's more than one season, and switching keeps the team filter (checked in Chrome at 390px: 2026 Senior Ladies → 2025 Senior Ladies, 15 results, no overflow). Team pages get **"Previous seasons"** pill links to `/fixtures/<year>/?team=<slug>`.
- **Back-fill:** `npm run season:backfill -- <year> [--dry-run] [--force]` (`scripts/backfill-season.ts`) reads every club competition that season on antrim.gaa.ie and antrimlgfa.ie (one request each, 400 ms apart), keeps those with "Naomh Padraig Lisburn" (it also reports near-miss name spellings: none found in any year), files them with **`CompetitionTeamMatcher`** (age grade → team page, including U13/U15/U17, "Under 14C", "u14b", Minor and Féile; tested against all 19 hand-mapped 2026 competitions), and writes the season file.
- **Seasons back-filled 2026-12-04:** 2025 (73 matches, 6 tables), 2024 (79, 5), 2023 (87, 1), 2022 (46, 3), 2021 (55, 7), 2020 (34, 5), 2019 (40, 2), 2018 (35, 2), 2017 (47, 3), 2016 (19, 1), 2015 (20, 2), 2014 (12, 0), 2013 (5, 0). About 400 KB in total; 43 pages built. Senior men have every year back to 2013; Senior ladies back to 2017.
- ~~Left out (no team page): ladies' minor~~ → added with the new Girls U16–U18 team (see above).
- **For Johny to check:**
  - 2024 "ACMFL Div2b": moved from Senior men to **Boys U16–U18** (2026-12-04). Johny didn't know it. The evidence: the club's adult teams were in ACFL Div 2 and Res Div 2 that year, and 2024 has a U18 championship but no other U18 league, so "ACMFL" is most likely the Antrim County *Minor* Football League. This is an inference; the back-fill matcher now files ACMFL as minor too;
  - 2024 also lists "Ulster - 2023 Ulster Junior Football League Playoffs" (the county filed a 2023 competition under 2024);
  - 2024 boys "Feile C" (a one-day blitz, 11 May 2024, no scores) stays under U12–U14; Johny doesn't know either way.
  Each is a one-line fix in the season file if wrong.
- Tests: 58 passing (new: `seasons.test.ts`, `competitionTeamMatcher.test.ts`). `astro check` 0 errors. `UPDATING.md` (new "Past seasons" section; the March step mentions the automatic archive) and `README.md` updated.

### Idea logged: season history with a year selector (Johny, 2026-12-04)

Today `src/data/fixtures.json` holds one season. In March, when the 2027 competitions replace the 2026 ones and the sync runs, the 2026 results and tables disappear from the site (they'd only survive in git history). Johny wants every season kept, with a year selector on Fixtures (and he may supply older senior men data). Plan, not built yet:
1. **Archive per season:** `src/data/seasons/2026.json` (a frozen copy), with `fixtures.json` staying the live season. An `npm run season:archive` script, or the sync doing it automatically when the season in `competitions.json` changes, so March can't lose data.
2. **`FixtureService` loads every season**; pages `/fixtures/2026/` etc. are generated per season (real links that can be shared and found, not just a script-driven dropdown). A year selector on /fixtures links between them, and team pages get "Previous seasons".
3. **Older seasons from the county sites:** antrim.gaa.ie and antrimlgfa.ie both have a season selector going back to about 2013. The same search as in A3 (every club competition per season, looking for "Naomh Padraig Lisburn") can fetch real past results and tables, with no typing and no invented data.
4. **Johny's own records** (e.g. senior men before the county site, or friendlies) go in as `source: "manual"` from his data only.

### Research: where the GoDaddy store lives after the domain switch (2026-12-04)

Read-only research (GoDaddy Help Centre, read in Johny's browser; nothing changed in the account).

- **Confirmed (GoDaddy help 24748 and 40611):** a Websites + Marketing site connects to a GoDaddy domain in the same account via Website Builder → **Settings** → domain → **Manage** → **Change my domain** → pick the domain → **Save & Publish** (minutes, up to 72 h). There are three supported ways: buy a new domain, use a GoDaddy domain already owned, or use a non-GoDaddy domain.
- **Not confirmed:** connecting the site to a **subdomain** (`shop.naomh-padraig.com`). GoDaddy's own pages don't mention it; a third-party summary claims "a sub-domain can't be used". Treat it as **unsupported** unless GoDaddy support confirms.
- **Recommended plan (supported by the docs):** at launch, move the GoDaddy Website Builder site (and its store) to **stpatricksgac.com**, which the club owns and which currently only redirects to naomh-padraig.com. Then point naomh-padraig.com (and later stpatsgac.com) at Netlify, and change `shop.storeUrl` in `club.json` to `https://stpatricksgac.com/club-online-shop`. All buy links update themselves; checkout, Stripe, orders and GoDaddy reports carry on. Trim that GoDaddy site's menu to the shop and restyle it in club colours.
- **To check before doing it:** ask GoDaddy support (chat) (1) whether a subdomain is possible after all, since `shop.` would read better; (2) that changing the site's domain doesn't affect the Stripe connection, existing orders or reports. Then test one real purchase on the new address before switching naomh-padraig.com.
- **Order of launch steps:** the W+M plan renews **28 Feb 2027** (needed for this plan); store moved and tested on its new address → only then naomh-padraig.com DNS → Netlify.

## Session 1: 2026-11-19

### C1. GoDaddy Commerce API shop: done (two steps for Johny)

Branch: `c1-commerce-shop`

**Research (read-only, nothing in the GoDaddy account or store changed).** The public docs give the endpoint, auth and scopes, but not the field names. With Johny's read-only token:
- `GET /v1/commerce/stores/{id}` → 200: store ACTIVE, GBP. Rate limits are large (catalog: 200,000 per window).
- **GraphQL introspection is disabled** ("INTROSPECTION_DISABLED"). I found the field names from the API's own "Did you mean …?" validation errors. A field only counted as real once a query using it succeeded. **Confirmed fields:**
  - `SKUGroup`: `id name label status type description htmlDescription priceRange{min max} lists{edges{node{name}}} mediaObjects{edges{node{url type position}}} channels references skus`
  - `SKU.prices{edges{node{value{value currencyCode}}}}`
- **Prices are in pence** (`priceRange.min = 3420` → £34.20). `name` is the URL slug and `label` the display name.
- **Product page URL:** `https://naomh-padraig.com/club-online-shop/ols/products/<name>`. Checked live: the active products return 200 with the right title and price; a DRAFT product returns 404.
- The store has **41 products: 2 ACTIVE, 39 DRAFT** (off-season). Only 4 are in GoDaddy "lists", so lists can't drive the categories.

**Built:**
- `GoDaddyCommerceClient` (provider): catalog GraphQL with `Authorization` + `x-store-id`, cursor pagination, one wait-and-retry on 429 using `RateLimit-Reset`, and error messages that never include the token.
- `GoDaddyCommerceShopProvider`: lists only ACTIVE products and links each to its store page. Prices come from `priceRange`; descriptions are converted to plain text.
- `FallbackShopProvider`: fetches once per build. If the API fails it logs `[shop] … failed, using link-out` and uses `LinkOutShopProvider`, so **the build never fails**.
- `ShopCategoriser` (service): GoDaddy list names first, then whole-word keywords from `shop.json` → `rules`; anything else goes to "More from the club shop". `ShopService.sections()` groups the products. `Product` (domain) handles the price label ("£34.20", "From £10.00") and the summary.
- `services.ts` uses the Commerce API when `GODADDY_PAT` is set (`.env` or Netlify env); otherwise link-out. The store id now lives in `club.json` (`shop.storeId`, not secret); `GODADDY_STORE_ID` overrides it.
- `/shop`: each category tile lists its live products (name, price, link to buy on GoDaddy), with "See the full shop" below; empty categories keep "Shop …". New `/api/shop.json`.
- **Safeguarding: product images are off by default.** Some store images are WhatsApp photos (e.g. summer camp), which may show players. Only products listed in `shop.json` → `imageAllowlist` (empty) show their image.
- `.github/workflows/rebuild-site.yml`: a daily Netlify rebuild (and a manual button), so store changes appear without a code push. It does nothing until the `NETLIFY_BUILD_HOOK` secret exists.
- `npm run screenshots` (`scripts/screenshots.ts`, Playwright on the installed Chrome): full-page shots at 390 and 1366 into `docs/screenshots/`, and it fails if a page scrolls sideways. Added `@playwright/test` as a dev dependency (C5 needs it too).
- Docs: `UPDATING.md` "Shop and lotto" rewritten (how products appear, categories, the image allowlist, the yearly token renewal). `README.md` updated.

**Checked:**
- 35 tests passing (11 new in `tests/shop.test.ts`); `astro check` 0 errors.
- Build with the real token: `source: godaddy-commerce`. "U10 & U12 Girls End of Season Party £10.00" → Events and tickets; "G4MO Jersey £34.20" → Club gear.
- Build with a bad token: succeeds, logs `HTTP 401`, falls back to link-out.
- Scanned all 125 built files for the token: not found.
- `/shop` at 390px and 1366px: no sideways scroll. Screenshots in `docs/screenshots/shop-390.png` and `shop-1366.png`.

**Found for C5:** on the 390px home and shop screenshots, the sponsor marquee row is blank (fine at 1366px). It may be a screenshot timing artefact or a real mobile bug; to check in C5.

### B4. Form email notifications: code done, Johny to set up in Netlify

Branch: `b4-form-notifications`

- From Netlify's docs ("Form submission notifications", fetched 2026-11-19): emails come from `formresponses@netlify.com`; a hidden `subject` field sets the subject line; a field named `email` sets the Reply-to.
- Added subject lines: "Website message (contact form)", "New volunteer offer from the website", "Family membership enquiry from the website".
- Renamed the family membership form's `contact-email` field to `email`, so its emails can be replied to directly too. The contact and volunteer forms already used `email`. Submissions made before this change show the old field name in Netlify.
- `UPDATING.md`: new "Form emails" section on where submissions go and how to change who receives them.
- The notification itself is a Netlify setting, so Johny sets it up (see the checklist).

### B5. Fixture sync GitHub Action: done

Branch: `b5-sync-workflow`

- **Fixed: a commit and rebuild every 4 hours.** A new `FixturesFileBuilder` service (`src/services/FixturesFileBuilder.ts`) keeps the previous `generatedAt` when fixtures and tables are unchanged. The file is then byte-identical, the workflow sees no diff and doesn't commit, so Netlify doesn't rebuild.
- **Fixed (found while reading the script): one failed competition wiped that team's data.** If a single county page errored, the sync wrote the file without that competition, and the Action committed it. Now a competition that errors, *or* suddenly returns no matches when it had some last time, keeps its previous data, and a warning names it. If *every* competition fails, the file isn't written and the job fails, as before.
- Sync output now says "No data changes; file left as it was" or "Wrote".
- **Workflow:**
  - `concurrency` group, so two syncs never overlap;
  - `git pull --rebase` before `git push`, so a content push during a sync doesn't make the bot's push fail;
  - `actions/checkout` and `actions/setup-node` moved from v4 to **v7**, the current majors (checked on GitHub). The v4 run warned "Node.js 20 is deprecated". I read the v5–v7 breaking changes and none affect this workflow (it sets `cache: npm` explicitly).
- **Permissions:** the workflow asks for `contents: write` and `issues: write`. The repo default for the Actions token is "read", which is fine because the workflow's own `permissions:` block applies, so no settings change is needed.
- **Triggered by hand twice** (`gh workflow run`):
  - [run 44606810110](https://github.com/digiborg91/st-patricks-website/actions/runs/44606810110), on v4: success; all 19 competitions fetched; "No data changes"; no commit; alert step skipped.
  - [run 44607078755](https://github.com/digiborg91/st-patricks-website/actions/runs/44607078755), on v7: success, no warnings.
- **Not yet exercised:** the commit/push and the "open an issue" steps. They only run when the county data changes, which won't happen until fixtures appear (March 2027). The first real change will test the write permissions. If that run fails, the log will show it, and GitHub emails Johny about failed runs by default.
- Tests: `tests/fixturesFileBuilder.test.ts` (4 new; 24 in total, all passing). I also simulated a missing county page offline: the Ladies Senior League kept its 12 matches and a warning was printed.
- Side note: plain `npx tsc --noEmit` stops on a deprecation error for `baseUrl` in `tsconfig.json` (TypeScript 6). `astro check` and the build are unaffected. Worth a small cleanup later.

### B6. noindex while on the test domain: done (done before B3's DNS change)

Branch: `b6-noindex`

- **One setting:** `src/data/site.json` → `"allowSearchIndexing": false`.
- A new `SearchIndexing` domain class (`src/domain/SearchIndexing.ts`) reads it, and the service container (`src/lib/services.ts`) exposes it as `searchIndexing`. It drives:
  - `<meta name="robots" content="noindex, nofollow">` on every page via `BaseLayout.astro`, including the 404 page;
  - an `X-Robots-Tag: noindex, nofollow` header on **every** response (pages, JSON API, images). A small build hook in `astro.config.mjs` writes it to `dist/_headers`.
- **This differs from the brief:** the brief asks for the header in `netlify.toml`, but that file can't read a setting, so launch would need two edits that could get out of step. `netlify.toml` now has a comment pointing to the setting instead.
- I checked both values: `false` builds with the meta tag on every page and `dist/_headers`; `true` builds with neither.
- Tests: `tests/searchIndexing.test.ts` (2 new; 20 in total, all passing). `astro check` 0 errors.
- `UPDATING.md`: new "Search engines (turn on at launch)" section: flip the setting and change `site` in `astro.config.mjs` to the final domain.
- **Note for C5 (robots.txt):** while noindex is on, robots.txt must *not* `Disallow` pages. Crawlers that are blocked never see the noindex, and Google can still list blocked URLs.

### B3. stpatsgac.com → Netlify: records prepared, **deferred to the end** (Johny's call, 2026-11-19)

Johny wants the website finished before any DNS change. Until then the test site is https://stpatsgac.netlify.app. Do B3 last, after section C. The records below are re-checked against Netlify's docs and the live DNS at that point, because either may change.


Branch: `b3-dns`. **Only stpatsgac.com changes. naomh-padraig.com's DNS isn't touched.**

Source: Netlify docs, "Configure external DNS for a custom domain" (fetched 2026-11-19). If the provider supports ALIAS/ANAME/flattening, they recommend an ALIAS record for the apex pointing at `apex-loadbalancer.netlify.com`. Otherwise they recommend an `A` record pointing at `75.2.60.5`. For `www` they recommend a `CNAME` to `<project>.netlify.app`. GoDaddy DNS has no ALIAS record type, so the apex uses the A record.

Current public records (dns.google, 2026-11-19), from the unused free GoDaddy site:

| Type | Name | Value | Action |
| --- | --- | --- | --- |
| A | @ | 13.248.243.5 | **delete** |
| A | @ | 76.223.105.230 | **delete** |
| CNAME | www | @ (stpatsgac.com) | **edit** value → `stpatsgac.netlify.app` |
| NS | @ | ns47/ns48.domaincontrol.com | keep (DNS stays at GoDaddy) |

New records:

| Type | Name | Value | TTL |
| --- | --- | --- | --- |
| A | @ | 75.2.60.5 | 1 hour |
| CNAME | www | stpatsgac.netlify.app | 1 hour |

There are no MX, TXT or CAA records on stpatsgac.com, so no email or other service is affected. Netlify issues the Let's Encrypt certificate automatically once DNS resolves to it (status under Domain management → HTTPS).

### B2. Netlify: site live at https://stpatsgac.netlify.app/

Branch: `b2-netlify`

- Johny created the Netlify project from the GitHub repo. It builds `main` using `netlify.toml`.
- Checked the deployed site: all 30 pages return 200 (Netlify 301-redirects `/page` to `/page/`, which is normal); unknown URLs return 404; `/api/fixtures.json` serves all 112 fixtures.
- All three forms (`contact`, `volunteer`, `family-membership`) have `data-netlify="true"`, a hidden `form-name` and a `company` honeypot.
- Changed the form `action` from `/thanks` to `/thanks/`, so a submitted form lands on the thank-you page directly instead of going through Netlify's trailing-slash redirect.
- The first deploy still had `data-netlify` in the served HTML, so form detection wasn't on yet. Johny enabled it and redeployed without cache. Netlify now rewrites all three forms (the markers are stripped), so **form detection is working**.

### B1. Push to GitHub: done

Branch: `b1-github`

- Checked https://github.com/digiborg91/st-patricks-website first: **private and empty**, so nothing was overwritten.
- Added it as `origin` and pushed `main`, which GitHub now shows as the default branch, plus `a1-verify-windows`, `a2-live-sync` and `a3-antrim-lgfa` for review. Work branches are pushed from now on.
- The repo is private, which suits it: `docs/CLAUDE_CODE_BRIEF.md` contains shop revenue figures and store ids. Keep it private, or remove those figures before ever making it public.

### Goal for the off-season (from Johny, 2026-11-19)

The 2026 season has finished. The aim is to have the site built and ready for the 2027 fixtures in March. I checked that the site already handles the gap: Home, Fixtures and team pages say "The 2026 season is over. 2027 fixtures are released by the county in March" and show the 2026 results and tables. Remaining March task (in `UPDATING.md`): add the 2027 competition ids and remove the 2026 ones.

### A3. Ladies' and girls' competitions on antrimlgfa.ie: done (one decision open)

Branch: `a3-antrim-lgfa`

- antrimlgfa.ie shows inter-county competitions by default. With `comptype=club&season=2026` it lists 24 club competitions. I fetched each one and searched it.
- The club is listed as **"Naomh Padraig Lisburn"**, the same as on antrim.gaa.ie, in **7** competitions. "Naomh Pádraig Dromainn Tí" (Ulster Minor Club Championship) is a different club and is excluded.
- **The parser works unchanged.** The layout is the same (`.fixrow`, `.fixlink[data-uniqueid]`, `table.leaguetable` with the same 10 columns), so no separate parser class was needed. LGFA pages put every division of a league on one page (the Senior League has 8 tables, the U16 league 4), and the existing "keep only the club's group" logic picks the right one, including when it isn't the first table. On LGFA the `results` and `upcomingfixtures` pages list the same matches.
- Added 6 competitions to `src/data/competitions.json` (`provider: "antrim-lgfa"`):

  | LGFA name | Our name | teamSlug | Matches | Table |
  | --- | --- | --- | --- | --- |
  | Senior League | Ladies Senior League | senior-ladies | 12 | yes (3rd, 27 pts) |
  | Junior B Championship | Ladies Junior B Championship | senior-ladies | 2 | no |
  | u16 league 2026 | U16 Ladies League | girls-u14-u16 | 11 | yes (1st, 27 pts) |
  | u16 C Championship | U16 C Ladies Championship | girls-u14-u16 | 3 | no |
  | u14b league 2026 | U14 B Ladies League | girls-u12-u14 | 13 | yes (10th, 12 pts) |
  | u14 B championship | U14 B Ladies Championship | girls-u12-u14 | 2 | no |

  The age mapping follows the boys' entries (a U16 competition goes to the U14–U16 page).
- **Not added: "Minor B championship"** (U18 ladies, 2 matches in Oct 2026). There's no girls U16–U18 team in `teams.json`, so it has no page to go on. This is Johny's decision (see below). Its saved page is already in `tests/fixtures-html/db98ff19-….html`.
- Saved trimmed extracts of the 7 LGFA pages in `tests/fixtures-html/`. Each keeps every league table, the club's match rows and 3 other clubs' rows, so the tests prove the club filter works (5–31 KB each instead of up to 855 KB).
- New tests (18 in total, all passing):
  - `parser.test.ts`: LGFA Senior League gives 12 club matches and the right table out of 8; U16 league finds the club's table when it's the 4th group.
  - `competitions.test.ts`: every `teamSlug` exists in `teams.json`, providers are known, and no competition is listed twice.
- `fixtures.json` now holds **112 matches and 10 tables** (was 69 and 7). The live sync and the offline sync give identical output.
- `UPDATING.md`: on antrimlgfa.ie, choose **Club** first; the age → teamSlug mapping for girls' competitions.
- `npm run build` OK, `astro check` 0 errors. The Senior Ladies, Girls U14–U16 and Girls U12–U14 pages now show results and league tables.

### Found during A3: display decision for Johny

Results only list matches with a readable score. **Byes** (`--- v ---`, no opponent), **conceded games** (`(C)` in the score slot) and **postponed games** (`(P)`) aren't shown anywhere once their date has passed. That's 14 rows in the GAA data and 2 in the new LGFA data, for example the U16 ladies' walkover against Laochra Loch Lao on 4 Aug. A conceded game counts as a win or loss for us, so it probably should appear, for example "Won (conceded)". This is a domain change (Fixture/GaaScore), so I haven't made it without asking.

### Branch rename

On Johny's go-ahead, renamed the local `master` branch to `main` to match the brief. All merges now go to `main`.

### A2. Live sync against antrim.gaa.ie: done

Branch: `a2-live-sync`

- Ran `npm run sync:fixtures` live (2026-11-19): all 13 competitions fetched with no failures, giving 69 matches and 7 tables.
- `FixtureChangeDetector` reported **no changes**.
- Compared the live output field by field with the committed `src/data/fixtures.json`: **identical apart from `generatedAt`**, so the league tables match as well. I didn't commit the timestamp-only change.

### A1. Verify on this machine (Windows 10, Node 24.21.0, npm 11.19.0): done

Branch: `a1-verify-windows`

| Check | Result |
| --- | --- |
| `npm install` | OK: 296 packages, 0 vulnerabilities |
| `npm test` | 13/13 tests pass (3 files) |
| `npx astro check` | 0 errors, 0 warnings, 0 hints (66 files) |
| `npm run build` | OK: 30 pages (15 team pages) |
| `npm run dev` | Every page returns 200 (Home, Fixtures, a team page, Join, Shop, News, Club, Sponsors, Contact, Volunteer, Thanks, `/api/index.json`, `/api/fixtures.json`, `/api/teams/senior-men.json`); unknown URL returns 404 |
| `npm run sync:fixtures -- --offline tests/fixtures-html` | Same 13 competitions, 69 matches and 7 tables; "No fixture changes since last sync" |

Nothing broke on Windows. Script paths already use `path.join` and `import.meta.dirname`. Changes made:
- Added `.gitattributes` (`* text=auto eol=lf`, images binary). This keeps LF line endings on every OS, so Windows checkouts match the Linux GitHub Action and the saved county HTML test pages. Renormalising changed no files, because the repo was already all LF.
- Added `fixture-changes.txt` to `.gitignore`. Every sync writes this file, so it showed up as untracked.

Notes:
- npm 11.19 printed `install-scripts ... esbuild@0.28.2 (postinstall) not yet covered by allowScripts`. This is harmless: esbuild's platform binary comes from its optional dependency, and the build, dev server and tsx all work.
- Port 4321 was already in use by another program on this PC (it answers `{"error":"not found"}`), so `npm run dev` moved to http://localhost:4322. If `UPDATING.md` says 4321 and you see a blank error page, check the port Astro prints.

### Found for later items

- **B5 (sync workflow) bug:** `generatedAt` in `src/data/fixtures.json` changes on every sync, even when no fixture changed. The workflow commits whenever `git diff --quiet src/data/fixtures.json` sees a difference, so it would commit and trigger a Netlify rebuild every 4 hours (about 180 a month). That's noisy history and uses Netlify build minutes. **Fixed in B5.**

### Contradicts the brief

- The brief says to merge to **`main`**, but the local repo's only branch was **`master`**. A1 was merged into `master`, which has since been renamed to `main` (see "Branch rename" above).

### Needs Johny

- [x] PR #1 reviewed and merged (2026-12-05).
- [x] Fixtures bot deploy key created; `main` fully protected (2026-12-05).
- [x] External links: Marsden URL corrected; O'Neills works in a browser (2026-12-05).
- [ ] Later, for handover: consider a club-owned Netlify team and transfer the project into it.

- [ ] Shop: in GoDaddy (Store → Categories) delete Club Holiday, Club Dinner Dance and Juvenile Awards; create Events, Draws, Camps, Golf Day, Club Gear, G4MO and Website photo OK; put G4MO Jersey in G4MO (and Website photo OK if he's happy its photo shows).
- [x] Shop: Netlify build hook "shop check" (branch main) created via the Netlify CLI, and GitHub secrets `NETLIFY_BUILD_HOOK` + `GODADDY_PAT` set with `gh` (values piped, never printed), on Johny's go-ahead, 2026-12-04. Test run [47345473875](https://github.com/digiborg91/st-patricks-website/actions/runs/47345473875) succeeded → Netlify deploy "Shop check: manual run" ready.
- [x] NETLIFY_BUILD_HOOK for the daily shop refresh (superseded by the hourly check above).

- [x] Form emails: all form submissions go to the comms address (2026-12-05). Click Netlify's confirmation email in that inbox if one arrives.
- [ ] Family form: confirm the privacy note wording on the Join page.
- [ ] Idea logged: member login. Recommendation: start with a Brevo newsletter signup (no login, no data stored by us); revisit logins with a concrete use case alongside the club-platform comparison.

- [x] C1: read-only GoDaddy token created and in `.env` (2026-11-19).
- [x] C1: `GODADDY_PAT` added in Netlify and redeployed (2026-11-19). Verified: live `/api/shop.json` source `godaddy-commerce`; /shop lists both on-sale products; both product links return 200 on the GoDaddy store.
- [ ] C1: create a Netlify build hook and save its URL as the GitHub secret `NETLIFY_BUILD_HOOK`, for the daily shop refresh.
- [ ] C1: say which products (if any) may show their GoDaddy image (`imageAllowlist` in `shop.json`). Default is none.
- [ ] Calendar reminder: GoDaddy token expires about 2027-11-19; renew per UPDATING.md.

- [ ] B3 (last): change the stpatsgac.com DNS records in GoDaddy once the site is finished.

- [x] Rename `master` to `main` before pushing to GitHub: approved and done.
- [x] Ladies' minor: Girls U16 – U18 team page added (2026-12-04).
- [ ] B4: add the email notifications in Netlify (Forms → Submission notifications), then send one test message through each form.
- [x] Conceded and postponed games shown (2026-12-04): walkovers count as wins or losses; postponed games listed.
