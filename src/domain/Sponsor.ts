export interface SponsorRecord {
  name: string;
  url: string;
  /** Path under /public, e.g. /sponsors/bann-hire.jpg */
  logo: string;
  /** Optional tier for future use (e.g. main, pitchside). */
  tier?: string;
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

  toJSON() {
    return this.record;
  }
}
