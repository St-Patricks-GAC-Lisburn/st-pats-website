# Testing

Three layers, all run by `.github/workflows/ci.yml` on every pull request.

| Layer | Tool | Where | Blocks merging? |
| --- | --- | --- | --- |
| Types | `astro check` | whole project | Yes ("Type check and unit tests") |
| Unit and data | Vitest | `tests/unit/`, `tests/data/` | Yes ("Type check and unit tests") |
| End-to-end, accessibility and API | Playwright + axe-core | `tests/e2e/specs/` | Yes ("End-to-end and accessibility") |
| Performance | Lighthouse CI | `lighthouserc.json` | No: warns below 90 |
| Links to other websites | `scripts/check-external-links.ts` | nightly, `links.yml` | No: warnings in the run summary |

## Layout

```
tests/
  unit/              Vitest: domain and service logic (no network, no browser)
  data/              Vitest: content and contract checks
    county-pages/    saved antrim.gaa.ie / antrimlgfa.ie pages for the parser tests
  e2e/               Playwright against the built site (frozen test data)
    specs/           the tests: what is checked, in plain steps, no selectors
    pages/           page objects: one class per page (BasePage + HomePage, FixturesPage, …)
    components/      parts used on many pages (SiteHeader, FixtureRow, NetlifyForm)
    api/             SiteApi: the JSON endpoints, sitemap and robots.txt
    fixtures.ts      gives specs their page objects; exports test, expect, desktopOnly()
    routes.ts        every page the site builds (page, accessibility, link, sitemap checks)
    data/            frozen fixtures, seasons and shop used by the e2e build
```

**Page Object Model.** Specs never use selectors. They ask `fixtures.ts` for the page objects they need and call their methods:

```ts
import { expect, test } from '../fixtures';

test('the team filter shows only that team', async ({ fixturesPage }) => {
  await fixturesPage.open();
  await fixturesPage.showTeam('senior-ladies');
  expect(new Set(await fixturesPage.visibleResultTeams())).toEqual(new Set(['senior-ladies']));
});
```

- `BasePage` holds what every page has: `open()`, `header`, `heading`, share-image tags, `sidewaysScroll()`, `watchForErrors()`, `internalLinkPaths()`, `accessibilityProblems()` (axe). Each page class extends it and adds its own locators (as getters) and actions (as methods). `page` stays public for assertions that wait, such as `toHaveURL`.
- Components wrap parts that appear on many pages; a page returns them (`homePage.firstUpcomingGame()` gives a `FixtureRow`).
- `SiteApi` does the same for HTTP: specs call `api.fixtures()` or `api.sitemapPaths()`, not raw URLs.
- If the markup changes, fix the selector once in the page object; the specs stay the same.

## Test levels and types

| Level | Type | Count | Speed | Isolation |
| --- | --- | --- | --- | --- |
| Unit | Functional, pure logic (domain classes, services; network replaced by fakes) | ~45 | < 1 s | No network, no browser |
| Data / contract | Parser against saved county pages; our results vs every county league table; competition mapping vs hand-mapped 2026 data | ~20 | < 1 s | Saved HTML and committed JSON |
| End-to-end (UI) | Functional user journeys in a real browser, phone and desktop | ~45 × 2 sizes | ~40 s | Built site with frozen test data |
| Accessibility | WCAG 2.1 A/AA via axe | 1 per page × 2 sizes | in e2e | Built site |
| API | HTTP: status, content type, response shape | 3 | in e2e | Built site |
| Non-functional | Performance, best practices (Lighthouse) | 3 pages | ~1 min | CI only, warning |
| Monitoring | External links (nightly) | all links | ~1 min | Live sites, warning |

Not tested: GoDaddy's checkout and Netlify Forms delivery (third-party services; checked by hand after setup).

## What is tested, by feature

| Feature | Unit / data | End-to-end | API |
| --- | --- | --- | --- |
| Fixtures and results | Team filter groups and reserves rule (`teamFilter.test.ts`), parser, walkover/postponed/bye rules, records, overrides, change detection, sync file builder, league tables vs results | "Select team" dropdown (label, men then ladies, seniors first), Senior Reserves separate from Senior Men (results and tables), team filter, season switch keeps team, walkover display, previous-season links | `/api/fixtures.json` (state on every fixture) and all season endpoints |
| Seasons | Archive rule, season archive, competition → team mapping | `/fixtures/<year>/` pages | – |
| Shop | GoDaddy client (headers, paging, 429, errors), provider (on sale only, photos, options in store order with prices), fallback, categories, sections, product by slug, change check (incl. options) | Sections and order, coming soon, list links to product pages, product page (options, price per choice, Buy link to GoDaddy), approved photo only, home "on sale" line | `/api/shop.json` shape |
| Membership / join | Discount, £350 cap, registration checks, date of birth, email summary | Cap shown, form blocks missing date of birth, summary text, Netlify form markup | `/api/membership.json` |
| Committee | Vacant/TBC, open posts, no contact details | Page renders (pages + axe) | `/api/committee.json` shape, no emails |
| News | Draft stories hidden, newest first | Story pages render | `/api/news.json` |
| Every page | – | 200, one h1, title, no console errors, no sideways scroll, 404 page, internal links | `/api/index.json` lists every endpoint |
| Search indexing | noindex on/off; sitemap and robots.txt | Sitemap covers every page; robots blocks nothing | – |
| Share images | Renderer draws 1200×630 PNG; long headlines shrink | Story and default share images served | – |
| Sponsors | Logo sizes match the files | Pages + axe | `/api/sponsors.json` |
| Social graphics | Opponent logo matching and initials; week planning (Mon–Sun, all teams, pages); results incl. walkovers; structured fixture changes; every template renders at feed and story size | – | – |

## Commands

| Command | Runs |
| --- | --- |
| `npm run test:unit` (= `npm test`) | All unit and data tests |
| `npm run test:e2e` | All Playwright tests (builds the site with test data first) |
| `npm run test:all` | Both |
| `npm run test:shop` / `test:fixtures` / `test:join` | One feature: its unit tests, then its e2e tests |
| `npm run test:news` / `test:committee` / `test:graphics` | One feature's unit tests |
| `npm run test:pages` / `test:a11y` / `test:api` / `test:seo` | Every page / accessibility / API |
| `npx playwright test --project=mobile` | Phone size only |

## Unit and data tests (`npm test`)
- Domain and services: scores, walkovers and postponements, the family discount and cap, family registration checks, committee, shop categorising and change detection, the GoDaddy client (headers, paging, rate limits, errors that never include the token), season archiving, competition-to-team mapping.
- **Unit tests** (`tests/unit/`): committee, competition matching, fixtures, sync file builder, graphics, membership, news, search indexing, seasons, share images, shop, sitemap.
- **Data and contract tests** (`tests/data/`): content files are valid (competitions, documents, sponsors, wellbeing); **parser tests** use real pages saved from antrim.gaa.ie and antrimlgfa.ie (`tests/data/county-pages/`).
- **League tables test** (`tests/data/fixtureStates.test.ts`): for every club league table in every season, the record worked out from our fixtures must equal the county's table. Known gaps in the county's own data are listed in `KNOWN_COUNTY_GAPS` with reasons. If a new season breaks this, check the county data before changing the rules.

## End-to-end tests (`npm run test:e2e`)
- Playwright builds the site with **`E2E_DATA=1`**: fixtures and past seasons from `tests/e2e/data/` (a frozen snapshot), the date fixed at 15 June 2026 (`E2E_NOW`), and the shop from `tests/e2e/data/shop.json` (made-up products covering every rule). So every run sees exactly the same pages and the tests can expect exact results. Live data (`src/data/`) never affects them.
- Two projects: **mobile** (390×844, touch) and **desktop** (1366×900).
Specs in `tests/e2e/specs/`:
- `pages.spec.ts`: every page returns 200, has one `h1` and a title, no console errors, no sideways scroll; unknown URLs return the 404 page.
- `accessibility.spec.ts`: axe-core (WCAG 2.1 A and AA) on every page; serious or critical issues fail.
- `navigation.spec.ts`: mobile menu, desktop menu.
- `fixtures.spec.ts`: team filter and season switch, walkover display, previous-season links, upcoming games with both crests and home/away.
- `membership.spec.ts`: family form (cap, validation, summary), form markup for Netlify.
- `shop.spec.ts`: shop sections and order, product links and pages, approved photos only.
- `links.spec.ts`: every internal link resolves.
- `api.spec.ts` (**API tests**, no browser): the JSON endpoints answer with JSON in the documented shape.
- `seo.spec.ts`: the sitemap lists every page (except the thank-you page), robots.txt blocks nothing, news stories have their own share image and other pages the club card.
- Locally, tests use your installed Chrome (no download). In CI, Playwright's Chromium is installed. On failure, CI keeps the HTML report as an artifact (`playwright-report`).

**Updating the test data:** copy a newer `src/data/fixtures.json` or season file into `tests/e2e/data/`, run `npm run test:e2e`, and fix the expectations that changed on purpose. Keep the shop fixture covering every rule (site category, GoDaddy-only category, keyword match, "other", photo approved and not).

## Member login tests (local Supabase)

Member login (docs/plans/member-login.md) needs a real login service, so it has its own tests that run against a local Supabase in Docker. The normal `npm run test:e2e` doesn't need Docker and skips them.

| Command | What |
| --- | --- |
| `npx supabase start` | Start the local Supabase first (Docker Desktop must be running) |
| `npm run test:db` | Database rules (pgTAP, `supabase/tests/database`): own profile only, can't become admin, delete removes only your own login |
| `npm run test:e2e:auth` | Browser tests (`tests/e2e/auth`, config `playwright.auth.config.ts`): ask for a link, read it from the local mail viewer (`tests/e2e/api/Mailbox.ts`), sign in, details, change name, sign out, delete, a used link, accessibility, phone width |

The **club shop** (docs/plans/club-shop.md) is tested the same way: `supabase/tests/database/club_shop.test.sql` and `shop_admins.test.sql` (prices and stock in the database, sold out, sales closed, ticket details, guest and member orders, who sees which orders, refunds, admins, pictures), `tests/unit/clubShop.test.ts` (basket, checkout checks, reports, CSV), and `tests/e2e/auth/shop.spec.ts` (buying as a guest, receipts, orders joining an account, the admin screens, accessibility). Shop tests make their own products and accounts through `tests/e2e/api/LocalSupabase.ts` (local service key, never used by the site) and remove them afterwards.

**Refunds** (whole order or part) and the two copies of every email: `supabase/tests/database/shop_refunds.test.sql`, `tests/unit/clubShop.test.ts` ("part refunds") and `tests/e2e/auth/refunds.spec.ts` (reads both copies and the raw message from the local mail viewer).

The **shop audit** tests (`tests/e2e/auth/audit/`: products and admin, checkout and money, emails, reports and CSV; `tests/unit/audit-reports.test.ts`: 600 generated orders; `supabase/tests/database/shop_receipt_fixes.test.sql`) came from a four-part audit in December 2026. They run with the other shop tests (`npm run test:e2e:auth`). To run several Playwright runs at once, build once, start `npx astro preview --port 4400` and use a config without `webServer`, each run with its own `--output` folder.

Test addresses are `@example.com` with a unique `+tag` per test, so runs never clash and nothing is delivered. The unit tests (`tests/unit/memberLogin.test.ts`) use `FakeAuthProvider` and need nothing running.

## Lighthouse
`lighthouserc.json`: Home, Fixtures and the senior men's page, on mobile settings, built with the test data. Results (2026-12-05, after crest resizing, sponsor logo sizes and font preloading): performance, accessibility and best practices 100 on all three pages; layout shift 0. SEO shows 66 only because the test site is deliberately `noindex`.

## Adding tests
- New logic → a unit test in `tests/unit/`; a new content file → a check in `tests/data/`.
- New page → add it to `tests/e2e/routes.ts`; it then gets the page, accessibility, link and sitemap checks automatically.
- New user journey → a spec in `tests/e2e/specs/` (one file per feature). Put selectors and actions in a page object in `tests/e2e/pages/` (or a component), register new page objects in `fixtures.ts`, and prefer roles and visible text for locators.
- New endpoint → a method on `SiteApi` and a check in `api.spec.ts`.
