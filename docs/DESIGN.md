# Design

How the site looks, and where to change it. Agents: change tokens and components, not one-off styles in pages.

## Principles
- **Mobile first.** Most visitors come from Facebook and Instagram on phones. Check every change at 390px; no sideways scrolling; tap targets at least 44px.
- **One bold element:** the home page hero (drone photos of Kirkwoods Road under a navy tint) and scoreboard-style scores. Page headings use faint pitch markings drawn to scale with the crest faded in the centre. Everything else stays quiet.
- **Avoid:** all-caps eyebrow labels, arrows on buttons, identical shadowed cards, scattered entrance animations. The only continuous motion is the home hero slideshow (slow drift and dissolve every 7 s) and the sponsor strip (right to left, pauses on hover); both stop for reduced motion.
- **Player photos only with the PRO's approval** (already on the club's Facebook with parents' permission). Product photos only when approved (the "Website photo OK" category in GoDaddy).
- **Accessible:** WCAG 2.1 AA. The e2e suite runs axe on every page; contrast ratios are noted next to the tokens.

## Tokens (`src/styles/global.css`, `:root`)
| Token | Value | Use |
| --- | --- | --- |
| `--navy` / `--navy-deep` | #063450 / #04263b | Headings, header, buttons, score boxes |
| `--yellow` / `--yellow-deep` | #ffcf51 / #f2b92a | Sash, primary button, highlights |
| `--sky` | #3d8fd1 | Crest blue, decoration only |
| `--sky-text` | #2a73b0 | Blue small text (5.0:1 on white) |
| `--mist` | #eef3f8 | Soft panels |
| `--line` | #d5dfe9 | Borders and dividers (not text) |
| `--quiet-large` | #7a90a6 | Large decorative text (3.3:1) |
| `--ink` / `--ink-soft` | #0b2236 / #4a5d6e | Body text / secondary text |
| `--win` / `--loss` / `--draw` | #1f7a4d / #b3372b / #6b7785 | Result badges |
| `--font-display` | Barlow Condensed | Headings, scores, numbers |
| `--font-body` | Inter | Body text |
| `--step--1` … `--step-4` | type scale | Font sizes |
| `--radius-s` / `--radius-m` | 6px / 12px | Corners |
| `--wrap` / `--gutter` | 1120px / fluid | Page width and side padding |

## Components (`src/components/`)
| Component | Where |
| --- | --- |
| `SiteHeader`, `SiteFooter`, `SponsorMarquee` | Every page (via `src/layouts/BaseLayout.astro`) |
| `PageHead`, `PitchLines` | Page title band: pitch markings to scale (145 x 90 m) with the crest faded in the centre |
| `GroundSlideshow` | Home hero: drone photos, CSS-only drift and dissolve |
| `TeamCrest` | Our crest or the opponent's (or initials) beside each team in fixture rows |
| `FixtureRow`, `LeagueTableView`, `FixturesSeason` | Fixtures, results, tables, season pages |
| `StoryCard` | News lists |
| `TeamGroups` | Teams list |

## Images
- **Source images that aren't published** live in `assets/` (see `assets/README.md`): the master crest and the full-size opponent crests.
- **Crest:** `assets/brand/crest.png` is the master. Sized copies are used on pages: `crest-104.png` (header), `crest-144.png` (footer), `crest-275.png` (home, share images, phone icon), `favicon-64.png` (browser tab). Remake them from the master if the crest changes.
- **Share images** (1200×630) are drawn at build time by `ShareImageRenderer`: `/og/site.png` for most pages, `/og/news/<slug>.png` per story. No photos of people.
- **Photos:** home slideshow in `public/images/ground/`, story pictures in `public/images/news/` (WebP, two sizes, metadata stripped). Player photos only with the PRO's approval.
- Give every `<img>` its `width` and `height` so the page doesn't jump while it loads (sponsor logos: `width`/`height` in `sponsors.json`).
- The two fonts used at the top of every page (Inter 400, Barlow Condensed 700) are preloaded in `BaseLayout`.

## Changing the look
1. Colours, fonts, sizes: edit the tokens in `global.css`. Keep the contrast notes true (check with `npm run test:a11y`).
2. A component's look: edit its `<style>` block (scoped to that component).
3. A new page: use `BaseLayout` and `PageHead`, and add it to `tests/e2e/routes.ts`.
4. Check at 390px and 1366px: `npm run test:pages` (and `npm run screenshots -- <page>` to look by eye; the output isn't committed).
