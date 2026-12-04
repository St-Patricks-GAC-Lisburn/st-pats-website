// @ts-check
import { defineConfig } from 'astro/config';
import { writeFile } from 'node:fs/promises';
import site from './src/data/site.json' with { type: 'json' };
import { SearchIndexing } from './src/domain/SearchIndexing.ts';

/**
 * Writes Netlify's `_headers` file after the build. While search indexing is off
 * (src/data/site.json), every response gets `X-Robots-Tag: noindex, nofollow`.
 * @returns {import('astro').AstroIntegration}
 */
function searchIndexingHeaders() {
  return {
    name: 'search-indexing-headers',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const headers = new SearchIndexing(site).netlifyHeaders();
        if (headers) await writeFile(new URL('_headers', dir), headers);
      },
    },
  };
}

// Static site: every page and API endpoint is generated at build time.
// Netlify (or any static host) serves the result from /dist.
export default defineConfig({
  site: 'https://stpatsgac.com',
  output: 'static',
  trailingSlash: 'ignore',
  integrations: [searchIndexingHeaders()],
});
