/**
 * Works out which team page a county competition belongs to from its name, e.g.
 * "U16 Football League Division 3" → boys-u14-u16. Used when back-filling past
 * seasons, where competitions aren't listed in competitions.json.
 *
 * Age grades go to the band whose top age they are, as the 2026 competitions do
 * (U16 → U14–U16). Older odd grades (U13, U15, U17) go to the band they fall in.
 * Returns null when there's no team page for it (e.g. a boys' grade above U21), so the
 * competition is reported and left out rather than filed in the wrong place.
 */
export type CountyBody = 'gaa' | 'lgfa';

const BOYS: [number, string][] = [
  [8, 'boys-u6-u8'],
  [10, 'boys-u8-u10'],
  [12, 'boys-u10-u12'],
  [14, 'boys-u12-u14'],
  [16, 'boys-u14-u16'],
  [18, 'boys-u16-u18'],
  [21, 'boys-u18-u21'],
];

const GIRLS: [number, string][] = [
  [8, 'girls-u6-u8'],
  [10, 'girls-u8-u10'],
  [12, 'girls-u10-u12'],
  [14, 'girls-u12-u14'],
  [16, 'girls-u14-u16'],
  [18, 'girls-u16-u18'],
];

export class CompetitionTeamMatcher {
  teamFor(competitionName: string, body: CountyBody): string | null {
    const name = competitionName.toLowerCase();
    const age = CompetitionTeamMatcher.ageGrade(name);
    const bands = body === 'gaa' ? BOYS : GIRLS;

    if (age !== null) return bands.find(([top]) => age <= top)?.[1] ?? null;
    return body === 'gaa' ? 'senior-men' : 'senior-ladies';
  }

  /** "U16 B Championship" → 16, "Minor League" → 18, "Senior League" → null. */
  static ageGrade(name: string): number | null {
    // "U16", "U-16", "u14b league" and "Under 14C" all count.
    const u = name.match(/\b(?:under|u)-?\s?(\d{1,2})(?!\d)/i);
    if (u) return Number(u[1]);
    if (/\bminor\b/i.test(name)) return 18;
    // "ACMFL" (2024): read as the Antrim County Minor Football League. The club's adult teams
    // were in ACFL Div 2 and Res Div 2 that year, and there was no other U18 league.
    if (/\bacmfl\b/i.test(name)) return 18;
    if (/\bf[eé]ile\b/i.test(name)) return 14;
    return null;
  }
}
