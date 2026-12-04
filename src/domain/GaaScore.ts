/**
 * A Gaelic football / hurling score written as "goals-points", e.g. "3-05".
 * A goal is worth three points.
 */
export class GaaScore {
  constructor(
    public readonly goals: number,
    public readonly points: number,
  ) {}

  /** Parses "3-5", "3-05" or "1 - 12". Returns null for blanks or anything unreadable. */
  static parse(raw: string | null | undefined): GaaScore | null {
    if (!raw) return null;
    const match = raw.trim().match(/^(\d+)\s*-\s*(\d+)$/);
    if (!match) return null;
    return new GaaScore(Number(match[1]), Number(match[2]));
  }

  get total(): number {
    return this.goals * 3 + this.points;
  }

  toString(): string {
    return `${this.goals}-${String(this.points).padStart(2, '0')}`;
  }

  toJSON(): string {
    return this.toString();
  }
}
