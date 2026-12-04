export interface SiteSettings {
  /**
   * false while the site is on the test domain (stpatsgac.com), so it doesn't compete
   * with the live naomh-padraig.com in Google. Set to true at launch.
   */
  allowSearchIndexing: boolean;
}

/**
 * Whether search engines may index the site. One setting drives both the
 * `<meta name="robots">` tag on every page and the `X-Robots-Tag` header
 * (which also covers the JSON API, images and other non-HTML files).
 */
export class SearchIndexing {
  constructor(private readonly settings: SiteSettings) {}

  get allowed(): boolean {
    return this.settings.allowSearchIndexing === true;
  }

  /** Content for `<meta name="robots">`, or null to leave the tag out. */
  get metaRobots(): string | null {
    return this.allowed ? null : 'noindex, nofollow';
  }

  /** A Netlify `_headers` file, or an empty string when indexing is allowed. */
  netlifyHeaders(): string {
    if (this.allowed) return '';
    return ['/*', '  X-Robots-Tag: noindex, nofollow', ''].join('\n');
  }
}
