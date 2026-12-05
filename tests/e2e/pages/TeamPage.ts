import type { Locator } from '@playwright/test';
import { FixtureRow } from '../components/FixtureRow';
import { BasePage } from './BasePage';

/** /teams/<slug>/ */
export class TeamPage extends BasePage {
  protected readonly path = '/teams/';

  async openTeam(slug: string): Promise<void> {
    await this.open(`/teams/${slug}/`);
  }

  firstWalkover(): FixtureRow {
    return new FixtureRow(this.page.locator('.fx', { hasText: 'Walkover' }).first());
  }

  previousSeasonLink(year: string): Locator {
    return this.page.locator('.seasons').getByRole('link', { name: year });
  }
}
