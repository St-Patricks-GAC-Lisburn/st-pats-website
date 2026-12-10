# Plan: Last Man Standing on the website

Status: **plan and working prototype (branch `lms-prototype`), not built for real.** Paused 10 December 2026, to pick up in early 2027. Written 9 December 2026 with Johny (PRO). For the committee to agree before any build. Nothing here changes the live site.

## Why

Today the club sells a £10 "LMS entry" product on the GoDaddy shop, collects names and phone numbers after the deadline, and runs the competition by hand in a WhatsApp group. The aim is a page on our own site, **stpatsgac.com/lms/**, that does all of that automatically: entries straight from the shop, picks, a live board during matches, results, and the prize pot, with no downloading or typing by the organiser. Running cost: **£0** (free plans only).

## The rules

- **Premier League only**, by matchweek (Matchweek 1 to 38, as on [premierleague.com](https://www.premierleague.com/en/matches/premier-league/2026-27)). Each competition starts at a matchweek the organiser chooses.
- **One pick per entry per matchweek.** Pick a team you think will win.
- **Win: through to the next matchweek. Draw or loss: out** until the next competition.
- **No team twice** for the same entry in the same competition.
- **Deadline: Friday 12 noon** before the matchweek (the organiser can change it for a midweek round). Picks can be changed until then.
- **Picks are hidden until the deadline**, then everyone's are shown.
- **No pick by the deadline: the app picks for you**, automatically: the team you haven't used yet with the easiest match that week (by the fixture difficulty rating in the Premier League's Fantasy data; ties go to the home team, then alphabetical).
- **Postponed match** (rare): that entry picks another team from the games still to be played that matchweek; if none are left, it is treated as through.
- **More entries, more picks:** buy 2 entries and you have 2 separate entries (shown as "Seán M #1" and "Seán M #2"), each with its own picks and its own used teams.
- **Winner:** the last entry standing. **If everyone left goes out in the same matchweek, they share the prize equally.**
- **Prize pot:** decided by the committee before each competition (a share of the entry money or a set amount; the rest goes to the club, as it's a fundraiser). Johny's example: £100 in entries, 4 left who all go out together, £15 each = £60 prize. The organiser sets it; **the page shows only "Prize pot £X"**, never the club's share. A **second-place prize** may be added later (to decide). Suggested: shares rounded down to the nearest 50p.

## How it works

### 0. Switching it on and off

- **Off until the organiser starts it.** With no competition running, /lms/ only says "Last Man Standing isn't running right now", with past winners; the menu link is hidden. Nobody can enter or pick, and shop orders for the product aren't turned into entries.
- **To start one (organiser):** agree the prize pot and start matchweek with the committee, put the entry product on the shop, then **Organiser → Start Last Man Standing**. The page, menu link and entries switch on straight away; no website update needed.
- **When someone wins:** the result stays on the page. The organiser then either presses **Start the next competition** (opens from the next matchweek; the shop product goes back on sale) or **Hide until the next one**. The finished competition is kept under "Past competitions" with its winner(s).
- The only admin jobs are those buttons and the shop product; everything else (entries, deadlines, auto-picks, results from the feed, emails) runs itself, apart from **Confirm matchweek**.

### 1. Entering (automatic)

1. The organiser creates the £10 LMS product on the GoDaddy shop, as now, and starts a new competition in the app (start matchweek, entry deadline, prize percentage).
2. People buy it on the shop. Quantity 2 = 2 entries.
3. Every few minutes a scheduled Netlify Function asks the GoDaddy Commerce API for paid orders of that product and creates the entries (buyer's name and email from the order).
4. Each new entrant gets an email: "You're in Last Man Standing. Sign in and pick your Matchweek N team: stpatsgac.com/lms/".
5. They sign in with a link sent to that email (no password). One sign-in covers all their entries.
6. After the entry deadline the organiser hides the product in GoDaddy (the app reminds them). Late orders show on the organiser screen to accept or refund.

The organiser never downloads orders or types names. Phone numbers aren't needed.

### 2. Picks

- Before the deadline: your own pick (changeable) and a list of who has picked (names with a tick, teams hidden).
- At Friday 12 noon: picks lock, missing picks are auto-assigned, all picks are revealed.

### 3. Live board

During matches a scheduled function reads the live scores every minute and saves them; every open LMS page updates on its own.

- **Summary bar:** "14 in · 6 out · 20 entered", and the prize pot.
- **A card per match:** the score and minute, and the entrants who picked each side.
- **Everyone A to Z** with their team, score and status.
- **Colours:** green (winning, going through right now), red (drawing or losing, going out right now; this includes 0–0 at kick-off, since a draw is out), grey (not kicked off), dark (already out).
- Extras: "Picks by team" bar chart; "Survivors by matchweek" line.
- Teams shown as short names on club colours (ARS on red). Premier League crests are trademarks: only with the club's say-so.

### 4. Results

- At full time the board shows the provisional outcome.
- The organiser presses **Confirm matchweek**; only then are entries officially out and the next matchweek opens. This guards against a wrong score in the free feed.
- The organiser can type a score by hand if the feed is down.
- When one entry is left (or the last ones all go out together), the app declares the winner(s) and the prize per winner.

### 5. Notifications (replacing the WhatsApp group)

- Email: "You're in", "Picks close tomorrow at 12 noon", "Matchweek confirmed: you're through / you're out", "Winner".
- Later: phone notifications when the site is added to the home screen (Android, and iPhone 16.4 or later).
- **WhatsApp:** for the first competition, keep the group but only for "check the app" and chat. After that, drop it or keep it for chat only. The app does the updates.

## Who sees what

- **Not signed in, or signed in with no entry:** "Enter the next Last Man Standing" and a link to the shop product. No names, picks or results.
- **Entrants of a competition:** that competition's board, picks (after the deadline) and results.
- **Organisers (one or two named people):** the organiser screen: competitions, entries, late orders, confirm matchweek, manual scores, prize settings.
- Enforced in the database (Supabase row-level security), not just hidden on the page.

## Technology (all free plans)

| Part | Service | Notes |
| --- | --- | --- |
| Live scores and fixtures | **Fantasy Premier League data** (`fantasy.premierleague.com/api/fixtures/?event=N`, `bootstrap-static/`) | Free, no key. Gameweek = matchweek; has live score, minute, provisional and confirmed full time, and fixture difficulty. Checked 9 Dec 2026: has the 2026-27 season. **Unofficial**: it could change; hence the organiser's confirm button and manual scores. A postponed game moves to a later FPL gameweek, while premierleague.com keeps its original matchweek; the app follows the organiser's matchweek. |
| Backup scores | API-Football free plan (100 requests a day) | Enough to check results, not to follow every minute. football-data.org's free plan is delayed, so not live. |
| Logins and database | **Supabase** (free plan) | Email-link sign-in, Postgres, live updates (Realtime), row-level security. Free projects pause after about a week with no use: a weekly scheduled ping keeps it awake between competitions. |
| Scheduled jobs | **Netlify Scheduled Functions** | Orders every few minutes during entry; scores every minute only during match windows (kick-off times from the fixtures feed). |
| Shop orders | **GoDaddy Commerce API** | Needs a new key with order access (the current key reads products only). The club creates it and stores it in Netlify's secret settings; never in the repo. |
| Emails | Supabase's sign-in emails; Resend (free plan) for the LMS emails | |

The scores feed can't be read from the browser (it blocks other websites), which is why the scheduled function sits in between.

### Data (outline)

`competitions` (start matchweek, deadlines, prize %, status) · `entries` (competition, person, entry number, status, out in matchweek) · `picks` (entry, matchweek, team, auto-assigned yes/no) · `fixtures` (matchweek, teams, kick-off, score, minute, status) · `orders_seen` (GoDaddy order id, so no order is counted twice) · `organisers`.

## Privacy and the law

- **Legal check first:** a paid-entry competition with a cash prize may count as a lottery or betting under Northern Ireland law. The club should confirm what's needed (for example a registration or licence) before taking entries online.
- **Privacy page:** add LMS: name and email from the shop order, picks, shown to other entrants of the same competition; kept for the competition plus a set time for the club's records, then deleted.
- Entrants see each other's names and picks: say so on the shop product and the LMS page.
- Adults only (18+), as it involves money and prizes.
- Entrant data lives only in Supabase, never in the repo (the repo is public).

## Prototype (made-up data)

A working prototype (starts with no competition running: sign in as Organiser and press Start; or load a scenario) runs locally at **/lms-prototype/** (`npm run dev`), with the real rules on made-up entrants and fixtures, a pretend sign-in, a pretend clock and a match simulator in place of GoDaddy and the live feed. It is saved only in the browser and is **never built for the live site** (the page only exists for `astro dev` and the e2e build).

- Rules: `src/domain/lms/LastManStanding.ts` and `src/services/LmsGame.ts` (the same code the real build will use).
- Made-up data and simulator: `src/providers/lms/MockLmsData.ts`; browser storage: `src/providers/lms/LocalLmsStore.ts`; page: `src/pages/[prototype].astro` and `src/lib/lms/LmsPrototypeApp.ts`.
- Tests: `tests/unit/lms.test.ts` (every rule) and `tests/e2e/specs/lms.spec.ts` (a whole competition in the browser, accessibility, phone width).

For the real build, Supabase replaces the browser store, the FPL feed replaces the simulator, GoDaddy orders replace the "bring in orders" button and email sign-in replaces the "Signed in as" list.

## Building it in stages

1. **Sign-in and entries:** Supabase, the GoDaddy order sync, entrant-only page, entry emails.
2. **Picks and results:** picking, Friday deadline, auto-assign, reveal, organiser confirm, prize pot and winners. Usable on its own (results confirmed by hand).
3. **Live board:** the scores feed every minute, live colours, charts.
4. **Notifications:** reminder and result emails, then phone notifications; WhatsApp change-over.

Each stage is tested (unit tests for the rules: win/draw/loss, no team twice, auto-assign, shared prize; e2e for the pages) before the next.

## Decisions for the committee

1. The prize pot for each competition (share or set amount), and whether there's a second-place prize.
2. The legal check (registration or licence).
3. The organisers (one or two people).
4. Team crests or club colours on the board.
5. How long entrant records are kept after a competition.
6. The suggestions marked above: rounding, adults only.
