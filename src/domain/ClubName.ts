/**
 * Recognises the club in county listings, including second and third teams
 * ("Naomh Padraig Lisburn II", "Naomh Padraig Lisburn III").
 */
export class ClubName {
  private readonly pattern: RegExp;

  constructor(public readonly listingName: string) {
    const escaped = listingName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    this.pattern = new RegExp(`^${escaped}(?:\\s+(II|III|IV|2|3|B|C))?$`, 'i');
  }

  matches(teamName: string): boolean {
    return this.pattern.test(teamName.trim());
  }

  /** "II" for a second team, "" for the first team, null when it isn't us. */
  suffix(teamName: string): string | null {
    const m = teamName.trim().match(this.pattern);
    if (!m) return null;
    return m[1] ? m[1].toUpperCase() : '';
  }
}
