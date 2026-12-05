import { readdirSync } from 'node:fs';
import teams from '../../src/data/teams.json' with { type: 'json' };
import shopProducts from './data/shop.json' with { type: 'json' };

/** Every page the site builds from the e2e test data. */
const pastSeasons = readdirSync('tests/e2e/data/seasons').map((f) => f.replace('.json', ''));
const stories = readdirSync('src/content/news').map((f) => f.replace(/\.md$/, ''));

export const PAGES: string[] = [
  '/',
  '/teams/',
  ...teams.map((t) => `/teams/${t.slug}/`),
  '/fixtures/',
  ...pastSeasons.map((s) => `/fixtures/${s}/`),
  '/news/',
  ...stories.map((s) => `/news/${s}/`),
  '/join/',
  '/shop/',
  ...shopProducts.map((p) => `/shop/${p.slug}/`),
  '/club/',
  '/club/committee/',
  '/club/policies/',
  '/club/wellbeing/',
  '/sponsors/',
  '/contact/',
  '/volunteer/',
  '/thanks/',
];
