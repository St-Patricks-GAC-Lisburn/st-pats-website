# St Pats Lisburn GAC website: notes for Claude

Read `AGENTS.md` first: it has the rules and reading order for every AI agent (Claude, Codex and others). In short:

- Content changes (news, teams, training, fixtures, sponsors, fees, committee, shop): follow docs/UPDATING.md.
- Architecture and commands: README.md. Keep the object-oriented structure: model classes in src/domain, data sources in src/providers, logic in src/services, wiring in src/lib/services.ts, JSON endpoints in src/pages/api.
- Mobile first: check changes at 390px wide as well as desktop.
- Player photos only with the PRO's approval each time (already on Facebook with parents' permission); always ask first. No invented facts (results, names, prices).
- Work on a branch and open a pull request (main is protected). Before pushing: `npx astro check`, `npm test` and `npm run test:e2e` must pass (see docs/TESTING.md).
- Keep docs/PROGRESS.md up to date, newest first.
