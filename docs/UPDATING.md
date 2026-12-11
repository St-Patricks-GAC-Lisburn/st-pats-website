# Updating the St Pats website

This guide is for whoever looks after the website: the PRO, a volunteer, or an AI agent such as Claude. Every routine change is an edit to a plain text file. You don't need to know how the code works.

**To use an AI agent:** open this project in Claude Code (or another coding agent) and say, for example, *"Read UPDATING.md, then add a news story about Saturday's U14 win: …"*. The agent should follow the steps below, run `npm test` and `npm run build` to check nothing broke, then commit the change.

After any change: run `npm run dev` and check the page at http://localhost:4321, then commit and push. Netlify publishes it within a couple of minutes.

---

## Add a news story

Create a new file in `src/content/news/`. The file name becomes the web address, so use the date and a few words: `2027-04-12-u14-boys-win-league-opener.md`.

```markdown
---
title: U14 boys open the league with a win over Glenavy
date: 2027-04-12
author: St Pats PRO
summary: One or two sentences shown on the news list and when shared on social media.
type: match-report
teams: [boys-u12-u14]
---

The story goes here. Use **bold**, lists and [links](/teams/boys-u12-u14) as normal.
```

- Each story gets its own share image automatically (the headline and crest on navy), used when the story is shared on Facebook, WhatsApp or X. Nothing to do.
- `type` is one of: `match-report`, `club-news`, `fundraising`, `awards`, `history`, `notice`.
- `teams` uses the team slugs listed in `src/data/teams.json` (leave as `[]` for club-wide stories).
- Never delete or overwrite an old story. The archive is meant to be permanent.
- **Photos of players:** only with the PRO's approval, and only photos already on the club's Facebook (parents give permission there). Until photos are added to a story, add `photos:` with the Facebook post's link and the story shows a "See the photos on Facebook" button.
- **From a Facebook post:** copy the post's text into a story (only what the post says, nothing added), date it the day it was posted, and add `source:` with the post's link as a record (it isn't shown on the site). A poster with no people in it can go under the summary: save a 1080px and a 540px WebP as `public/images/news/<story>-1080.webp` and `-540.webp` (metadata stripped), then add `image:` (the 1080 path) and `imageAlt:` (what it says). Sport and club posts only; death notices and personal posts stay on Facebook. Bringing posts across builds a searchable club history over time.

## Change training times or coaches

Edit the team in `src/data/teams.json`:

```json
"coaches": ["Coach name", "Coach name"],
"training": [
  { "day": "Tuesday", "time": "6:30pm – 7:30pm", "venue": "Kirkwoods Road" },
  { "day": "Saturday", "time": "10am – 11am", "venue": "Kirkwoods Road" }
]
```

Coach names only. Never put personal phone numbers or emails on the site; the contact form passes messages on.

## Record a fixture change (moved, cancelled or new game)

Edit `src/data/fixture-overrides.json`. Changes here always win over the county data.

**Move a game:** identify it by team, opponent and the original date:

```json
{
  "changes": [
    {
      "match": { "teamSlug": "boys-u14-u16", "opponent": "Glenavy", "date": "2027-04-12" },
      "date": "2027-04-13",
      "time": "11:00",
      "venue": "Glenavy",
      "notes": "Moved to Sunday"
    }
  ],
  "added": []
}
```

**Cancel a game:** same `match`, plus `"cancelled": true`.

**Add a game the county doesn't list** (a blitz, a challenge match):

```json
"added": [
  {
    "teamSlug": "boys-u8-u10",
    "competitionName": "Go Games blitz",
    "date": "2027-04-19",
    "time": "10:00",
    "homeTeam": "Naomh Padraig Lisburn",
    "awayTeam": "Blitz with 4 clubs",
    "venue": "Kirkwoods Road"
  }
]
```

Changed games show a yellow **Changed** badge on the site.

## Add the new season's competitions (each March)

When the county publishes fixtures:

1. Open https://antrim.gaa.ie/fixtures, choose **Club**, the season and each competition the club is in. The competition id is the `compid=` value in the address bar.
2. Add one entry per competition to `src/data/competitions.json`:
   ```json
   { "id": "<compid>", "name": "ACFL Division 2", "teamSlug": "senior-men", "provider": "antrim-gaa", "season": 2027 }
   ```
   For ladies' and girls' competitions use `"provider": "antrim-lgfa"` (ids from https://antrimlgfa.ie/fixtures). It shows inter-county competitions first, so choose **Club** and the season. The club is listed there as "Naomh Padraig Lisburn" too. Map each competition by age, the same way as the boys: U14 → `girls-u12-u14`, U16 → `girls-u14-u16`, Minor (U18) → `girls-u16-u18`, adult → `senior-ladies`.
3. Remove last season's entries, then run `npm run sync:fixtures`. The sync **archives last season automatically** (it writes `src/data/seasons/<last year>.json` before starting the new one), so last year's results and tables stay on the site at `/fixtures/<year>/`. Check that file appeared and commit it with the change. If it didn't (for example, the season was archived by hand already), nothing is lost.

From then on the scheduled GitHub job keeps fixtures up to date by itself.

## Past seasons

Every season the site has is listed in the **Season** selector on the Fixtures page, and each team page links to its previous seasons. Past seasons live in `src/data/seasons/<year>.json` and never change by themselves.

- **New season (each March):** the fixtures sync archives the old season automatically (see above). By hand: `npm run season:archive`.
- **Rebuild a past season from the county sites:** `npm run season:backfill -- 2024 --dry-run` lists the club's competitions that year and which team page each goes on; without `--dry-run` it writes the file (add `--force` to replace one). Competitions without a team page (ladies' minor, for now) are reported and left out.
- **Club records the county sites don't have** (older seasons, friendlies): add them to the season's file as fixtures with `"source": "manual"`, using only data the club supplies. The season page then credits "the club's own records".

## The "Select team" dropdown (Fixtures page)

The dropdown lists **Men and boys** (Senior Men, Senior Reserves, U21, Minor, U16, U14, U12), then **Ladies and girls** (Senior Ladies, Minor, U16, U14, U12). A team only appears in a season it has games. The order and labels are in `src/data/team-filter.json`: move a line to change the order, edit `label` to rename it.

- **Senior Reserves** are the Senior Men's second team. A game or league table counts as reserves when our team is listed as "Naomh Padraig Lisburn II", or the competition's name says "Res" or "Reserve". This works for past seasons too, with nothing to tag by hand.
- A new team that isn't in `team-filter.json` still shows, under "Other teams" at the end, so nothing goes missing; add it to the right group.

## Club policies and documents

The policies page is `/club/policies/`. Files live in `public/documents/`; the list is `src/data/documents.json`.

- **Add or replace a document:** put the file (PDF preferred) in `public/documents/` with a short lowercase name, e.g. `smoke-and-vape-free-policy.pdf`, and add or update its entry:
  ```json
  { "title": "Smoke and Vape Free Policy", "file": "/documents/smoke-and-vape-free-policy.pdf", "dated": "December 2020" }
  ```
  `dated` only when the document states it. For a document kept on another website use `"url"` instead of `"file"`.
- Remove an old version's file when you replace it. `npm test` checks every listed file exists. The page shows each file's type and size automatically.
- Check new documents contain no personal phone numbers or emails (club role addresses are fine).

## Wellbeing and safeguarding

The Wellbeing page (/club/wellbeing/) is `src/data/wellbeing.json`: the safeguarding team, the safeguarding statement's dates, cardiac screening text and form, first-aid steps, and support links in groups.

- **Safeguarding team changes:** edit `safeguarding.team`. Use the club's role email addresses (e.g. `childrensofficer.lisburnstpatricks.antrim@gaa.ie`), never personal phone numbers or emails; a test checks this.
- **New safeguarding statement** (due for review by 7 May 2027): update the dates in `safeguarding.statement`.
- **Support links:** add `{ "title", "url", "note" }` to a group. Check the link opens first; `npm run links:external` checks them all.

## Committee

Edit `src/data/committee.json` after each AGM or change of officer. For a post nobody holds, leave out `name` and set `"status": "vacant"` or `"status": "tbc"`. Update `asOf` to the date you checked. Names and roles only: never phone numbers or emails (the contact form passes messages on). The page is /club/committee/.

## Sponsors

Put the logo in `public/sponsors/` (PNG or JPG, about 160px tall) and add the sponsor to `src/data/sponsors.json`:

```json
{ "name": "Business name", "url": "https://their-site.co.uk", "logo": "/sponsors/their-logo.png", "width": 300, "height": 160 }
```

`width` and `height` are the logo file's size in pixels (right-click the file → Properties → Details). `npm test` checks they match the file. The scrolling sponsor banner and the sponsors page update automatically.

## Membership fees

Edit `src/data/membership.json`. The membership types match the club's packages on Foireann (U10 Player, Juvenile Player, Men's Senior Player, Ladies Senior Player, G4MO, Dad & Lads, Non-Playing Adult); keep them in step if Foireann's packages change. Each type has an `ageGroup` (`u10`, `juvenile` or `adult`): the Join page and the family form use Foireann's rule, by age on 1 January of the season (U10 if under 10; juvenile if the 10th birthday is before 1 January and the 18th on or after it; otherwise adult), so changing `season` each year moves the birth years by itself. Set the season and categories. Each `price` is the fee in pounds, or `null` until the committee sets it: while any fee is `null` the Join page shows no prices ("to be confirmed") and the family form still takes registrations, with the registrar confirming the price. Once every fee is set, the prices and the family price calculator appear. The family discount rules (`minMembers`, `discountRate`, `cap`) are in the same file.

## Family registrations

Families register with the form on the **Join** page. For each member it asks for full name, date of birth and membership type, works out the price (family discount and cap from `src/data/membership.json`), and checks every member has a name and a real date of birth before it sends.

Each registration arrives as an email from Netlify (subject "Family membership enquiry from the website", Reply goes to the family) and is stored under **Forms → family-membership** in Netlify. The `members` field lists everyone like this:

```
1. Aoife Murphy, born 12/03/2015 (age 12 on 31 Dec 2027), Youth player (U12 – U21), £100.00
...
Total quoted: £200.00
```

The age is the age on 31 December of the membership season, which is how GAA age grades work. To process one:

1. Reply to the email with the confirmed price and how to pay.
2. When the payment arrives, enter each member on Foireann. Use the date of birth to find the right person.
3. **Delete the submission in Netlify** (Forms → family-membership → the submission → Delete). The form promises families their details are deleted from the website's form service once they're registered.

To change where the emails go: Netlify → **Project configuration → Forms → Form notifications**. The club's address is communications.lisburnstpatricks.antrim@gaa.ie.

## Shop and lotto

The shop stays on GoDaddy: products, checkout, Stripe and the order reports for the accountant are all managed there as before. The website's **/shop** page shows the products that are on sale and links each one to its page on the GoDaddy store.

**Adding a product: everything is done in GoDaddy, never on the website.**

1. In GoDaddy, create the product as usual (Store → Catalog / Products).
2. Put it in a **category**:
   - `Events`, `Draws`, `Camps`, `Golf Day` or `Club Gear` puts it in that section of the website's Shop page.
   - Any other category (e.g. `G4MO`) gets its own section on the Shop page, with the same name. No website change is needed.
   - No category: the site guesses from words in the name ("camp", "golf", "jersey", "raffle" …), otherwise "More from the club shop".
3. **Photo:** also tick the category **`Website photo OK`** if the product's photo is a product shot or poster **with no people in it**. Without it, the website shows no photo (no player photos on the site).
4. Make the product visible/published.

Within about an hour the product is on the website's Shop page with **its own page** (`/shop/<name>/`: description, price, photo if approved, and a button to buy on GoDaddy, where sizes are chosen and payment made). The home page "Shop" box says it's on sale. Write the description in GoDaddy. Hiding or deleting it in GoDaddy removes it within the hour too.

**How it stays in step:** the GitHub job **"Shop check and rebuild"** compares the GoDaddy store with the live site every hour from 07:00 to 22:00 (UK time in winter) and rebuilds the site only when something changed. To update straight away, go to GitHub → **Actions** → **Shop check and rebuild** → **Run workflow**. It needs two repository secrets, `GODADDY_PAT` and `NETLIFY_BUILD_HOOK` (Settings → Secrets and variables → Actions).

**Which sections show:** a section appears only while something in it is on sale. To show an empty site category greyed out with a note instead, give it a `comingSoon` line in `src/data/shop.json`, e.g. `"comingSoon": "Coming 2027: Easter and summer camps. Dates to be confirmed."`. Remove the line when it no longer applies. The lotto has `"alwaysShow": true` because it isn't sold through GoDaddy. If the site can't reach GoDaddy, every category shows as a plain link to the store.

**Rarely needed:** `src/data/shop.json` holds the site categories (names, descriptions), the name keywords under `rules`, `photoCategory` ("Website photo OK"), and `imageAllowlist` (product names whose photo may show even without that category). To make a GoDaddy category with a different name feed a site category, add it to that rule's `lists`, e.g. `{ "categoryId": "events", "lists": ["Christmas Party"] }`.

**The connection to GoDaddy (once a year):** the site reads the store with a GoDaddy Personal Access Token.

1. Sign in to the club's GoDaddy account, go to https://developer.godaddy.com/personal-access-token and click **Generate Token**.
2. Name `stpats-website-shop`, expiry **1 year**, permissions **only** `commerce.store:read`, `commerce.product:read` and `commerce.channel:read` (read-only). Click **Create Token** and copy it (it is shown once).
3. In Netlify: the project → **Project configuration → Environment variables** → edit `GODADDY_PAT` (or **Add a variable** the first time), paste the new token, tick **Contains secret values**, save. Then **Deploys → Trigger deploy → Deploy project**.
4. On your own computer, put the same token in the project's `.env` file as `GODADDY_PAT=…` (this file is never committed).
5. Revoke the old token on the same GoDaddy page (**⋯ → Revoke**).

Put a reminder in your calendar a couple of weeks before the token expires. If it expires, the site doesn't break: /shop goes back to plain category links to the GoDaddy store, and the Netlify build log shows "[shop] godaddy-commerce failed".

The store id is in `src/data/club.json` (`shop.storeId`); it isn't secret. `/api/shop.json` publishes the same product list for other tools.

**Club lotto:** the lotto text is in `src/data/shop.json` and on the shop page. Online entry is "coming soon".

## Sales reports (treasurer / accountant)

Sales stay in GoDaddy and Stripe; nothing about money is on the website.

- **Sales by product:** GoDaddy → Store → **Reports** → **Interactive Product Sales Report**. Set the date range (one month at a time for a monthly breakdown), then **Export CSV**. It has no "by month" grouping.
- **Money actually received:** Stripe dashboard → **Payments** → **Export** (every card payment from the shop).
- In December 2026 the GoDaddy report showed less for 2026 than expected (it may only cover orders since GoDaddy moved the store to "new infrastructure"). Check it against Stripe before relying on it.

## Social media graphics

Club-branded images for Instagram and Facebook, made from the site's fixtures data. Run on your own computer; the PNGs appear in the `graphics/` folder (never committed). Every graphic comes in two sizes: `-feed` (1080×1350, posts) and `-story` (1080×1920, stories).

| Command | Makes |
| --- | --- |
| `npm run graphics -- week` | "Games this week" (all teams; busy weeks split into "1 of 2", "2 of 2" for a carousel) and a **match-day poster for every game** |
| `npm run graphics -- results` | A result graphic for each game in the last 7 days (walkovers included) |
| `npm run graphics -- changes` | Moved, new or cancelled games from the last fixtures sync |
| `npm run graphics -- volunteers` | "Volunteers wanted" (areas from `src/data/volunteering.json`, the same list as the Volunteer form) |
| `npm run graphics -- logos` | Which opponents still need a crest |

Add `--date 2026-06-15` to make the graphics for another week.

**Sponsor on every graphic:** the bottom line of every graphic shows "Supported by" and the logo of the sponsor marked `"onGraphics": true` in `src/data/sponsors.json` (Draynes Farm, by agreement). To change it, move that flag to another sponsor; remove it to show no sponsor. The graphics use no photos of people (and if figures are ever added, never men on ladies' or girls' graphics, or the other way round).

**Opponents' crests:** match-day posters show our crest against the opponent's, and fixture lists show a small copy. The full-size crests live in `assets/opponents/` (not published; see `assets/README.md`) and are listed in `src/data/opponents.json`.
1. Get the crest from the county board club pages (https://antrim.gaa.ie/clubs, https://antrimlgfa.ie/clubs; men's and ladies' teams share one crest), or the club itself or its official website or social media (a square PNG, transparent background if possible). Check it by eye: right club, current crest. Never use AI-made or redrawn crests.
2. Save it as e.g. `assets/opponents/naomh-seamas.png` and set `"logo": "/opponents/naomh-seamas.png"` for that club.
3. Run `npm run crests`: it makes the small copy the website's fixture lists use (`public/opponents/web/`). Commit both files.
**Amalgamations** (e.g. "Eire Og / St Agnes"): leave `"logo": null` and list the member clubs, using their names as they appear in the same file: `"clubs": ["Éire Óg", "Naomh Úna CLG / St Agnes' GAC"]`. The poster shows both crests side by side.
Until a club has a crest, its poster shows the club's initials in a badge, so nothing is ever blocked. The `week` command lists any opponents without one.

## Club details

Address, social links and shop links live in `src/data/club.json`.

## Club newsletter (GoDaddy Email Marketing)

The club's emails to members go out through **GoDaddy Email Marketing**, part of the club's GoDaddy plan. It replaced Mailchimp in December 2026 (Mailchimp moved to a paid plan). The contact list lives only in GoDaddy: **never put members' email addresses in this repository or on the website** (the repository is public).

**Where:** GoDaddy → **Email Marketing**. Tabs: **Campaigns** (emails), **Customers** (contacts and lists), **Settings** (sender name, from address, the club's postal address, which anti-spam law requires in every email).

**Allowance:** 100,000 email credits a month (one per email sent), shown on the right of every Email Marketing page. Sending to the whole list once uses one credit per contact, so a weekly email is well within it.

**Send an email**
1. **Campaigns** → open the club template (**St Pats Club News**) → **⋯ → Duplicate**, so the template stays clean.
2. Edit the copy: subject line, text, pictures, links to the website.
3. **Send a test** to yourself and check it on your phone.
4. **Schedule** or **Send**. Results (opens, clicks) appear under **Campaigns → Sent**.

**Weekly club email (suggested routine, Monday):**
- **Last week:** results from [Fixtures and results](https://stpatsgac.netlify.app/fixtures/) and new stories from [News](https://stpatsgac.netlify.app/news/).
- **This week:** the fixtures; the "Games this week" picture from `npm run graphics -- week` (see "Social media graphics") can go straight into the email.
- Keep it short and link to the website for the details.

**Add people**
- **Customers → Add Contacts**: add manually, upload a file (CSV) or paste a list; pick the list; set the permission. Only add people who asked for club emails ("Subscribed"). Never re-add someone who unsubscribed: GoDaddy handles unsubscribes and they must stay off.
- **People who sign up on the website** (the "Get the club newsletter" form at the bottom of every page): each sign-up is emailed to the club and kept in Netlify. GoDaddy can't take sign-ups from another website directly, so move them across every week or two:
  1. Netlify → the **stpatsgac** project → **Forms** → **newsletter** → **Download as CSV**. Open it and delete anything obviously fake (gibberish names, the same address many times).
  2. GoDaddy → **Email Marketing → Customers → Add Contacts → Upload an existing file**; choose the CSV, match the **name** and **email** columns, pick the list, and set the permission to **Subscribed (Double Opt-In)**. Each person then has to confirm by email before they join, so if someone signs up another person's address as a prank, that person never gets club emails (which also stops "this is spam" reports hurting the club's emails for everyone). Test it once with your own address to see what GoDaddy sends.
  3. Back in Netlify, delete the sign-ups you've uploaded (each one's **⋯ → Delete**), so the next download has only new people and their details don't sit in two places.
  Netlify's free plan takes 100 form messages a month across all the site's forms, plenty for a club.
- **Spam on the website forms:** every form has a hidden spam trap that bots fill in and people never see; Netlify drops those. Netlify's spam filter (Akismet) also moves suspicious messages to **Forms → Spam submissions** without emailing the club; check there now and then for real people caught by mistake. If bots ever get through in numbers, a "not a robot" check can be added to a form with `data-netlify-recaptcha="true"` and a `<div data-netlify-recaptcha="true"></div>` (ask a developer); it's off for now because it adds a hurdle for real people and loads Google's code.

**Who can use it:** whoever can log in to the club's GoDaddy account. To give someone else access without sharing the password, use **Quick Links → User Permissions** on the Email Marketing page.

## Privacy page

`src/pages/privacy.astro` explains what each form collects and where it goes. If you add a form, change a form's fields, start using a new service (for example a new mailing tool or shop) or change how long details are kept, update this page and its "Last updated" date in the same change. Every form should show the "How we use your details: Privacy" line.

## Member accounts (once member login is switched on)

Website accounts are in Supabase (docs/plans/member-login.md), separate from Foireann.

- **Newsletter sign-ups from accounts:** Supabase dashboard → **SQL Editor**, run:

  ```sql
  select u.email, p.full_name, p.newsletter_changed_at as subscribed
  from public.profiles p join auth.users u on u.id = p.id
  where p.newsletter_opt_in
  order by p.newsletter_changed_at;
  ```

  then **Download CSV** and upload it to GoDaddy Email Marketing as for the footer form (above). GoDaddy keeps one contact per email address, so someone who signed up both ways appears once. An account holder who unticks the box should also be unsubscribed in GoDaddy (Customers → find them → Unsubscribe).
- **Sign-in emails (before switching on):** Supabase dashboard → Authentication → Emails → Templates. Use the wording in `supabase/templates/sign-in.html` for both **Magic link** and **Confirm signup** (subject "Your St Pats sign-in link and code"), and `password-changed.html` for **Password changed**. Authentication → Sign In / Providers → Email: minimum password length 8, "letters and digits".
- **Make someone a club admin:** Table Editor → `club_admins` → Insert row → their `user_id` (from Authentication → Users).
- **Delete an account on request:** members can do it themselves (My account → Delete my account), or Authentication → Users → the user → Delete.

## Form emails (contact, volunteer, family membership)

Messages sent through the website's forms are stored in Netlify (**Forms** in the project dashboard) and emailed to whoever is set up under **Forms → Submission notifications**. To change who gets them (for example when a new PRO or registrar takes over), edit or add a notification there. An address outside the Netlify team must click a confirmation link before it receives anything.

Each email comes from `formresponses@netlify.com` with a subject saying which form it was. Press **Reply** to answer the person who filled it in.

## Search engines (turn on at launch)

The new site is live at **https://stpatsgac.com** (since 9 December 2026), but still tells Google not to list it. To let search engines in:

1. In `src/data/site.json`, change `"allowSearchIndexing": false` to `true`. This one setting removes both the `noindex` meta tag and the `X-Robots-Tag` header.
2. Commit, open a pull request and merge. `site` in `astro.config.mjs` is already `https://stpatsgac.com`, so page links and share images use the real address.

If naomh-padraig.com ever moves to the new site too, change `site` to that address, and set the GitHub repository variable `SITE_URL` (Settings → Secrets and variables → Actions → Variables) so the hourly shop check uses it. Until then the shop check uses `stpatsgac.netlify.app`, which serves the same site and keeps working.

---

## For developers and AI agents

- Read `../README.md` for the architecture: model classes in `src/domain`, data sources in `src/providers`, logic in `src/services`, wiring in `src/lib/services.ts`.
- Keep to that structure: new behaviour goes into a class in `domain/` or `services/`, not into page templates.
- Add or update tests for any logic change (`tests/unit/`, `tests/data/`, or a spec and page object in `tests/e2e/`; see `docs/TESTING.md`), and run `npx astro check`, `npm test` and `npm run test:e2e` before pushing.
- Content must be factual: don't invent results, names, prices or quotes.
