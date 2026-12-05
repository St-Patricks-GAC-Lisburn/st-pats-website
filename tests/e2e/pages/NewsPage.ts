import { BasePage } from './BasePage';

/** /news/: the news archive. */
export class NewsPage extends BasePage {
  protected readonly path = '/news/';

  /** The address of the newest story. */
  async firstStoryPath(): Promise<string> {
    const href = await this.page.locator('.story__title a').first().getAttribute('href');
    if (!href) throw new Error('No story link on the news page');
    return href;
  }
}
