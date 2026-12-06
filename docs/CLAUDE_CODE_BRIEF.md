# Brief for Claude Code: St Pats Lisburn GAC website

> **History.** This is the original brief from November 2026, kept as it was. Where it differs from `AGENTS.md`, `README.md` or the files in `docs/`, those are current (for example the player photo rule, test folders and where images live).

You are continuing a project planned and started in a separate Claude chat. This file contains everything decided in that chat. Read it in full, then `README.md`, `UPDATING.md` and `CLAUDE.md`, before changing anything.

At the end of each work session, write what you did to `docs/PROGRESS.md` (see "Reporting back"). The PRO will hand that file and the git history back to the planning chat for review.

---

## 1. The club and the people

- **Club:** Naomh Pádraig GAC (St Patrick's GAC), Lisburn. Founded 1965. Grounds: Kirkwoods Road, Lisburn, Co Antrim BT28 3RR. Tagline: "One Club, One Community". Listed on county fixture sites as **"Naomh Padraig Lisburn"** (second teams: "Naomh Padraig Lisburn II").
- **Owner of this project:** Johny, the club PRO and temporary registrar. He's a software developer and test engineer (TypeScript, APIs, automation), so technical detail is fine. He signs off the site himself.
- **PR team:** Johny and Stephen now; one or two more joining (one for LGFA/ladies, one for match-day graphics).
- **Handover matters:** whoever takes over after Johny must be able to update the site by following `UPDATING.md`, or by pointing an AI agent at it.

## 2. Where things stand

### Current live site (do not touch)
- **naomh-padraig.com:** GoDaddy Website Builder on the "Websites + Marketing Ecommerce" plan. £388.66/yr incl. VAT, renews **28 Feb 2027**.
- Its **online shop is the club's main fundraising tool**: (sales figures are kept privately by the committee). It sells events and tickets, draws and raffles, summer camps, golf day entries and sponsorships, end-of-season parties, the dinner dance and gear. Payments go through **Stripe (connected)**. The accountant works from his own spreadsheet using order exports.
- Many pages on the old site (Membership, Team Details, About) are **empty**. The wellbeing, safeguarding, policies, committee, AGM, coaching materials and cardiac screening pages still have content, and the new site links to them for now.
- **DNS for naomh-padraig.com** holds the website record plus Brevo email-sending records (`brevo1._domainkey`, `brevo2._domainkey`, a `brevo-code` TXT and `_dmarc`). There are no MX records. **Do not change this domain's DNS.** It switches only when the committee approves, around March 2027.

### Domains (all in one GoDaddy account; the club renews them as usual)
- naomh-padraig.com: live site.
- **stpatsgac.com: the dev/test domain for the new site.** It currently has an unused free GoDaddy site.
- stpatricksgac.com: unused for now. All three point at the final site eventually.

### New site (this repo)
Astro 7 + TypeScript, static output, mobile-first, object-oriented. Already built and committed:
- `src/domain`: model classes (Team, Fixture, GaaScore, LeagueTable, Story, Sponsor, ClubName, FamilyMembershipCalculator).
- `src/providers`: CountySiteFixtureProvider and CountyFixturePageParser for antrim.gaa.ie (antrimlgfa.ie uses the same layout, untested), plus ShopProvider (link-out to the GoDaddy store, and an unimplemented GoDaddyCommerceShopProvider stub).
- `src/services`: FixtureService, FixtureOverrideApplier, FixtureChangeDetector, TeamService, NewsService, SponsorService, MembershipService, ShopService.
- `src/lib/services.ts`: the service container. Pages and API endpoints get data only through it.
- `src/pages/api/*.json.ts`: 10 static JSON endpoints, listed at `/api/index.json`.
- **Pages:** Home, Teams (15 team pages), Fixtures & results (with team filter), News archive and story pages, Join (family membership calculator), Shop & lotto, Club, Sponsors, Contact, Volunteer, Thanks, 404.
- **Data:** real 2026 fixtures and tables (69 matches, 7 tables, 13 competitions) in `src/data/fixtures.json`, generated offline from saved pages in `tests/fixtures-html/`. Ten sponsor logos are in `public/sponsors/`, the crest is `public/images/crest.png`, and the O'Neills jersey image is `public/images/club-jersey.jpg` (this is club gear, **not** a sponsor).
- **Tests:** 13 vitest tests covering the parser, fixtures, overrides, change detection and family pricing. `astro check` is clean.
- **GitHub repo:** https://github.com/digiborg91/st-patricks-website (created by Johny, nothing pushed yet).
- **Not yet done:** `npm install` on Windows; a live sync against the county site; pushing to GitHub; Netlify; DNS.

## 3. Decisions and rules (keep to these)

- **Design:** navy `#063450`, club yellow `#ffcf51`, crest sky blue `#3d8fd1`, mist `#eef3f8`, text `#0b2236`. Barlow Condensed for headings and scores, Inter for body text. The one bold element is the hero (faint Gaelic pitch markings, a yellow sash, the crest) plus scoreboard-style scores; everything else stays quiet.
  - Avoid: all-caps eyebrow labels, arrows appended to buttons, identical shadowed cards, scattered entrance animations.
  - The only continuous motion is the sponsor marquee, which scrolls right to left, pauses on hover and stops for reduced motion.
- **Mobile first.** Most visitors come from Facebook and Instagram on phones. Check every page at 390px: no horizontal overflow, 44px+ tap targets.
- **Code:** object-oriented, with services and API endpoints. New logic goes in `domain/` or `services/` classes with tests, not in page templates. Data reaches pages only through `src/lib/services.ts`.
- **Safeguarding:** **no photos of players on the website.** *(Changed 5 December 2026 by the PRO: player photos are allowed when already on the club's Facebook with parents' permission, with the PRO's approval each time. See AGENTS.md.)* Team congratulations with photos stay on Instagram and Facebook. Coach names only; never personal phone numbers or emails (the contact form passes messages on).
- **No invented facts.** Never make up results, names, prices, dates or quotes. If something is unknown, show a clear "to be confirmed" state.
  - Membership fees in `src/data/membership.json` are **example placeholders** (`pricesArePlaceholders: true`). Real 2027 fees come from the committee next year.
  - Training times and coaches are not known yet.
- **Club rules:**
  - The family discount is 20% off for 2+ members, and no family pays over £350. Foireann can't apply this, so the registrar enters families into Foireann by hand.
  - Summer camps are a separate paid fundraiser that members pay for too.
  - The lotto is manual today (standing orders and a bingo machine); online entry is "coming soon".
- **The shop stays on GoDaddy** (option A, the hybrid). The new site shows products, and GoDaddy keeps the catalogue, checkout, Stripe and order reports. Building our own Stripe shop is a later decision (Feb 2028).
- **Budget:** about £200/yr for PR tools. Hosting must be free (Netlify free tier, GitHub free).
- **Out of scope for now:** lotto automation, AI direct-message replies and triage, live streaming (a later "Watch live" page, using the club's Panasonic HC-X1600 streaming to YouTube), Irish-language content.

## 4. What to build now, in order

Work on a git branch per item, commit as you go with tests passing, and merge to `main` when the item is done.

### A. Verify on this machine
1. `npm install`, `npm test`, `npx astro check`, `npm run build`, then `npm run dev`. Fix anything that breaks on Windows (paths, line endings).
2. Run `npm run sync:fixtures` **live** against antrim.gaa.ie. Confirm it reproduces the 2026 data (13 competitions) and that `FixtureChangeDetector` reports no changes.
3. Check **antrimlgfa.ie/fixtures**:
   - Find the ladies' and girls' competitions the club entered in 2026 (search each competition for "Naomh Padraig Lisburn"; the club name may differ slightly there).
   - Confirm the parser works on its pages. If the layout differs, write a separate parser class behind the same `FixtureProvider` interface, with saved HTML test fixtures and tests.
   - Add those competitions to `competitions.json` with the right `teamSlug`s (girls-*, senior-ladies).

### B. GitHub, Netlify and stpatsgac.com
Johny does the account steps. You prepare everything and give him exact click-by-click instructions.
1. The GitHub repo already exists: **https://github.com/digiborg91/st-patricks-website** (under Johny's account). Add it as `origin` and push `main` and any branches (`git remote add origin https://github.com/digiborg91/st-patricks-website.git`, then `git push -u origin main`). If the repo isn't empty, check what's there and ask Johny before merging or overwriting anything. Push work branches there too, so the planning chat can review them.
2. Connect the repo to a new **Netlify** site. The build settings are already in `netlify.toml`. Enable form detection.
3. Point **stpatsgac.com** at Netlify:
   - Look up Netlify's current recommended records in their docs; don't rely on memory.
   - Give Johny the exact records to set in GoDaddy DNS for **stpatsgac.com only**, and tell him which existing records to remove (the GoDaddy Website Builder ones).
   - Add `www.stpatsgac.com` and the HTTPS certificate.
4. Set up Netlify Forms email notifications for the `contact`, `volunteer` and `family-membership` forms (instructions for Johny).
5. Make sure the GitHub Action `.github/workflows/sync-fixtures.yml` has the permissions it needs, then trigger it once by hand.
6. Add `noindex` (meta tag plus `X-Robots-Tag` header in `netlify.toml`) while the site is on stpatsgac.com, so it doesn't compete with the live site in Google. Control it with one setting so it's easy to remove at launch.

### C. Features
1. **GoDaddy Commerce API shop:**
   - Read GoDaddy's developer docs for the Commerce API (launched Aug 2026) and implement `GoDaddyCommerceShopProvider`: read-only products and categories for the club's store, with product links that go to the GoDaddy checkout.
   - Credentials come from environment variables (`GODADDY_PAT` / client credentials, `GODADDY_STORE_ID`). They are used only at build time and **never committed**.
   - Fall back to `LinkOutShopProvider` when no credentials are set, so the build never fails.
   - Show live products grouped by category on `/shop`.
   - Document the setup in `UPDATING.md`.
   - Known IDs from the GoDaddy dashboard: store id `b55c08d8-c39a-4031-a57a-a1a10d6ff5e6`, venture id `1a40202f-390b-4915-b415-c5eeb9140f87`. The store's public URL is https://naomh-padraig.com/club-online-shop.
2. **Accountant report script:** `npm run report:sales -- --from 2026-01-01 --to 2026-12-31` uses the Commerce API orders data to write a CSV of sales by product by month (product, month, quantity, gross). Run it locally with credentials; never publish it on the site. If the API can't provide this, say so in PROGRESS.md and explain how to export from the GoDaddy dashboard instead.
3. **Social graphics generator:**
   - A script (or build step) that produces club-branded PNG graphics from the fixtures API data:
     - "Fixtures this week" (Monday post, all teams)
     - "Result" (one match)
     - "Fixture change"
   - Sizes: 1080×1350 for Instagram and Facebook, 1080×1920 for stories.
   - Use the crest, navy and yellow, and Barlow Condensed. No player photos.
   - Output to a git-ignored folder. A `GraphicRenderer` class with a template per graphic type, plus tests.
4. **Volunteer drive graphic:** the same generator, producing a weekly "Volunteers wanted" story graphic that lists the areas (match-day stewards and gate, lotto, coaching, PR, grounds and cleaning, events).
5. **Quality:**
   - Add Playwright end-to-end tests: each page at 390px and 1366px, no horizontal overflow, mobile menu opens, fixtures team filter works, family calculator caps at £350.
   - Add a sitemap and robots.txt. Generate per-story Open Graph images (crest and headline on navy).
   - Run Lighthouse on Home, Fixtures and a team page, and fix anything under 90 for performance and accessibility on mobile.
6. **Fixture-change alert:** the GitHub Action already opens an issue on changes. Make sure the issue is readable (team, opponent, old → new). Document how Johny gets notified (GitHub notifications or email).

### Ask Johny first before
- Changing any DNS, or anything in the GoDaddy account or store.
- Creating paid services or accounts.
- Deleting files or branches, or force-pushing.
- Adding real content he hasn't given you (fees, training times, coach names, stories).

## 5. Useful facts

- **County fixtures URL pattern:** `https://antrim.gaa.ie/fixtures?comptype=club&displayoption=results|upcomingfixtures&compid=<id>&season=<year>`. League tables are `table.leaguetable` (sometimes split across two tables; the parser joins them). Matches are `.fixrow`, with `data-uniqueid` on `.fixlink`.
- **2027 fixtures are released by the county in March.** Until then team pages show 2026 results and tables, and "fixtures released in March".
- **Social links:**
  - facebook.com/stpatricksgac
  - instagram.com/naomhpadraig
  - x.com/StPatricksGAC
  - youtube.com/@StPatricksGAA (unlisted match-review videos; don't embed)
- **Planning document** with the full plan, timeline and decisions: https://claude.ai/artifact/GwJjgB5qQeYjKmnsY295Pn

## 6. Reporting back

Keep `docs/PROGRESS.md` up to date, newest session first:
- What was built, as a list per item (A1, B3, C2…), with the branch or commit.
- Test and Lighthouse results.
- Anything blocked or needing Johny (account steps, credentials, decisions), as a checklist.
- Anything you found that contradicts this brief.
- Screenshots of new pages at 390px and 1366px in `docs/screenshots/` (git-ignored if large).

When stuck on an external service (GoDaddy API access, Netlify, DNS), don't guess. Write down exactly what you tried and what's needed, and move to the next item.
