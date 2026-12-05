# Testing

Three layers, all run by `.github/workflows/ci.yml` on every pull request.

| Layer | Tool | Where | Blocks merging? |
| --- | --- | --- | --- |
| Types | `astro check` | whole project | Yes ("Type check and unit tests") |
| Unit and data | Vitest | `tests/*.test.ts` | Yes ("Type check and unit tests") |
| End-to-end and accessibility | Playwright + axe-core | `tests/e2e/*.spec.ts` | Yes ("End-to-end and accessibility") |
| Performance | Lighthouse CI | `lighthouserc.json` | No: warns below 90 |
| Links to other websites | `scripts/check-external-links.ts` | nightly, `links.yml` | No: warnings in the run summary |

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
- Locally, tests use your installed Chrome (no download). In CI, Playwright's Chromium is installed. On failure, CI keeps the HTML report as an artifact (`playwright-report`).

**Updating the test data:** copy a newer `src/data/fixtures.json` or season file into `tests/e2e/data/`, run `npm run test:e2e`, and fix the expectations that changed on purpose. Keep the shop fixture covering every rule (site category, GoDaddy-only category, keyword match, "other", photo approved and not).

## Lighthouse
`lighthouserc.json`: Home, Fixtures and the senior men's page, on mobile settings, built with the test data. First results (2026-12-04): performance 100 / 93 / 100, accessibility 100, best practices 100. SEO shows 66 only because the test site is deliberately `noindex`.

## Adding tests
- New logic → a unit test next to the others in `tests/`.
- New page → add it to `tests/e2e/pages.ts`; it then gets the page, accessibility and link checks automatically.
- New user journey → `tests/e2e/journeys.spec.ts`, using roles and visible text where possible.
