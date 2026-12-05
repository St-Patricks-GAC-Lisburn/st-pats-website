import type { Locator } from '@playwright/test';
import { FixtureRow } from '../components/FixtureRow';
import { BasePage } from './BasePage';

export class HomePage extends BasePage {
  protected readonly path = '/';

  /** The first game in "Next up". */
  firstUpcomingGame(): FixtureRow {
    return new FixtureRow(this.page.locator('.fx--upcoming').first());
  }

  /** The Shop card in "Get involved". */
  get shopCard(): Locator {
    return this.page.locator('main a[href="/shop"]');
  }
}
