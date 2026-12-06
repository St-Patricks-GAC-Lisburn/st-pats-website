import type { Locator } from '@playwright/test';

/** One game in a fixtures or results list (src/components/FixtureRow.astro). */
export class FixtureRow {
  constructor(readonly root: Locator) {}

  get scores(): Locator {
    return this.root.locator('.fx__s');
  }

  /** "Won", "Lost" or "Drew". */
  get outcomeBadge(): Locator {
    return this.root.locator('.fx__badge');
  }

  /** "Home · venue" or "Away · venue" (and walkover notes). */
  get venueLine(): Locator {
    return this.root.locator('.fx__venue').last();
  }

  get ourCrestImage(): Locator {
    return this.root.locator('.fx__team.is-us .crest img');
  }

  get opponentCrest(): Locator {
    return this.root.locator('.fx__team:not(.is-us) .crest');
  }
}
