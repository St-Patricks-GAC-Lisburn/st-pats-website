/** One committee post. A post with no name is vacant or still to be confirmed. */
export interface CommitteeRoleRecord {
  role: string;
  name?: string;
  status?: 'vacant' | 'tbc';
}

export interface CommitteeGroupRecord {
  title: string;
  roles: CommitteeRoleRecord[];
}

/** Shape of src/data/committee.json. Names and roles only: never phone numbers or emails. */
export interface CommitteeRecord {
  /** ISO date the list was last checked. */
  asOf: string;
  source?: string;
  groups: CommitteeGroupRecord[];
  /** Ordinary committee members without a post. */
  members: string[];
}

export class CommitteeRole {
  constructor(public readonly record: CommitteeRoleRecord) {}

  get role(): string {
    return this.record.role;
  }

  get isFilled(): boolean {
    return Boolean(this.record.name?.trim());
  }

  /** The person's name, or "Vacant" / "To be confirmed". */
  get holder(): string {
    if (this.isFilled) return this.record.name!.trim();
    return this.record.status === 'vacant' ? 'Vacant' : 'To be confirmed';
  }
}
