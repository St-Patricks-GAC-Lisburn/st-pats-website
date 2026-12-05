import { defineCollection } from 'astro:content';
import { z } from 'astro/zod';
import { glob } from 'astro/loaders';

// Each news story is one Markdown file in src/content/news/.
// File name = the story's web address, e.g. 2026-11-senior-season-review.md → /news/2026-11-senior-season-review
const news = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/news' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    author: z.string().default('St Pats PRO'),
    summary: z.string(),
    type: z.enum(['match-report', 'club-news', 'fundraising', 'awards', 'history', 'notice']),
    teams: z.array(z.string()).default([]),
    /** Where the story first appeared, e.g. the club's Facebook post. Kept as a record; not shown on the site. */
    source: z.string().url().optional(),
    /** Link to the story's photos on Facebook; shows a "See the photos on Facebook" button. */
    photos: z.string().url().optional(),
    /** A poster or picture shown under the summary: a 1080px WebP in public/images/news/ with a -540 copy for phones. */
    image: z.string().regex(/^\/images\/news\/.+-1080\.webp$/).optional(),
    /** What the image shows, for screen readers. Required with image. */
    imageAlt: z.string().optional(),
    /** true hides the story from the site (lists, its page, the API) without deleting it. */
    draft: z.boolean().default(false),
  }),
});

export const collections = { news };
