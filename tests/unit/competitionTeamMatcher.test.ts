import { describe, expect, it } from 'vitest';
import { CompetitionTeamMatcher } from '../../src/services/CompetitionTeamMatcher';
import competitions from '../../src/data/competitions.json';

const m = new CompetitionTeamMatcher();

describe('CompetitionTeamMatcher', () => {
  it('agrees with every hand-mapped 2026 competition', () => {
    const lgfaNames: Record<string, string> = {
      'Ladies Senior League': 'Senior League',
      'Ladies Junior B Championship': 'Junior B Championship',
      'U16 Ladies League': 'u16 league 2026',
      'U16 C Ladies Championship': 'u16 C Championship',
      'U14 B Ladies League': 'u14b league 2026',
      'U14 B Ladies Championship': 'u14 B championship',
      'Minor B Ladies Championship': 'Minor B championship',
    };
    for (const c of competitions) {
      // LGFA entries were renamed; check the names as the county site lists them.
      const name = c.provider === 'antrim-lgfa' ? lgfaNames[c.name] : c.name;
      expect(m.teamFor(name, c.provider === 'antrim-lgfa' ? 'lgfa' : 'gaa'), c.name).toBe(c.teamSlug);
    }
  });

  it('places the older odd age grades in the band they fall in', () => {
    expect(m.teamFor('U13 Football League', 'gaa')).toBe('boys-u12-u14');
    expect(m.teamFor('U15 B Championship', 'gaa')).toBe('boys-u14-u16');
    expect(m.teamFor('U17 Football League', 'gaa')).toBe('boys-u16-u18');
    expect(m.teamFor('Minor C Championship', 'gaa')).toBe('boys-u16-u18');
    expect(m.teamFor('ACMFL Div2b', 'gaa')).toBe('boys-u16-u18');
    expect(m.teamFor('U-12 Blitz', 'gaa')).toBe('boys-u10-u12');
    expect(m.teamFor('Under 14C Championship', 'lgfa')).toBe('girls-u12-u14');
  });

  it('files ladies minor (U18) under the girls U16-U18 team', () => {
    expect(m.teamFor('Minor B championship', 'lgfa')).toBe('girls-u16-u18');
    expect(m.teamFor('Antrim - Minor League', 'lgfa')).toBe('girls-u16-u18');
  });

  it('treats adult competitions as senior', () => {
    expect(m.teamFor('ACFL Division 3 Reserves', 'gaa')).toBe('senior-men');
    expect(m.teamFor('Intermediate Championship', 'lgfa')).toBe('senior-ladies');
  });
});
