# St Pats Lisburn GAC website

The club website for Naomh Pádraig GAC, Lisburn. It is built with [Astro](https://astro.build) and TypeScript and runs as a static site, so it's fast, cheap to host and works well on phones.

- **Changing content** (teams, training times, news, sponsors, fixture changes): see **[UPDATING.md](UPDATING.md)**.
- **How the code is organised**: see [Architecture](#architecture) below.
- **Contributing** (branches, pull requests, checks): see [CONTRIBUTING.md](CONTRIBUTING.md); tests: [docs/TESTING.md](docs/TESTING.md); AI agents: [AGENTS.md](AGENTS.md).

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
npm install          # first time only
npm run dev          # start the site at http://localhost:4321
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm run build` | Builds the finished site into `dist/` |
| `npm run preview` | Serves the built site locally to check it |
| `npm test` | Runs the unit and data tests (Vitest) |
| `npm run test:e2e` | End-to-end and accessibility tests at 390px and 1366px (Playwright, frozen test data) |
| `npm run links:external` | Checks links to other websites in `dist/` (warning only) |
| `npm run sync:fixtures` | Pulls the latest fixtures, results and tables from antrim.gaa.ie |
| `npm run sync:fixtures -- --offline tests/fixtures-html` | Same, from saved pages (no internet needed) |
| `npm run season:backfill -- 2024` | Builds a past season from the county sites into `src/data/seasons/2024.json` (`--dry-run` to preview) |
| `npm run season:archive` | Copies the live season to `src/data/seasons/` (the sync does this itself when a new season starts) |
| `npm run shop:check` | Compares the GoDaddy store with the live /shop and rebuilds Netlify if they differ |
| `npm run screenshots -- shop fixtures` | Screenshots at 390px and 1366px into `docs/screenshots/`, and a check for sideways scrolling (dev server must be running) |

## Architecture

The code is object-oriented, with three layers. Pages never read data files directly; they ask a service.

```
src/
  domain/      Model classes: Team, Fixture, GaaScore, LeagueTable, Story, Sponsor,
               ClubName, FamilyMembershipCalculator, Product, SearchIndexing
  providers/   Where data comes from: CountySiteFixtureProvider (antrim.gaa.ie / antrimlgfa.ie),
               CountyFixturePageParser, GoDaddyCommerceClient + GoDaddyCommerceShopProvider
               (live products, read-only), LinkOutShopProvider, FallbackShopProvider
  services/    Business logic: FixtureService, FixtureOverrideApplier, FixtureChangeDetector,
               FixturesFileBuilder, TeamService, NewsService, SponsorService, MembershipService,
               ShopService, ShopCategoriser
  lib/
    services.ts  The service container: wires data files to services (the one place to change wiring)
  data/        JSON content: club, teams, sponsors, competitions, fixtures, overrides, membership, shop
  content/news Markdown news stories (one file per story, kept forever)
  pages/       Website pages
  pages/api/   JSON API endpoints (see below)
  components/  Reusable page parts (header, footer, sponsor banner, fixture row, league table…)
scripts/
  sync-fixtures.ts  Fetches county fixtures and writes src/data/fixtures.json
tests/         Unit tests (vitest) and saved county pages used as test data
```

### API endpoints

The site publishes its data as JSON so other tools (social media automation, an AI reply assistant, a fixtures graphic generator) can use it. The full list is at `/api/index.json`.

| Endpoint | Data |
| --- | --- |
| `/api/teams.json` | All teams, grouped |
| `/api/teams/{slug}.json` | One team with fixtures, results, tables and stories |
| `/api/fixtures.json` | All fixtures and results this season |
| `/api/fixtures/upcoming.json` | Upcoming fixtures (for the Monday fixtures post) |
| `/api/results.json` | Results, newest first |
| `/api/tables.json` | League tables |
| `/api/news.json` | News archive |
| `/api/sponsors.json` | Sponsors |
| `/api/membership.json` | Membership categories and family pricing rules |
| `/api/shop.json` | Shop categories and the products on sale in each |
| `/api/club.json` | Club details |

### Fixtures pipeline

1. `src/data/competitions.json` lists each county competition the club is in and which team page it belongs to.
2. `npm run sync:fixtures` fetches each competition from the county site and writes `src/data/fixtures.json`.
3. When the season in `competitions.json` moves on, the sync first archives last season to `src/data/seasons/<year>.json`; past seasons are served at `/fixtures/<year>/` via `SeasonArchive`.
4. `src/data/fixture-overrides.json` holds the club's own changes (moved or cancelled games, blitzes). It always wins over county data.
5. On GitHub, `.github/workflows/sync-fixtures.yml` runs the sync every 4 hours, commits any changes (Netlify then rebuilds) and opens an issue listing moved or new fixtures.

### Forms

The contact, volunteer and family membership forms use [Netlify Forms](https://docs.netlify.com/forms/setup/): submissions appear in the Netlify dashboard and can be emailed to the club. They only send once the site is on Netlify; locally they go straight to the thank-you page.

## Shop (GoDaddy Commerce API)

With `GODADDY_PAT` set (`.env` locally, Netlify environment variables in production), the build reads the store's products from GoDaddy's Commerce API and shows the ones on sale on `/shop`, linking to each product's GoDaddy page for checkout. Without it, or if the API fails, the build still succeeds and `/shop` shows category links instead. The token is used only at build time and never reaches the browser. Setup and yearly renewal: see UPDATING.md, "Shop and lotto". `.github/workflows/rebuild-site.yml` rebuilds the site daily so store changes appear.

## Deploying

The code lives at https://github.com/St-Patricks-GAC-Lisburn/st-pats-website. Changes go in through pull requests: CI must pass, then merging into `main` deploys to Netlify (`netlify.toml` holds the build settings). Every pull request also gets a Netlify deploy preview. The test site runs on stpatsgac.com while the live naomh-padraig.com stays on GoDaddy until the committee approves the switch.
