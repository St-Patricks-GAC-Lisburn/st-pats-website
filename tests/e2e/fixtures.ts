import { test as base } from '@playwright/test';
import { SiteApi } from './api/SiteApi';
import { NetlifyForm } from './components/NetlifyForm';
import { SitePage } from './pages/BasePage';
import { FixturesPage } from './pages/FixturesPage';
import { HomePage } from './pages/HomePage';
import { JoinPage } from './pages/JoinPage';
import { NewsPage } from './pages/NewsPage';
import { ProductPage, ShopPage } from './pages/ShopPage';
import { ShopPrototypePage } from './pages/ShopPrototypePage';
import { TeamPage } from './pages/TeamPage';

/**
 * Specs import `test` and `expect` from here, not from @playwright/test, and ask for the
 * page objects they need: `test('…', async ({ fixturesPage }) => …)`.
 */
type SiteFixtures = {
  sitePage: SitePage;
  homePage: HomePage;
  fixturesPage: FixturesPage;
  teamPage: TeamPage;
  joinPage: JoinPage;
  shopPage: ShopPage;
  productPage: ProductPage;
  shopPrototype: ShopPrototypePage;
  newsPage: NewsPage;
  netlifyForm: NetlifyForm;
  api: SiteApi;
};

export const test = base.extend<SiteFixtures>({
  sitePage: async ({ page }, use) => use(new SitePage(page)),
  homePage: async ({ page }, use) => use(new HomePage(page)),
  fixturesPage: async ({ page }, use) => use(new FixturesPage(page)),
  teamPage: async ({ page }, use) => use(new TeamPage(page)),
  joinPage: async ({ page }, use) => use(new JoinPage(page)),
  shopPage: async ({ page }, use) => use(new ShopPage(page)),
  productPage: async ({ page }, use) => use(new ProductPage(page)),
  shopPrototype: async ({ page }, use) => use(new ShopPrototypePage(page)),
  newsPage: async ({ page }, use) => use(new NewsPage(page)),
  netlifyForm: async ({ page }, use) => use(new NetlifyForm(page)),
  api: async ({ request }, use) => use(new SiteApi(request)),
});

export { expect } from '@playwright/test';

/** Skips a test on the phone project: for checks whose result is the same at every screen size. */
export function desktopOnly(reason = 'the same at both sizes; check once'): void {
  test.skip(test.info().project.name !== 'desktop', reason);
}
