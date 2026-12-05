# Contributing

Thanks for helping with the club website. Content-only changes (news, fixtures, committee, shop settings) are described step by step in `docs/UPDATING.md`. This page covers how changes get from your computer to the live site.

## How a change goes live
1. **Branch from an up-to-date `main`, every time:**
   ```bash
   git switch main && git pull
   git switch -c short-description
   ```
   Never commit straight to `main`, and never reuse a branch after it's merged: GitHub deletes merged branches automatically, so the next change always starts from a fresh cut of `main`.
2. **Make the change**, then run the checks locally:
   ```bash
   npx astro check      # types
   npm test             # unit and data tests
   npm run test:e2e     # end-to-end and accessibility (builds the site with frozen test data)
   ```
3. **Push and open a pull request** on GitHub. Fill in the template.
4. **Checks run automatically:**
   - *Type check and unit tests*: required.
   - *End-to-end and accessibility*: required.
   - *Lighthouse*: warning only, never blocks.
   - **Netlify deploy preview**: a link to the site with your change, posted on the pull request. Check it on your phone.
5. **Review and merge.** When the required checks are green, a maintainer merges. **Merging into `main` deploys the live site** within a couple of minutes.

Scheduled jobs also commit to `main` on their own: the fixtures sync (every 4 hours, when the county data changes) and the archive of a finished season. The hourly shop check only triggers a Netlify rebuild; it never commits.

## Ground rules
See `AGENTS.md` (written for AI agents, but it applies to everyone): the code structure, no invented facts, player photos only with the PRO's approval, no contact details, mobile first, secrets never committed.

## Access
The repository belongs to the GitHub organisation **St-Patricks-GAC-Lisburn**. Ask an owner to invite you (organisation → People → Invite member).
