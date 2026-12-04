export interface MembershipCategory {
  id: string;
  name: string;
  /** Annual fee in pounds. */
  price: number;
  description?: string;
}

export interface FamilyRules {
  /** Minimum number of family members before the family discount applies. */
  minMembers: number;
  /** e.g. 0.2 for 20% off. */
  discountRate: number;
  /** No family pays more than this, in pounds. */
  cap: number;
}

export interface MembershipConfig {
  season: string;
  /** True while the fees are examples and the committee has not set real prices. */
  pricesArePlaceholders: boolean;
  categories: MembershipCategory[];
  familyRules: FamilyRules;
  foireannUrl: string;
}

export interface FamilyMemberInput {
  name: string;
  categoryId: string;
  /** ISO date, yyyy-mm-dd. Lets the registrar find the right person on Foireann. */
  dateOfBirth?: string;
}

export interface FamilyQuoteLine {
  name: string;
  category: string;
  price: number;
}

export interface FamilyQuote {
  lines: FamilyQuoteLine[];
  subtotal: number;
  discount: number;
  capReduction: number;
  total: number;
  discountApplied: boolean;
  capApplied: boolean;
}

/**
 * Works out what a family pays: the full fees, less the family discount,
 * never more than the family cap. Runs in the browser (family form) and in tests.
 */
export class FamilyMembershipCalculator {
  constructor(private readonly config: MembershipConfig) {}

  quote(members: FamilyMemberInput[]): FamilyQuote {
    const lines = members.map((m) => {
      const category = this.category(m.categoryId);
      return { name: m.name.trim() || 'Member', category: category.name, price: category.price };
    });

    const subtotal = round2(lines.reduce((sum, l) => sum + l.price, 0));
    const { minMembers, discountRate, cap } = this.config.familyRules;

    const discountApplied = lines.length >= minMembers;
    const discount = discountApplied ? round2(subtotal * discountRate) : 0;
    const afterDiscount = round2(subtotal - discount);

    const capApplied = discountApplied && afterDiscount > cap;
    const total = capApplied ? cap : afterDiscount;

    return {
      lines,
      subtotal,
      discount,
      capReduction: capApplied ? round2(afterDiscount - cap) : 0,
      total,
      discountApplied,
      capApplied,
    };
  }

  private category(id: string): MembershipCategory {
    const found = this.config.categories.find((c) => c.id === id);
    if (!found) throw new Error(`Unknown membership category: ${id}`);
    return found;
  }
}

/**
 * One family's registration as sent to the club: checks the details and writes
 * the plain-text summary that arrives in the registrar's email. Runs in the
 * browser (family form) and in tests.
 */
export class FamilyRegistration {
  constructor(
    private readonly config: MembershipConfig,
    public readonly members: FamilyMemberInput[],
  ) {}

  quote(): FamilyQuote {
    return new FamilyMembershipCalculator(this.config).quote(this.members);
  }

  /** Problems to fix before sending, in plain English; empty when the registration is complete. */
  problems(today: Date = new Date()): string[] {
    const issues: string[] = [];
    if (this.members.length === 0) issues.push('Add at least one family member.');
    this.members.forEach((m, i) => {
      const who = m.name.trim() || `Family member ${i + 1}`;
      if (!m.name.trim()) issues.push(`Enter a full name for family member ${i + 1}.`);
      const dob = FamilyRegistration.parseDate(m.dateOfBirth);
      if (!dob) issues.push(`Enter a date of birth for ${who}.`);
      else if (dob > today) issues.push(`${who}'s date of birth is in the future.`);
      else if (today.getFullYear() - dob.getFullYear() > 110) issues.push(`Check ${who}'s date of birth.`);
    });
    return issues;
  }

  /** Age on 31 December of the membership season, which is how GAA age grades work. */
  ageInSeason(dateOfBirth: string | undefined): number | null {
    const dob = FamilyRegistration.parseDate(dateOfBirth);
    const season = Number.parseInt(this.config.season, 10);
    if (!dob || !Number.isFinite(season)) return null;
    return season - dob.getFullYear();
  }

  /** The members and price as plain text for the email, one member per line. */
  summary(): string {
    const q = this.quote();
    const gbp = (n: number) => `£${n.toFixed(2)}`;
    const memberLines = this.members.map((m, i) => {
      const age = this.ageInSeason(m.dateOfBirth);
      const dob = m.dateOfBirth ? FamilyRegistration.ukDate(m.dateOfBirth) : 'no date of birth';
      const line = q.lines[i];
      return `${i + 1}. ${line.name}, born ${dob}${age !== null ? ` (age ${age} on 31 Dec ${this.config.season})` : ''}, ${line.category}, ${gbp(line.price)}`;
    });
    const priceLines = [`Subtotal: ${gbp(q.subtotal)}`];
    if (q.discountApplied) priceLines.push(`Family discount (${Math.round(this.config.familyRules.discountRate * 100)}%): -${gbp(q.discount)}`);
    if (q.capApplied) priceLines.push(`Family cap of ${gbp(this.config.familyRules.cap)}: -${gbp(q.capReduction)}`);
    priceLines.push(`Total quoted: ${gbp(q.total)}${this.config.pricesArePlaceholders ? ' (example fees, not yet confirmed by the committee)' : ''}`);
    return [...memberLines, '', ...priceLines].join('\n');
  }

  private static parseDate(value: string | undefined): Date | null {
    const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return null;
    const [y, m, d] = match.slice(1).map(Number);
    const date = new Date(y, m - 1, d);
    // Rejects impossible dates such as 2015-02-30, which Date would roll into March.
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
  }

  /** "2015-03-12" → "12/03/2015" */
  private static ukDate(iso: string): string {
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
