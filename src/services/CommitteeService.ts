import { CommitteeRole, type CommitteeRecord } from '../domain/Committee';

/** The club committee, grouped as on the committee page. */
export class CommitteeService {
  constructor(private readonly record: CommitteeRecord) {}

  groups(): { title: string; roles: CommitteeRole[] }[] {
    return this.record.groups.map((g) => ({ title: g.title, roles: g.roles.map((r) => new CommitteeRole(r)) }));
  }

  members(): string[] {
    return [...this.record.members];
  }

  /** Posts still to fill, e.g. ["Registrar", "Children's Officer"]: a prompt for volunteers. */
  openPosts(): string[] {
    return this.groups().flatMap((g) => g.roles.filter((r) => !r.isFilled).map((r) => r.role));
  }

  /** When the list was last checked, e.g. "December 2026". */
  get asOfLabel(): string {
    return new Date(`${this.record.asOf}T12:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }

  toJSON() {
    return {
      asOf: this.record.asOf,
      groups: this.groups().map((g) => ({ title: g.title, roles: g.roles.map((r) => ({ role: r.role, holder: r.holder, filled: r.isFilled })) })),
      members: this.members(),
    };
  }
}
