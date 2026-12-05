import { Sponsor, type SponsorRecord } from '../domain/Sponsor';

export class SponsorService {
  private readonly sponsors: Sponsor[];

  constructor(records: SponsorRecord[]) {
    this.sponsors = records.map((r) => new Sponsor(r));
  }

  all(): Sponsor[] {
    return [...this.sponsors];
  }

  /** The sponsor whose logo goes on the social media graphics, if any. */
  onGraphics(): Sponsor | undefined {
    return this.sponsors.find((s) => s.record.onGraphics);
  }

  get count(): number {
    return this.sponsors.length;
  }
}
