/**
 * Service container: the one place that wires data files to services.
 * Pages and API endpoints ask for services here instead of reading files directly.
 */
import { getCollection } from 'astro:content';
import club from '../data/club.json';
import teams from '../data/teams.json';
import teamFilterConfig from '../data/team-filter.json';
import sponsors from '../data/sponsors.json';
import opponents from '../data/opponents.json';
import liveFixtures from '../data/fixtures.json';
import e2eFixtures from '../../tests/e2e/data/fixtures.json';
import e2eShop from '../../tests/e2e/data/shop.json';
import e2eMembership from '../../tests/e2e/data/membership.json';
import overrides from '../data/fixture-overrides.json';
import membership from '../data/membership.json';
import site from '../data/site.json';
import committee from '../data/committee.json';
import volunteering from '../data/volunteering.json';
import documents from '../data/documents.json';
import wellbeingData from '../data/wellbeing.json';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import type { TeamRecord } from '../domain/Team';
import type { MembershipConfig } from '../domain/Membership';
import type { StoryData } from '../domain/Story';
import { TeamService } from '../services/TeamService';
import { TeamFilter } from '../services/TeamFilter';
import { FixtureService, type FixturesFile } from '../services/FixtureService';
import { SeasonArchive } from '../services/SeasonArchive';
import type { FixtureOverrides } from '../services/FixtureOverrideApplier';
import { OpponentLogoLibrary } from '../services/graphics/OpponentLogoLibrary';
import { SponsorService } from '../services/SponsorService';
import { CommitteeService } from '../services/CommitteeService';
import { DocumentService } from '../services/DocumentService';
import type { DocumentsRecord } from '../domain/ClubDocument';
import type { WellbeingRecord } from '../domain/Wellbeing';
import type { CommitteeRecord } from '../domain/Committee';
import { NewsService } from '../services/NewsService';
import { MembershipService } from '../services/MembershipService';
import { SearchIndexing } from '../domain/SearchIndexing';
import { createShopService } from './shop';
import type { ProductRecord } from '../domain/Product';

/**
 * E2E_DATA=1 builds the site from the frozen test data in tests/e2e/data, with the date
 * fixed (E2E_NOW, default 15 June 2026) and a fixed shop, so the end-to-end tests always
 * see the same pages. Normal builds never set it.
 */
const E2E = process.env.E2E_DATA === '1';
const fixtures = E2E ? e2eFixtures : liveFixtures;
const now = E2E ? () => new Date(process.env.E2E_NOW ?? '2026-06-15T12:00:00') : undefined;

export type Club = typeof club;

export const clubInfo: Club = club;

/** Search engine indexing: off on the test domain (src/data/site.json). */
export const searchIndexing = new SearchIndexing(site);

export const teamService = new TeamService(teams as TeamRecord[]);

/** The "Select team" dropdown on the fixtures pages (src/data/team-filter.json). */
export const teamFilter = new TeamFilter(teamFilterConfig, (slug) => teamService.nameFor(slug));

export const fixtureService = new FixtureService(
  fixtures as FixturesFile,
  overrides as FixtureOverrides,
  club.countyListingName,
  now,
);

/** Past seasons, frozen in src/data/seasons/<year>.json (written by the sync when a new season starts). */
const pastSeasonFiles = Object.values(
  E2E
    ? import.meta.glob<FixturesFile>('../../tests/e2e/data/seasons/*.json', { eager: true, import: 'default' })
    : import.meta.glob<FixturesFile>('../data/seasons/*.json', { eager: true, import: 'default' }),
);

/** The live season plus every archived one, for the season selector and "previous seasons" links. */
export const seasonArchive = new SeasonArchive(
  fixtureService,
  pastSeasonFiles.map((f) => new FixtureService(f, { changes: [], added: [] }, club.countyListingName)),
);

export const sponsorService = new SponsorService(sponsors);

/** The Wellbeing page: safeguarding contacts, cardiac screening, first aid, support links. */
export const wellbeing: WellbeingRecord = wellbeingData;

/** Opponents' crests (src/data/opponents.json), shown next to their names in fixture lists. */
export const opponentLogos = new OpponentLogoLibrary(opponents.clubs);

/** Areas people can volunteer in (the Volunteer form and the "Volunteers wanted" graphic). */
export const volunteerAreas: { value: string; label: string }[] = volunteering.areas;

export const committeeService = new CommitteeService(committee as CommitteeRecord);

/** Club policies and forms; file sizes are read from public/ when the site is built. */
export const documentService = new DocumentService(documents as DocumentsRecord, (file) => {
  const full = path.join(process.cwd(), 'public', file);
  return existsSync(full) ? statSync(full).size : null;
});

/** Live fees (null until the committee sets them); the e2e build uses fixed test fees. */
export const membershipService = new MembershipService((E2E ? e2eMembership : membership) as MembershipConfig);

/** Shop: live GoDaddy products when GODADDY_PAT is set (.env locally, Netlify env in production). */
export const shopService = createShopService({
  fixture: E2E ? (e2eShop as ProductRecord[]) : undefined,
  token: import.meta.env.GODADDY_PAT ?? process.env.GODADDY_PAT,
  storeId: import.meta.env.GODADDY_STORE_ID ?? process.env.GODADDY_STORE_ID,
  maxAgeMs: import.meta.env.DEV ? 30_000 : undefined,
});

let newsService: NewsService | undefined;

/** News comes from the content collection, so it is loaded once, on first use. */
export async function getNewsService(): Promise<NewsService> {
  if (!newsService) {
    const entries = await getCollection('news');
    const data: StoryData[] = entries.map((e) => ({ slug: e.id, ...e.data }));
    newsService = new NewsService(data);
  }
  return newsService;
}
