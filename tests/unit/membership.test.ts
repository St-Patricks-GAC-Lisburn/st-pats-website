import { describe, expect, it } from 'vitest';
import { ageGroupFor, birthYears, FamilyMembershipCalculator, FamilyRegistration, feesAreSet, type MembershipConfig } from '../../src/domain/Membership';
import liveMembership from '../../src/data/membership.json';

const config: MembershipConfig = {
  season: '2027', foireannUrl: '',
  familyRules: { minMembers: 2, discountRate: 0.2, cap: 350 },
  categories: [
    { id: 'adult', name: 'Adult', ageGroup: 'adult', price: 150 },
    { id: 'youth', name: 'Youth', ageGroup: 'juvenile', price: 100 },
    { id: 'u10', name: 'U10', ageGroup: 'u10', price: 40 },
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

describe('age group (Foireann: age on 1 January of the season)', () => {
  it('sorts members into U10, juvenile and adult for 2027', () => {
    expect(ageGroupFor('2017-06-01', '2027')).toBe('u10');
    expect(ageGroupFor('2023-01-01', '2027')).toBe('u10');
    expect(ageGroupFor('2016-12-31', '2027')).toBe('juvenile');
    expect(ageGroupFor('2009-01-01', '2027')).toBe('juvenile');
    expect(ageGroupFor('2008-12-31', '2027')).toBe('adult');
  });

  it('someone who turned 18 in December 2026 is an adult in 2027; someone turning 18 during 2027 is still juvenile (U18)', () => {
    expect(ageGroupFor('2008-12-20', '2027')).toBe('adult');
    expect(ageGroupFor('2009-11-15', '2027')).toBe('juvenile');
  });

  it('a 10th birthday on 1 January counts as juvenile (not under 10 that day)', () => {
    expect(ageGroupFor('2017-01-01', '2027')).toBe('juvenile');
  });

  it('ignores missing or impossible dates', () => {
    expect(ageGroupFor(undefined, '2027')).toBeNull();
    expect(ageGroupFor('2015-02-30', '2027')).toBeNull();
  });

  it('gives the birth years for the season', () => {
    expect(birthYears('2027')).toEqual({ u10: 'born 2017 or later', juvenile: 'born 2009 to 2016', adult: 'born 2008 or earlier' });
  });

  it('asks for a membership that matches the date of birth', () => {
    const r = new FamilyRegistration(config, [{ name: 'Aoife', categoryId: 'adult', dateOfBirth: '2015-03-12' }]);
    expect(r.problems(new Date(2027, 0, 15))).toEqual(['Aoife is a Juvenile (U12 – U18) member for 2027: choose a matching membership.']);
  });
});

describe('fees not set yet', () => {
  const unset: MembershipConfig = { ...config, categories: config.categories.map((c) => ({ ...c, price: null })) };

  it('knows the fees are not set until every category has a price', () => {
    expect(feesAreSet(config)).toBe(true);
    expect(feesAreSet(unset)).toBe(false);
    expect(feesAreSet({ ...config, categories: [config.categories[0], { ...config.categories[1], price: null }] })).toBe(false);
  });

  it('never quotes a price', () => {
    expect(() => new FamilyMembershipCalculator(unset).quote([{ name: 'A', categoryId: 'adult' }])).toThrow(/not set/);
  });

  it('tells the registrar the price is to be confirmed, with the family rules', () => {
    const r = new FamilyRegistration(unset, [
      { name: 'Aoife Murphy', categoryId: 'youth', dateOfBirth: '2015-03-12' },
      { name: 'Seán Murphy', categoryId: 'adult', dateOfBirth: '1984-11-02' },
    ]);
    expect(r.summary()).toBe([
      '1. Aoife Murphy, born 12/03/2015 (age 12 on 31 Dec 2027), Youth',
      '2. Seán Murphy, born 02/11/1984 (age 43 on 31 Dec 2027), Adult',
      '',
      "Price: to be confirmed by the registrar (the 2027 fees aren't set yet; families of 2 or more get 20% off, and no family pays more than £350.00).",
    ].join('\n'));
  });

  it('the live data has no made-up prices: each fee is either set by the committee or null', () => {
    for (const c of liveMembership.categories) expect(c.price === null || typeof c.price === 'number', c.id).toBe(true);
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
      'Total quoted: £200.00',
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
