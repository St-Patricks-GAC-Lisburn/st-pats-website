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
- Social graphics generator: weekly fixtures, results, fixture changes, volunteers wanted (C3/C4).
- Installable app (PWA): home-screen icon, offline fixtures. Preferred over reviving the old Expo app.
- News: more types and team tagging like a sports news site; `draft: true` hides a story.

## Later
- **Website membership / sign-up.** Playing membership is paid on Foireann at the start of the year, so a website account would be a separate "supporter" or "club member" account (news, lotto, events), not a replacement for Foireann. Needs a login provider, a database and a privacy policy.
- **Online payments for family membership** (Stripe), once fees are final.
- **Fundraisers** such as Last Man Standing: entries through the shop now; a full feature (picks, leaderboard) needs login. Check NI rules on lotteries and prizes first.
- **Live scoring** from the pitch-side, with a real-time database.
- **Online lotto** (a club platform such as Clubforce or ClubZap may cover this, plus membership and payments).
- **Newsletter sign-up** with Brevo (already used for club email).
- Club-owned Netlify team, for handover.
