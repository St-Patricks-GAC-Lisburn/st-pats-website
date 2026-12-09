import type { Locator } from '@playwright/test';
import { BasePage } from './BasePage';

/** The Last Man Standing prototype (/lms-prototype/): pretend sign-in, board, organiser screen and simulator. */
export class LmsPrototypePage extends BasePage {
  protected readonly path = '/lms-prototype/';

  get message(): Locator {
    return this.page.locator('#lms-message');
  }

  get app(): Locator {
    return this.page.locator('#lms-app');
  }

  get phase(): Locator {
    return this.page.locator('.lms-phase');
  }

  get counts(): Locator {
    return this.page.locator('.lms-counts');
  }

  get prize(): Locator {
    return this.page.locator('.lms-prize');
  }

  get winners(): Locator {
    return this.page.locator('.lms-winners');
  }

  get boardRows(): Locator {
    return this.page.locator('.lms-all .lms-row');
  }

  get pickedList(): Locator {
    return this.page.locator('.lms-picked li');
  }

  /** Rows of the "Every pick so far" table, one per entry. */
  get historyRows(): Locator {
    return this.page.locator('.lms-history tbody tr');
  }

  get scoreRows(): Locator {
    return this.page.locator('.score-row');
  }

  /** "This week", "Every pick" or "Organiser". */
  async openTab(name: string): Promise<void> {
    await this.page.getByRole('tab', { name }).click();
  }

  /** The organiser opens the competition (the page starts with none running). */
  async startCompetition(): Promise<void> {
    await this.signInAs('Organiser');
    await this.press('Start Last Man Standing');
  }

  async signInAs(label: string): Promise<void> {
    await this.page.getByLabel('Signed in as').selectOption({ label });
  }

  /** A simulator or organiser button, by its text. */
  async press(name: string | RegExp): Promise<void> {
    await this.page.getByRole('button', { name }).click();
  }

  entry(label: string): Locator {
    return this.page.locator('.lms-entry', { has: this.page.getByRole('heading', { name: label, exact: true }) });
  }

  /** Picks a team by its short code (ARS) for one entry. */
  async pick(entryLabel: string, team: string): Promise<void> {
    const entry = this.entry(entryLabel);
    await entry.getByRole('combobox').selectOption(team);
    await entry.getByRole('button', { name: 'Save pick' }).click();
  }

  boardRow(label: string): Locator {
    return this.boardRows.filter({ hasText: new RegExp(`^${label} `) });
  }

  /** Types a final score into the organiser's form for every match of the matchweek. */
  async finishEveryMatch(score: (home: string, away: string) => [number, number]): Promise<void> {
    await this.page.getByText('Type a score by hand').click();
    const count = await this.scoreRows.count();
    for (let i = 0; i < count; i++) {
      const row = this.scoreRows.nth(i);
      const [home, away] = (await row.locator('.team-chip').allTextContents()) as [string, string];
      const [h, a] = score(home, away);
      await row.locator('[data-role="home"]').fill(String(h));
      await row.locator('[data-role="away"]').fill(String(a));
      await row.locator('[data-role="status"]').selectOption('finished');
      await row.getByRole('button', { name: 'Save score' }).click();
      await this.page.getByText('Type a score by hand').click();
    }
  }
}
