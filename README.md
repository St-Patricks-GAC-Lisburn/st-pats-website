# St Pats Lisburn GAC website

The club website for Naomh Pádraig GAC, Lisburn: teams, fixtures and results (2013 onwards), news, shop, membership and the committee. Test site: https://stpatsgac.netlify.app

- **Changing content:** [docs/UPDATING.md](docs/UPDATING.md)
- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md) · **AI agents:** [AGENTS.md](AGENTS.md) · **All docs:** [docs/](docs/README.md)

## Stack

| Part | Choice | Why |
| --- | --- | --- |
| Site | [Astro](https://astro.build) 7 + TypeScript | Builds plain, fast HTML pages; very little JavaScript sent to phones. Can add server code later (login, payments) |
| Hosting | Netlify (free) | Builds on every merge to `main`, a preview for every pull request, Netlify Forms for the contact, volunteer and family forms |
| Code | GitHub, organisation [St-Patricks-GAC-Lisburn](https://github.com/St-Patricks-GAC-Lisburn) | Pull requests, CI, scheduled jobs (GitHub Actions) |
| Fixtures | antrim.gaa.ie and antrimlgfa.ie | Synced every 4 hours by a GitHub Action |
| Shop | GoDaddy (store, checkout, Stripe, reports) via the GoDaddy Commerce API, read-only | Products appear on the site; buying happens on GoDaddy |
| Tests | Vitest (unit, data), Playwright + axe-core (end-to-end, accessibility), Lighthouse CI | See [Testing](#testing) |
| Fonts | Barlow Condensed, Inter (self-hosted via Fontsource) | No third-party font requests |

Not used: Next.js, React, a database, or a server. Astro was picked in the original planning ([brief](docs/CLAUDE_CODE_BRIEF.md)); it suits a site that is mostly content changing a few times a day, which a static build serves fastest and for free.

## Run it

Node.js 22 or newer.

```bash
npm install
npm run dev            # http://localhost:4321
```

| Command | What it does |
| --- | --- |
| `npm run build` / `npm run preview` | Build into `dist/` / serve the build |
| `npm run sync:fixtures` | Fetch fixtures, results and tables from the county sites |
| `npm run season:backfill -- 2024 --dry-run` | Preview rebuilding a past season from the county sites |
| `npm run season:archive` | Archive the live season (the sync does this when a new season starts) |
| `npm run shop:check` | Compare GoDaddy with the live /shop; rebuild Netlify if they differ |
| `npm run screenshots -- shop fixtures` | Screenshots at 390px and 1366px into `docs/screenshots/` (dev server running; not committed) |
| `npm run links:external` | Check links to other websites (warning only) |
| `npm run crests` | Small web copies of opponents' crests (after adding a crest) |
| `npm run graphics -- week` | Social media graphics: games this week, match-day posters (also `results`, `changes`, `volunteers`, `logos`) |

## Architecture

```mermaid
flowchart LR
  subgraph Sources
    county[antrim.gaa.ie<br/>antrimlgfa.ie]
    godaddy[GoDaddy store<br/>Commerce API]
    content[src/data/*.json<br/>src/content/news/*.md]
  end
  subgraph GitHub
    sync[Sync fixtures<br/>every 4 h]
    shopcheck[Shop check<br/>hourly]
    ci[CI on pull requests]
    repo[(main)]
  end
  subgraph Build["Astro build (Netlify)"]
    providers[providers/] --> services[services/] --> pages[pages/ + api/*.json]
    domain[domain/] -.-> services
  end
  county --> sync --> repo
  content --> repo
  repo --> Build
  godaddy --> providers
  godaddy --> shopcheck -- build hook --> Build
  ci --> repo
  pages --> site[stpatsgac.netlify.app]
  site -- buy --> godaddy
```

Object-oriented, in layers. Pages never read data files directly; they ask a service (wired in `src/lib/services.ts`).

```
src/
  domain/      Model classes: Fixture, GaaScore, LeagueTable, Team, Story, Product, Committee, Membership …
  providers/   Where data comes from: county fixture pages (parser), GoDaddy Commerce API, fallbacks
  services/    Logic: fixtures, seasons, news, shop sections, membership, committee …
  lib/         services.ts and shop.ts: wiring
  data/        JSON content; seasons/ holds past seasons
  content/news Markdown news stories
  pages/       Pages; pages/api/ the JSON endpoints
  components/  Header, footer, fixture row, crests, league table, hero slideshow …
  services/graphics/  Social media graphics (posters, results, week, volunteers)
public/        Published files: images, sponsor logos, documents, small opponent crests
assets/        Source images that are never published (master crest, full-size opponent crests); see assets/README.md
scripts/       Fixture sync, season back-fill and archive, shop check, link check, screenshots, crests, social graphics
tests/         unit/ and data/ (Vitest); e2e/ Playwright: specs/, page objects in pages/ and components/, api/, frozen test data in data/
```

### API endpoints

Data for other tools (social graphics, agents). Full list at `/api/index.json`.

| Endpoint | Data |
| --- | --- |
| `/api/teams.json`, `/api/teams/{slug}.json` | Teams; one team with fixtures, results, tables and stories |
| `/api/fixtures.json`, `/api/fixtures/upcoming.json`, `/api/results.json`, `/api/tables.json` | This season |
| `/api/news.json` | News archive |
| `/api/shop.json` | Shop sections and products on sale |
| `/api/committee.json` | Committee posts (names only) |
| `/api/sponsors.json`, `/api/membership.json`, `/api/club.json` | Sponsors, membership rules, club details |

### Fixtures pipeline
1. `src/data/competitions.json` lists the club's competitions and which team page each belongs to.
2. `npm run sync:fixtures` (every 4 hours on GitHub) writes `src/data/fixtures.json`; club overrides in `fixture-overrides.json` win.
3. When a new season starts, the sync archives the old one to `src/data/seasons/<year>.json` (pages at `/fixtures/<year>/`).
4. Fixture changes open a GitHub issue.

### Shop
With `GODADDY_PAT` set, the build reads products from GoDaddy and shows those on sale, each with its own page (`/shop/<name>/`: details and photo; buying and choosing sizes happen on GoDaddy); without it, or if GoDaddy fails, `/shop` falls back to category links. The token is build-time only. Setup: [docs/UPDATING.md](docs/UPDATING.md), "Shop and lotto".

### Forms
Contact, volunteer and family membership use Netlify Forms; submissions are emailed to the club's communications address and listed in Netlify.

## Testing

| Level | What | Tool | Runs |
| --- | --- | --- | --- |
| Unit | Domain and services: scores, walkovers, discounts, shop rules, seasons, GoDaddy client | Vitest | `npm run test:unit` |
| Data / contract | County page parser on saved pages; every league table vs our results | Vitest | `npm run test:unit` |
| End-to-end | Every page at 390px and 1366px; user journeys | Playwright | `npm run test:e2e` |
| Accessibility | axe (WCAG 2.1 AA) on every page | Playwright + axe-core | `npm run test:a11y` |
| API | JSON endpoints: status, type, shape | Playwright | `npm run test:api` |
| Performance | Home, Fixtures, a team page | Lighthouse CI | CI, warning only |

Run a slice locally: `npm run test:shop`, `test:fixtures`, `test:join`, `test:news`, `test:committee`, `test:graphics`, `test:pages`; everything: `npm run test:all`. CI runs unit and end-to-end on every pull request; both must pass to merge. Details: [docs/TESTING.md](docs/TESTING.md).

## Deploying

Code: https://github.com/St-Patricks-GAC-Lisburn/st-pats-website. Merging a pull request into `main` deploys to Netlify (`netlify.toml`). The live naomh-padraig.com stays on GoDaddy until the committee approves the switch.
