import type { ClubName } from './ClubName';

export interface LeagueTableRow {
  position: number;
  team: string;
  played: number;
  won: number;
  lost: number;
  drawn: number;
  scoresFor: number;
  scoresAgainst: number;
  difference: number;
  points: number;
}

export interface LeagueTableRecord {
  competitionId: string;
  competitionName: string;
  teamSlug: string;
  rows: LeagueTableRow[];
}

/** A league table (or one group of it) in which one of the club's teams appears. */
export class LeagueTable {
  constructor(
    public readonly record: LeagueTableRecord,
    private readonly clubName: ClubName,
  ) {}

  get competition(): string {
    return this.record.competitionName;
  }

  get rows(): LeagueTableRow[] {
    return this.record.rows;
  }

  isClubRow(row: LeagueTableRow): boolean {
    return this.clubName.matches(row.team);
  }

  get clubRow(): LeagueTableRow | undefined {
    return this.rows.find((r) => this.isClubRow(r));
  }

  /** Label for the club's side in this table, e.g. "Naomh Padraig Lisburn II". */
  get clubTeamName(): string | undefined {
    return this.clubRow?.team;
  }

  toJSON() {
    return this.record;
  }
}
