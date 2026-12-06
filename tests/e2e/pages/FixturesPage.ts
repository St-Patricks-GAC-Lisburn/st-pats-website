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

  /** The visible label of the team dropdown. */
  get teamFilterLabel(): Locator {
    return this.page.locator('label[for="team-filter"]');
  }

  /** The dropdown's groups and their choices, in order, e.g. [{ label: 'Men and boys', options: ['Senior Men', …] }]. */
  async teamGroups(): Promise<{ label: string; options: string[] }[]> {
    return this.teamFilter.locator('optgroup').evaluateAll((groups) =>
      groups.map((g) => ({ label: (g as HTMLOptGroupElement).label, options: [...g.querySelectorAll('option')].map((o) => o.textContent?.trim() ?? '') })),
    );
  }

  /** The heading of every league table still showing after filtering. */
  async visibleTableHeadings(): Promise<string[]> {
    return this.page.locator('#tables [data-team]:visible figcaption').allTextContents();
  }

  /** The team of every result still showing after filtering. */
  async visibleResultTeams(): Promise<string[]> {
    return this.page
      .locator('#results li[data-team]:visible')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-team') ?? ''));
  }
}
