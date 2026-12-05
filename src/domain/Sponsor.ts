export interface SponsorRecord {
  name: string;
  url: string;
  /** Path under /public, e.g. /sponsors/bann-hire.jpg */
  logo: string;
  /** The logo file's size in pixels, so the page reserves space before it loads. */
  width: number;
  height: number;
  /** Optional tier for future use (e.g. main, pitchside). */
  tier?: string;
  /** Shown on every social media graphic (an agreement with the sponsor). The first one flagged is used. */
  onGraphics?: boolean;
}

export class Sponsor {
  constructor(public readonly record: SponsorRecord) {}

  get name(): string {
    return this.record.name;
  }

  get url(): string {
    return this.record.url;
  }

  get logo(): string {
    return this.record.logo;
  }

  /** Width that keeps the logo's shape at a given height. */
  widthAt(height: number): number {
    return Math.round((this.record.width / this.record.height) * height);
  }

  toJSON() {
    return this.record;
  }
}
