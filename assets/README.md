# Source images (not published)

Images the website itself never loads. Everything in `public/` is published with the site; this folder isn't, so large originals live here and only small web copies go into `public/`.

| Folder | What | Used by | Web copy |
| --- | --- | --- | --- |
| `brand/crest.png` | The club crest, full size: the master | Nothing at run time. Remake the sized crests from it if the crest ever changes | `public/images/crest-104.png` (header), `crest-144.png` (footer), `crest-275.png` (home, share images, phone icon), `favicon-64.png` (browser tab) |
| `opponents/*.png` | Other clubs' crests, 512 px square PNG, transparent background where possible. Listed in `src/data/opponents.json` (`"logo": "/opponents/<name>.png"` means `assets/opponents/<name>.png`) | The social media graphics (`npm run graphics`), drawn on your computer | `public/opponents/web/<name>.webp`, 72 px, for the crests in fixture lists. Made by `npm run crests` |

## Adding an opponent's crest
1. Get it from the county board club pages (antrim.gaa.ie/clubs, antrimlgfa.ie/clubs; men's and ladies' teams share a crest) or the club itself. Check it by eye. Never AI-made or redrawn.
2. Save it as `assets/opponents/<name>.png` and set `"logo": "/opponents/<name>.png"` for that club in `src/data/opponents.json`.
3. Run `npm run crests` to make the web copy, and commit both files. A unit test fails if a listed crest has no master here or no web copy.

Full steps: `docs/UPDATING.md`, "Social media graphics".

## Other images (published, in `public/`)
- `public/images/ground/`: drone photos of Kirkwoods Road for the home page slideshow (960 and 1600 px WebP, metadata stripped; originals stay off the repo, in the PRO's Pictures folder).
- `public/images/news/`: pictures shown on news stories (`<story>-1080.webp` and `-540.webp`).
- `public/sponsors/`: sponsor logos (sizes in `src/data/sponsors.json`).
- `public/documents/`: club policies and forms (listed in `src/data/documents.json`).
- Player photos only with the PRO's approval each time (see `AGENTS.md`). Strip metadata (location) from any photo before adding it.
