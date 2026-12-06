# Roadmap

Plans and ideas, not commitments. Done work and decisions are in `PROGRESS.md`. This file is public: no money figures or personal details.

## Before launch on naomh-padraig.com (target March 2027)
- [ ] **Shop address after the switch** (decide before the GoDaddy renewal on 28 Feb 2027): move the GoDaddy site and store to stpatricksgac.com, change `shop.storeUrl` and `existingSite` in `src/data/club.json`, test a real purchase. See PROGRESS, "where the GoDaddy store lives". **Simpler alternative:** launch the new site on **stpatsgac.com** and leave GoDaddy on naomh-padraig.com, so the shop, checkout and Email Marketing carry on untouched (the GoDaddy site would be trimmed to the shop and point visitors to the new site). The trade-off: the club's best-known address stays on GoDaddy.
- [ ] **stpatsgac.com → Netlify** (DNS records prepared, step B3).
- [ ] **2027 fixtures** (county releases about 10 March): add the competitions (`docs/UPDATING.md`); 2026 archives itself.
- [ ] **Launch:** turn off `noindex`, set `site` and the `SITE_URL` variable to naomh-padraig.com, point naomh-padraig.com at Netlify.
- [ ] Real 2027 membership fees from the committee (`src/data/membership.json`).
- [ ] Ask the committee for current versions of older policies (e.g. Positive Behaviour and Anti-Bullying, May 2018), as PDFs.

## Next
- Opponents' crests: one still missing (Black Mountain Gaels); `npm run graphics -- logos` lists them.
- **More from the drone photos:** a labelled ground guide (pitches, car park, clubhouse, entrance) for away teams and new parents; a pitchside-boards photo on Sponsors; a darkened aerial behind the posters.
- **News photos:** approved photos uploaded to stories as a tap-to-enlarge grid (thumbnails lazy-loaded).
- **Result graphic** in the match-day poster style (big "FULL TIME", scores on the split bar).
- **County draw:** a story when the 2027 Club & County Draw launches; maybe a permanent "County draw" card in Get involved.
- **Newsletter sign-up on the website.** The club now emails members through GoDaddy Email Marketing (100,000 emails a month in the club's GoDaddy plan; how-to in `docs/UPDATING.md`, "Club newsletter"). GoDaddy offers no sign-up form code or connection for other websites, so: a "Get the club newsletter" form on the site (Netlify Forms, with a consent tick, like the contact form) → sign-ups arrive by email and in Netlify → the PRO uploads them to GoDaddy (**Customers → Add Contacts → Upload**) every week or two. Netlify can export sign-ups as a CSV. Fully automatic only if GoDaddy ever offers a connection.
- **Weekly club email, put together by the site.** Every Monday: last week's results and news, this week's fixtures. The site already has all of it (`/api/results.json`, `/api/fixtures/upcoming.json`, `/api/news.json`, and the "Games this week" graphic). A command or a private page would lay it out ready to paste into the GoDaddy template, so the PRO only checks and sends. GoDaddy has no way for the site to send the campaign itself, so the send stays a person's click.
- **Facebook posts as Latest news.** Show the club's sport and club posts on the home page and the news page, not personal ones such as death notices. Reading the club's own Page needs a Meta app and a Page access token from a Page admin (read-only, `pages_read_engagement`); the site would read the posts at build time (and on the scheduled rebuild), so nothing loads from Facebook in visitors' browsers. Choosing posts, safest first: (1) **opt in**: only posts with a tag such as #news or #stpats; (2) opt out: hide posts with words such as RIP, condolences, funeral, passed away, sympathy, plus a hide list of post IDs in a data file for anything missed. Recommendation: opt in, so nothing sensitive appears by mistake. The Facebook "Page plugin" embed can't filter posts, so it doesn't fit.
- **Post the graphics automatically** instead of downloading and posting by hand. Facebook and Instagram: Meta Graph API (the club's Instagram must be a Business account linked to the Facebook Page; a Meta app with posting permission, which may need Meta's review; Instagram needs each image at a public URL, so the site would host them). X: its API allows posting, with a monthly limit on the free tier. Plan: a scheduled GitHub Action makes the week's graphics on Monday and queues them for a person to approve before posting. A no-code step first: schedule the downloaded images in Meta Business Suite.
- Installable app (PWA): home-screen icon, offline fixtures. Preferred over reviving the old Expo app.
- News: more types and team tagging like a sports news site; `draft: true` hides a story.

## Later

- **Player stats** (scorers, appearances) per team and season. Needs a source: the county sites only publish team scores, so stats would be entered by the club (e.g. a form or spreadsheet per game) or from Foireann if it ever offers an export. Mind privacy for under-18s: club-only or first names, and only with parental consent.
- **Member login.** Playing membership is paid on Foireann at the start of the year, so a website account would be a separate "supporter" or "club member" account (shop orders, lotto, fundraisers, news preferences), not a second membership register. It would tie together the own shop, fundraisers and online lotto below. Needs a login service, an online database and a privacy policy.
  - **Database and logins, free at the club's size** (a few hundred members; check current prices before choosing):

    | Option | Cost | Catch |
    | --- | --- | --- |
    | Supabase (free plan) | Free: database, logins and admin screens in one | Pauses a project after about a week with no use; someone has to restore it in the Supabase dashboard. Its paid plan removes that. A scheduled ping from our GitHub Actions could keep it awake, but check Supabase's fair-use terms first |
    | Neon (Postgres) + Better Auth or Auth.js on Netlify Functions | Free: Neon sleeps when idle and wakes by itself on the next request | More to build: login pages, password reset emails (Resend, free tier) |
    | Firebase (Auth + Firestore), free plan | Free, no pausing | Google's system, not SQL; awkward for sales reports |
    | Clerk (logins) + Neon (data) | Free tiers cover the club easily; ready-made login screens | Two services to manage |

  - **Recommendation:** Supabase free if the club wants the quickest start (it's what the PRO knows), with the pause handled; or Neon + Better Auth for nothing that ever needs a volunteer to restart it. Move to a paid plan only if the own shop needs backups and support.
  - **Ground rules:** accounts for adults (parents manage their children; no under-18 accounts without parental consent); a privacy policy before launch; Foireann stays the official register.
- **Online payments for family membership** (Stripe), once fees are final.
- **Our own shop (decision due Feb 2028; the shop stays on GoDaddy until then).** Outline: Stripe Checkout for payments (cards never touch our site) → a Stripe webhook to a Netlify Function records each order → Supabase holds orders, products, stock and member logins (row-level security: customers see their own orders, admins see all) → admin pages for all purchases, by month and product, with CSV export for the accountant → Resend for order emails. Free tiers fit a club shop (Supabase pauses free projects after a week of no activity); Stripe charges per sale. Several weeks to build; the club then owns refunds, stock and customer data. A lighter step first: Stripe Payment Links and Stripe's own reports.
- **Fundraisers** such as Last Man Standing: entries through the shop now; a full feature (picks, leaderboard) needs login. Check NI rules on lotteries and prizes first.
- **Live scoring** from the pitch-side, with a real-time database.
- **Online lotto** (a club platform such as Clubforce or ClubZap may cover this, plus membership and payments).
- Club-owned Netlify team, for handover.
