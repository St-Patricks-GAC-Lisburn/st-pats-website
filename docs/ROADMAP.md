# Roadmap

Plans and ideas, not commitments. Done work and decisions are in `PROGRESS.md`. This file is public: no money figures or personal details.

## Before launch on naomh-padraig.com (target March 2027)
- [ ] **Shop address after the switch** (decide before the GoDaddy renewal on 28 Feb 2027): move the GoDaddy site and store to stpatricksgac.com, change `shop.storeUrl` and `existingSite` in `src/data/club.json`, test a real purchase. See PROGRESS, "where the GoDaddy store lives".
- [ ] **stpatsgac.com → Netlify** (DNS records prepared, step B3).
- [ ] **2027 fixtures** (county releases about 10 March): add the competitions (`docs/UPDATING.md`); 2026 archives itself.
- [ ] **Launch:** turn off `noindex`, set `site` and the `SITE_URL` variable to naomh-padraig.com, point naomh-padraig.com at Netlify.
- [ ] Real 2027 membership fees from the committee (`src/data/membership.json`).
- [ ] Move the remaining old-site pages into this site before launch (they still link to naomh-padraig.com): wellbeing hub and its sub-pages, safeguarding, coaching materials, cardiac screening.
- [ ] Ask the committee for current versions of older policies (e.g. Positive Behaviour and Anti-Bullying, May 2018), as PDFs.

## Next
- Accountant's report: check GoDaddy's Product Sales Report (Reports) gives sales by product by month; document it, or script it (C2).
- Collect opponents' crests for match-day posters (`npm run graphics -- logos` lists them).
- **Facebook posts as Latest news.** Show the club's sport and club posts on the home page and the news page, not personal ones such as death notices. Reading the club's own Page needs a Meta app and a Page access token from a Page admin (read-only, `pages_read_engagement`); the site would read the posts at build time (and on the scheduled rebuild), so nothing loads from Facebook in visitors' browsers. Choosing posts, safest first: (1) **opt in**: only posts with a tag such as #news or #stpats; (2) opt out: hide posts with words such as RIP, condolences, funeral, passed away, sympathy, plus a hide list of post IDs in a data file for anything missed. Recommendation: opt in, so nothing sensitive appears by mistake. The Facebook "Page plugin" embed can't filter posts, so it doesn't fit.
- **Post the graphics automatically** instead of downloading and posting by hand. Facebook and Instagram: Meta Graph API (the club's Instagram must be a Business account linked to the Facebook Page; a Meta app with posting permission, which may need Meta's review; Instagram needs each image at a public URL, so the site would host them). X: its API allows posting, with a monthly limit on the free tier. Plan: a scheduled GitHub Action makes the week's graphics on Monday and queues them for a person to approve before posting. A no-code step first: schedule the downloaded images in Meta Business Suite.
- Installable app (PWA): home-screen icon, offline fixtures. Preferred over reviving the old Expo app.
- News: more types and team tagging like a sports news site; `draft: true` hides a story.

## Later

- **Player stats** (scorers, appearances) per team and season. Needs a source: the county sites only publish team scores, so stats would be entered by the club (e.g. a form or spreadsheet per game) or from Foireann if it ever offers an export. Mind privacy for under-18s: club-only or first names, and only with parental consent.
- **Website membership / sign-up.** Playing membership is paid on Foireann at the start of the year, so a website account would be a separate "supporter" or "club member" account (news, lotto, events), not a replacement for Foireann. Needs a login provider, a database and a privacy policy.
- **Online payments for family membership** (Stripe), once fees are final.
- **Our own shop (decision due Feb 2028; the shop stays on GoDaddy until then).** Outline: Stripe Checkout for payments (cards never touch our site) → a Stripe webhook to a Netlify Function records each order → Supabase holds orders, products, stock and member logins (row-level security: customers see their own orders, admins see all) → admin pages for all purchases, by month and product, with CSV export for the accountant → Resend for order emails. Free tiers fit a club shop (Supabase pauses free projects after a week of no activity); Stripe charges per sale. Several weeks to build; the club then owns refunds, stock and customer data. A lighter step first: Stripe Payment Links and Stripe's own reports.
- **Fundraisers** such as Last Man Standing: entries through the shop now; a full feature (picks, leaderboard) needs login. Check NI rules on lotteries and prizes first.
- **Live scoring** from the pitch-side, with a real-time database.
- **Online lotto** (a club platform such as Clubforce or ClubZap may cover this, plus membership and payments).
- **Newsletter sign-up** with Brevo (already used for club email).
- Club-owned Netlify team, for handover.
