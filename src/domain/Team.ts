export type TeamGroup = 'fundamentals' | 'boys' | 'girls';

export interface TrainingSession {
  day: string;
  time: string;
  venue: string;
}

/** Shape of one entry in src/data/teams.json. */
export interface TeamRecord {
  slug: string;
  name: string;
  group: TeamGroup;
  /** Age band shown on tiles, e.g. "U12 – U14". */
  ageBand: string;
  /** Short intro shown at the top of the team page. */
  intro: string;
  coaches: string[];
  training: TrainingSession[];
  /** Free text for teams that play blitzes / Go Games rather than leagues. */
  blitzInfo?: string;
  order: number;
}

const GROUP_LABELS: Record<TeamGroup, string> = {
  fundamentals: 'Fundamentals',
  boys: 'Boys / Men',
  girls: 'Girls / Ladies',
};

export class Team {
  constructor(public readonly record: TeamRecord) {}

  get slug(): string {
    return this.record.slug;
  }

  get name(): string {
    return this.record.name;
  }

  get group(): TeamGroup {
    return this.record.group;
  }

  get groupLabel(): string {
    return GROUP_LABELS[this.record.group];
  }

  get url(): string {
    return `/teams/${this.slug}`;
  }

  get hasTrainingTimes(): boolean {
    return this.record.training.length > 0;
  }

  static groupLabel(group: TeamGroup): string {
    return GROUP_LABELS[group];
  }

  toJSON() {
    return { ...this.record, url: this.url, groupLabel: this.groupLabel };
  }
}
