# Instructions for AI coding agents (Claude Code, Codex, Copilot and others)

This is the website for Naomh Pádraig GAC (St Patrick's GAC), Lisburn. A volunteer-run club depends on it, so keep changes small, factual and tested.

## Read first
1. `README.md`: architecture, commands, API endpoints.
2. `docs/UPDATING.md`: how routine content changes are made (news, teams, fixtures, shop, committee, seasons).
3. `docs/TESTING.md`: the test layers, the Page Object Model for e2e, and how to run them.
4. `docs/DESIGN.md`: colours, fonts, components, images (and `assets/README.md` for source images).
5. `CONTRIBUTING.md`: branches, pull requests, what CI checks.
6. `docs/PROGRESS.md`: what has been built, decisions taken, and what's open (newest first). Start with "Next session: start here".

## Rules
- **Structure (object-oriented):** model classes in `src/domain`, data sources in `src/providers`, logic in `src/services`, wiring in `src/lib/services.ts` (and `src/lib/shop.ts`), JSON endpoints in `src/pages/api`. Pages only read data through the services. New logic goes in a class with unit tests, not in page templates.
- **Facts:** never invent results, names, prices, dates or quotes. Unknown means "to be confirmed". Fixtures come from the county sites; the shop comes from GoDaddy; the committee comes from the club.
- **Safeguarding:** Player photos only with the PRO's approval for each use (they must already be on the club's Facebook, where parents have given permission); always ask the PRO (Johny) first, never add them on your own. Coach and committee names only, never phone numbers or emails. GoDaddy product photos only show when approved (the "Website photo OK" category).
- **Tests:** e2e specs use page objects (`tests/e2e/pages/`, `components/`, `api/`) from `tests/e2e/fixtures.ts`; no selectors in specs. New pages go in `tests/e2e/routes.ts`.
- **Images:** published files in `public/`; large source images that the site never loads in `assets/` (documented in `assets/README.md`). Strip metadata from photos.
- **Mobile first:** check every change at 390px as well as desktop. No sideways scrolling; tap targets of at least 44px.
- **Secrets:** `GODADDY_PAT` lives in `.env` (git-ignored), Netlify and GitHub secrets. Never print, log or commit it.
- **Work on a new branch cut from an up-to-date `main`** (`git switch main && git pull && git switch -c <name>`) and open a pull request. Never reuse a merged branch; they're deleted automatically on merge. Merging into `main` deploys the live site through Netlify.
- **Before you push:** `npx astro check`, `npm test` and `npm run test:e2e` must pass. Update `docs/PROGRESS.md` (and `docs/UPDATING.md` / `README.md` if behaviour changed).

## Useful commands
| Command | What it does |
| --- | --- |
| `npm run dev` | Local site (http://localhost:4321) |
| `npm test` | Unit and data tests (Vitest) |
| `npm run test:e2e` | End-to-end and accessibility tests (Playwright, frozen test data) |
| `npm run sync:fixtures` | Fetch fixtures from the county sites |
| `npm run season:backfill -- 2024 --dry-run` | Preview rebuilding a past season |
| `npm run shop:check` | Compare the GoDaddy store with the live shop page |
| `npm run screenshots -- shop fixtures` | Screenshots at 390px and 1366px (local only, git-ignored) |
| `npm run graphics -- week` | Social media graphics into `graphics/` (local only) |
| `npm run crests` | Web copies of opponents' crests after adding one to `assets/opponents/` |
