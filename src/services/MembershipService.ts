import { birthYears, FamilyMembershipCalculator, feesAreSet, type AgeGroup, type MembershipConfig } from '../domain/Membership';

export class MembershipService {
  constructor(private readonly config: MembershipConfig) {}

  get season(): string {
    return this.config.season;
  }

  get categories() {
    return this.config.categories;
  }

  get familyRules() {
    return this.config.familyRules;
  }

  /** False until the committee sets every fee for the season; the site then shows no prices. */
  get feesSet(): boolean {
    return feesAreSet(this.config);
  }

  /** Birth years for each age group this season, e.g. { juvenile: "born 2009 to 2016" }. */
  get birthYears(): Record<AgeGroup, string> {
    return birthYears(this.config.season);
  }

  get foireannUrl(): string {
    return this.config.foireannUrl;
  }

  calculator(): FamilyMembershipCalculator {
    return new FamilyMembershipCalculator(this.config);
  }

  /** The config the browser needs to run the same calculator in the family form. */
  clientConfig(): MembershipConfig {
    return this.config;
  }
}
