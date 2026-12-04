import { Sponsor, type SponsorRecord } from '../domain/Sponsor';

export class SponsorService {
  private readonly sponsors: Sponsor[];

  constructor(records: SponsorRecord[]) {
    this.sponsors = records.map((r) => new Sponsor(r));
  }

  all(): Sponsor[] {
    return [...this.sponsors];
  }

  get count(): number {
    return this.sponsors.length;
  }
}
