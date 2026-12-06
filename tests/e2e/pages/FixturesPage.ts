import type { Locator } from '@playwright/test';
import { BasePage } from './BasePage';

/** /fixtures/ (live season) and /fixtures/<year>/ (past seasons). */
export class FixturesPage extends BasePage {
  protected readonly path = '/fixtures/';

  get teamFilter(): Locator {
    return this.page.locator('#team-filter');
  }

  get seasonSelect(): Locator {
    return this.page.locator('#season-select');
  }

  get upcomingSection(): Locator {
    return this.page.locator('#upcoming');
  }

  async showTeam(slug: string): Promise<void> {
    await this.teamFilter.selectOption(slug);
  }

  async chooseSeason(year: string): Promise<void> {
    await this.seasonSelect.selectOption({ label: year });
  }

  /** The team of every result still showing after filtering. */
  async visibleResultTeams(): Promise<string[]> {
    return this.page
      .locator('#results li[data-team]:visible')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-team') ?? ''));
  }
}
