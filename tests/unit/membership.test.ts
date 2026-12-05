import { describe, expect, it } from 'vitest';
import { FamilyMembershipCalculator, FamilyRegistration, type MembershipConfig } from '../../src/domain/Membership';

const config: MembershipConfig = {
  season: '2027', pricesArePlaceholders: true, foireannUrl: '',
  familyRules: { minMembers: 2, discountRate: 0.2, cap: 350 },
  categories: [
    { id: 'adult', name: 'Adult', price: 150 },
    { id: 'youth', name: 'Youth', price: 100 },
  ],
};
const calc = new FamilyMembershipCalculator(config);

describe('FamilyMembershipCalculator', () => {
  it('charges a single member the full fee', () => {
    expect(calc.quote([{ name: 'A', categoryId: 'adult' }])).toMatchObject({ total: 150, discountApplied: false });
  });

  it('takes 20% off for a family', () => {
    const q = calc.quote([{ name: 'A', categoryId: 'adult' }, { name: 'B', categoryId: 'youth' }]);
    expect(q).toMatchObject({ subtotal: 250, discount: 50, total: 200, capApplied: false });
  });

  it('never charges a family more than the cap', () => {
    const family = ['adult', 'adult', 'youth', 'youth', 'youth'].map((c, i) => ({ name: `M${i}`, categoryId: c }));
    const q = calc.quote(family);
    expect(q.subtotal).toBe(600);
    expect(q.discount).toBe(120);
    expect(q.total).toBe(350);
    expect(q.capReduction).toBe(130);
  });
});

describe('FamilyRegistration', () => {
  const today = new Date(2027, 0, 15);
  const reg = (members: { name: string; categoryId: string; dateOfBirth?: string }[]) => new FamilyRegistration(config, members);

  it('writes one line per member with date of birth and GAA age, then the price', () => {
    const r = reg([
      { name: 'Aoife Murphy', categoryId: 'youth', dateOfBirth: '2015-03-12' },
      { name: 'Seán Murphy', categoryId: 'adult', dateOfBirth: '1984-11-02' },
    ]);
    expect(r.summary()).toBe([
      '1. Aoife Murphy, born 12/03/2015 (age 12 on 31 Dec 2027), Youth, £100.00',
      '2. Seán Murphy, born 02/11/1984 (age 43 on 31 Dec 2027), Adult, £150.00',
      '',
      'Subtotal: £250.00',
      'Family discount (20%): -£50.00',
      'Total quoted: £200.00 (example fees, not yet confirmed by the committee)',
    ].join('\n'));
  });

  it('shows the cap when it applies', () => {
    const family = ['adult', 'adult', 'youth', 'youth', 'youth'].map((c, i) => ({ name: `M${i}`, categoryId: c, dateOfBirth: '2010-01-01' }));
    expect(reg(family).summary()).toContain('Family cap of £350.00: -£130.00\nTotal quoted: £350.00');
  });

  it('asks for missing names and dates of birth, and catches impossible dates', () => {
    expect(reg([{ name: '', categoryId: 'adult', dateOfBirth: '1990-05-05' }]).problems(today)).toEqual(['Enter a full name for family member 1.']);
    expect(reg([{ name: 'Ciara', categoryId: 'youth' }]).problems(today)).toEqual(['Enter a date of birth for Ciara.']);
    expect(reg([{ name: 'Ciara', categoryId: 'youth', dateOfBirth: '2015-02-30' }]).problems(today)).toEqual(['Enter a date of birth for Ciara.']);
    expect(reg([{ name: 'Ciara', categoryId: 'youth', dateOfBirth: '2027-06-01' }]).problems(today)).toEqual(["Ciara's date of birth is in the future."]);
    expect(reg([{ name: 'Ciara', categoryId: 'youth', dateOfBirth: '2015-02-28' }]).problems(today)).toEqual([]);
    expect(reg([]).problems(today)).toEqual(['Add at least one family member.']);
  });
});
