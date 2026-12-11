# Plan: member login

Status: **first version built and tested locally** (branch `member-login`, 11 December 2026). Nothing here changes the live site until the committee agrees and the page is switched on.

## Why

A website account for club members and supporters, separate from Foireann (Foireann stays the official membership register). It is the base for everything that needs to know who someone is: Last Man Standing and other fundraisers, "Your orders", and later the club's own shop.

## What a member can do (first version)

- **Sign in three ways** (one page: "Sign in or create an account"):
  - **Email and password**, for members who have set a password.
  - **Email link**: "Email me a sign-in link and code", then click the link (any device).
  - **6-digit code** from the same email, typed on the page (handy when the email is on a phone).
  New members and anyone who has forgotten their password use the link or code.
- **Set or change a password** in My account, behind a **Change password** button (8 or more characters, with a letter and a number). Supabase emails the member when it changes.
- **First sign-in:** give your name and confirm you're 18 or over (parents hold accounts for children; no under-18 accounts).
- **My account:** see your name and email, change your name, sign out.
- **Delete my account:** removes the account and its details (UK GDPR right to erasure).
- **Club newsletter:** a tick box at first sign-in (optional) and in My account. One setting per account, so a member is never on the list twice.
- **Top right of every page:** "Sign in" when signed out; signed in, the member's first name (initials on narrow screens) with a menu: My account, Sign out.
- **Footer newsletter box:** signed in and subscribed, it says so (with a link to change it); signed in and not subscribed, one button: "Send me the club newsletter"; signed out, the usual form.
- **Later sections** (not in this version): "My fundraisers" (Last Man Standing entries), "My orders".

Not in this version: Google sign-in (planned next), Facebook sign-in, admin screens (club admins are set in the database by hand for now).

## Who sees what

- Anyone: the sign-in form. Nothing about other members.
- A signed-in member: only their own details.
- Club admins (a separate admin list, never something a member can set on themselves): later admin screens.
- Enforced in the database (Supabase row-level security), not only hidden on the page.

## How it works

| Part | Choice |
| --- | --- |
| Logins and database | **Supabase** (free plan). Project "St Patricks GAC website" under Johny's account for now; moved to the club's account later. |
| Sign-in | Supabase email link (magic link), back to `/account/`. Implicit flow, so a link asked for on a laptop also works when opened on a phone. One link per person per minute on the live site (Supabase's limit); the page explains it. |
| Website | Static Astro pages; `/account/` talks to Supabase from the browser with the **public** project address and anon key (made to be public; the database rules do the protecting). The **service_role** key is never used in the browser or committed. |
| Switch | The `/account/` page is only built when `PUBLIC_SUPABASE_URL` is set. Live site: not set until launch, so nothing shows. |
| Emails | Local: caught by Supabase's local mail viewer (Mailpit), nothing reaches a real inbox. Live: Supabase's sign-in emails at first, then Resend from a club address (needs DNS records, with Johny's go-ahead). |

### Data

- `profiles`: one row per member: `id` (the login's id), `full_name`, `adult_confirmed_at`, `created_at`, `updated_at`. Created automatically when someone first signs in.
- `profiles.newsletter_opt_in` and `newsletter_changed_at` (set by the database). `newsletter_subscribers()`: the list (email, name, when), for club admins only.
- `club_admins`: the ids of club admins. Only readable by admins; never writable from the website.
- Rules: a member can read and update only their own profile, and can't change `id` or timestamps; nobody can read anyone else's; nobody can make themselves an admin.

## Testing (test first)

| Level | What | How |
| --- | --- | --- |
| Unit (Vitest) | Email and name checks, the account flow (signed out → link sent → needs profile → signed in), with a fake login provider | `npm test` |
| Database (pgTAP) | Row-level security: own profile only, can't read others, can't become admin, profile made on first sign-in, delete removes it | `npx supabase test db` |
| Browser (Playwright) | Ask for a link → read the email in the local mail viewer → open the link → name and 18+ → my account → change name → sign out → sign back in → delete account. Phone and desktop sizes, accessibility. | `npm run test:e2e:auth` (needs Docker and `npx supabase start`) |

Test email addresses (all caught locally, never delivered): `member.one@example.com`, `member.two@example.com`, `parent.three@example.com`, `admin.four@example.com`, `not.a.member@example.com`.

The existing `npm run test:e2e` keeps working without Docker: the account specs only run in `test:e2e:auth`.

## Steps

1. Supabase CLI as a dev dependency; `supabase/config.toml` for local (site URL `http://localhost:4322`, the e2e preview on 4400 as an allowed redirect).
2. Database: write the pgTAP tests, then the migration (`profiles`, `club_admins`, rules, trigger) until they pass.
3. Code: `src/domain/Member.ts` (checks), `src/providers/auth/` (Supabase and fake providers behind one interface), `src/services/AccountService.ts` (the flow). Unit tests first.
4. Page: `/account/` (sign in, check your email, first-time details, my account, delete). Browser tests first, with a Mailpit helper that reads the link from the local mail viewer.
5. Docs: UPDATING (how admins are added, how to switch it on), TESTING (running the auth tests), PROGRESS.
6. Later, with Johny: link the live project, apply the migration (`npx supabase db push`), set the Netlify variables, configure sign-in emails, privacy page section, then switch on.

## Running it locally

1. Start Docker Desktop, then `npx supabase start` (first time: downloads the images). This project uses ports 56420–56429 so it can run beside other local Supabase projects.
2. `npm run supabase:env` writes the local address and public key to `.env.local` (git ignores it).
3. `npm run dev`, then http://localhost:4322/account/. Sign-in emails appear in the local mail viewer, http://127.0.0.1:56424, never in a real inbox. Use any address, e.g. `member.one@example.com`.
4. The local Supabase dashboard (tables, logins) is at http://127.0.0.1:56423.
5. `npx supabase stop` when done.

## Decisions taken (change any)

- Open sign-up: anyone with an email can make an account (needed for fundraisers). Admin rights are separate.
- 18+ only; parents hold accounts for children.
- Email link, 6-digit code and password (Johny, 11 Dec 2026); Google sign-in to follow.
