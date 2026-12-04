import { FamilyMembershipCalculator, type MembershipConfig } from '../domain/Membership';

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

  get pricesArePlaceholders(): boolean {
    return this.config.pricesArePlaceholders;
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
