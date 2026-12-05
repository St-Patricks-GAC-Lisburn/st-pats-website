import AxeBuilder from '@axe-core/playwright';
import type { Locator, Page, Response } from '@playwright/test';
import { SiteHeader } from '../components/SiteHeader';

/**
 * What every page of the site has: the header, one main heading, the page title and the
 * share-image tags. Page objects extend this; specs never use raw selectors.
 */
export abstract class BasePage {
  readonly header: SiteHeader;

  /** The browser page, for assertions that wait (toHaveURL, toHaveTitle). */
  constructor(readonly page: Page) {
    this.header = new SiteHeader(page);
  }

  /** The address this page object opens by default. */
  protected abstract readonly path: string;

  async open(path: string = this.path): Promise<Response | null> {
    return this.page.goto(path);
  }

  get heading(): Locator {
    return this.page.locator('h1');
  }

  get shareImageTag(): Locator {
    return this.page.locator('meta[property="og:image"]');
  }

  get twitterCardTag(): Locator {
    return this.page.locator('meta[name="twitter:card"]');
  }

  /** How many pixels the page is wider than the screen (0 means no sideways scroll). */
  async sidewaysScroll(): Promise<number> {
    return this.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  }

  /** Collects console errors and uncaught exceptions from now on. */
  watchForErrors(): string[] {
    const errors: string[] = [];
    this.page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    this.page.on('pageerror', (e) => errors.push(e.message));
    return errors;
  }

  /** Every link on the page that stays on this site, as paths. */
  async internalLinkPaths(origin: string): Promise<string[]> {
    const hrefs = await this.page.locator('a[href]').evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
    return hrefs.map((h) => new URL(h)).filter((u) => u.origin === origin).map((u) => u.pathname);
  }

  /** axe-core WCAG 2.1 A/AA issues of serious or critical impact, one line each. */
  async accessibilityProblems(): Promise<string[]> {
    const { violations } = await new AxeBuilder({ page: this.page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    return violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.impact} ${v.id}: ${v.help} (${v.nodes.length}x, e.g. ${v.nodes[0]?.target.join(' ')})`);
  }
}

/** Any page by its address, for checks that run on every page. */
export class SitePage extends BasePage {
  protected readonly path = '/';
}
