# St Pats Lisburn GAC website: notes for Claude

- Content changes (news, teams, training, fixtures, sponsors, fees): follow UPDATING.md.
- Architecture and commands: README.md. Keep the object-oriented structure: model classes in src/domain, data sources in src/providers, logic in src/services, wiring in src/lib/services.ts, JSON endpoints in src/pages/api.
- Mobile first: check changes at 390px wide as well as desktop.
- No player photos on the site. No invented facts (results, names, prices).
- Before committing: `npm test` and `npm run build` must pass.
