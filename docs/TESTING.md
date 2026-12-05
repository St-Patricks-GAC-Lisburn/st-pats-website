# Testing

Three layers, all run by `.github/workflows/ci.yml` on every pull request.

| Layer | Tool | Where | Blocks merging? |
| --- | --- | --- | --- |
| Types | `astro check` | whole project | Yes ("Type check and unit tests") |
| Unit and data | Vitest | `tests/*.test.ts` | Yes ("Type check and unit tests") |
| End-to-end and accessibility | Playwright + axe-core | `tests/e2e/*.spec.ts` | Yes ("End-to-end and accessibility") |
| Performance | Lighthouse CI | `lighthouserc.json` | No: warns below 90 |
| Links to other websites | `scripts/check-external-links.ts` | nightly, `links.yml` | No: warnings in the run summary |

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
| Fixtures and results | Parser, walkover/postponed/bye rules, records, overrides, change detection, sync file builder, league tables vs results | Team filter, season switch keeps team, walkover display, previous-season links | `/api/fixtures.json` (state on every fixture) and all season endpoints |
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
- **Parser tests** use real pages saved from antrim.gaa.ie and antrimlgfa.ie (`tests/fixtures-html/`).
- **Data test** (`tests/fixtureStates.test.ts`): for every club league table in every season, the record worked out from our fixtures must equal the county's table. Known gaps in the county's own data are listed in `KNOWN_COUNTY_GAPS` with reasons. If a new season breaks this, check the county data before changing the rules.

## End-to-end tests (`npm run test:e2e`)
- Playwright builds the site with **`E2E_DATA=1`**: fixtures and past seasons from `tests/e2e/data/` (a frozen snapshot), the date fixed at 15 June 2026 (`E2E_NOW`), and the shop from `tests/e2e/data/shop.json` (made-up products covering every rule). So every run sees exactly the same pages and the tests can expect exact results. Live data (`src/data/`) never affects them.
- Two projects: **mobile** (390×844, touch) and **desktop** (1366×900).
- `pages.spec.ts`: every page returns 200, has one `h1` and a title, no console errors, no sideways scroll; unknown URLs return the 404 page.
- `a11y.spec.ts`: axe-core (WCAG 2.1 A and AA) on every page; serious or critical issues fail.
- `journeys.spec.ts`: mobile menu, fixtures team filter and season switch, walkover display, previous-season links, family form (cap, validation, summary), form markup for Netlify, shop sections and product links.
- `links.spec.ts`: every internal link resolves.
- `api.spec.ts`: the JSON endpoints answer with JSON in the documented shape.
- `seo.spec.ts`: the sitemap lists every page (except the thank-you page), robots.txt blocks nothing, news stories have their own share image and other pages the club card.
- Locally, tests use your installed Chrome (no download). In CI, Playwright's Chromium is installed. On failure, CI keeps the HTML report as an artifact (`playwright-report`).

**Updating the test data:** copy a newer `src/data/fixtures.json` or season file into `tests/e2e/data/`, run `npm run test:e2e`, and fix the expectations that changed on purpose. Keep the shop fixture covering every rule (site category, GoDaddy-only category, keyword match, "other", photo approved and not).

## Lighthouse
`lighthouserc.json`: Home, Fixtures and the senior men's page, on mobile settings, built with the test data. Results (2026-12-05, after crest resizing, sponsor logo sizes and font preloading): performance, accessibility and best practices 100 on all three pages; layout shift 0. SEO shows 66 only because the test site is deliberately `noindex`.

## Adding tests
- New logic → a unit test next to the others in `tests/`.
- New page → add it to `tests/e2e/pages.ts`; it then gets the page, accessibility and link checks automatically.
- New user journey → `tests/e2e/journeys.spec.ts`, using roles and visible text where possible.
