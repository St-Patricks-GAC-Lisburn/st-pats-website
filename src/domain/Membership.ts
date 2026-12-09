/**
 * Foireann's age rule, by age on 1 January of the season: under 10 is U10 (Fundamentals to
 * U10); 10th birthday before 1 January and 18th birthday on or after it is juvenile (U12 to
 * U18); otherwise adult.
 */
export type AgeGroup = 'u10' | 'juvenile' | 'adult';

export const AGE_GROUP_LABEL: Record<AgeGroup, string> = {
  u10: 'U10',
  juvenile: 'Juvenile (U12 – U18)',
  adult: 'Adult',
};

export interface MembershipCategory {
  id: string;
  name: string;
  /** Which members this type is for, by Foireann's 1 January age rule. */
  ageGroup: AgeGroup;
  /** Annual fee in pounds, or null until the committee sets it. */
  price: number | null;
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

/** The age group for a date of birth (yyyy-mm-dd) in a season, or null for a missing or impossible date. */
export function ageGroupFor(dateOfBirth: string | undefined, season: string): AgeGroup | null {
  const match = dateOfBirth?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const year = Number.parseInt(season, 10);
  if (!match || !Number.isFinite(year)) return null;
  const [y, m, d] = match.slice(1).map(Number);
  const birthday = (age: number) => new Date(y + age, m - 1, d);
  if (new Date(y, m - 1, d).getMonth() !== m - 1) return null;
  const jan1 = new Date(year, 0, 1);
  if (birthday(10) > jan1) return 'u10';
  if (birthday(18) < jan1) return 'adult';
  return 'juvenile';
}

/** Birth years for each age group in a season, e.g. 2027: U10 2017 or later, juvenile 2009 to 2016, adult 2008 or earlier. */
export function birthYears(season: string): Record<AgeGroup, string> {
  const year = Number.parseInt(season, 10);
  return {
    u10: `born ${year - 10} or later`,
    juvenile: `born ${year - 18} to ${year - 11}`,
    adult: `born ${year - 19} or earlier`,
  };
}

/** True once the committee has set every fee for the season. */
export function feesAreSet(config: MembershipConfig): boolean {
  return config.categories.length > 0 && config.categories.every((c) => c.price !== null);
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
    if (!feesAreSet(this.config)) throw new Error(`The ${this.config.season} fees are not set yet`);
    const lines = members.map((m) => {
      const category = this.category(m.categoryId);
      return { name: m.name.trim() || 'Member', category: category.name, price: category.price ?? 0 };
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
      else {
        const group = ageGroupFor(m.dateOfBirth, this.config.season);
        const category = this.config.categories.find((c) => c.id === m.categoryId);
        if (group && category && category.ageGroup !== group) {
          issues.push(`${who} is a${group === 'adult' ? 'n' : ''} ${AGE_GROUP_LABEL[group]} member for ${this.config.season}: choose a matching membership.`);
        }
      }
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
    const gbp = (n: number) => `£${n.toFixed(2)}`;
    if (!feesAreSet(this.config)) {
      const { minMembers, discountRate, cap } = this.config.familyRules;
      const memberLines = this.members.map((m, i) => `${i + 1}. ${this.describe(m)}, ${this.categoryName(m.categoryId)}`);
      const note = `Price: to be confirmed by the registrar (the ${this.config.season} fees aren't set yet; families of ${minMembers} or more get ${Math.round(discountRate * 100)}% off, and no family pays more than ${gbp(cap)}).`;
      return [...memberLines, '', note].join('\n');
    }
    const q = this.quote();
    const memberLines = this.members.map((m, i) => `${i + 1}. ${this.describe(m)}, ${q.lines[i].category}, ${gbp(q.lines[i].price)}`);
    const priceLines = [`Subtotal: ${gbp(q.subtotal)}`];
    if (q.discountApplied) priceLines.push(`Family discount (${Math.round(this.config.familyRules.discountRate * 100)}%): -${gbp(q.discount)}`);
    if (q.capApplied) priceLines.push(`Family cap of ${gbp(this.config.familyRules.cap)}: -${gbp(q.capReduction)}`);
    priceLines.push(`Total quoted: ${gbp(q.total)}`);
    return [...memberLines, '', ...priceLines].join('\n');
  }

  /** "Name, born 12/03/2015 (age 12 on 31 Dec 2027)" */
  private describe(m: FamilyMemberInput): string {
    const age = this.ageInSeason(m.dateOfBirth);
    const dob = m.dateOfBirth ? FamilyRegistration.ukDate(m.dateOfBirth) : 'no date of birth';
    return `${m.name.trim() || 'Member'}, born ${dob}${age !== null ? ` (age ${age} on 31 Dec ${this.config.season})` : ''}`;
  }

  private categoryName(id: string): string {
    return this.config.categories.find((c) => c.id === id)?.name ?? id;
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
