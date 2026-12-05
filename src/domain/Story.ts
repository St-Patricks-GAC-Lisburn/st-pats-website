export type StoryType = 'match-report' | 'club-news' | 'fundraising' | 'awards' | 'history' | 'notice';

export interface StoryData {
  slug: string;
  title: string;
  date: Date;
  author: string;
  summary: string;
  type: StoryType;
  teams: string[];
  /** Where the story first appeared, e.g. the club's Facebook post (a record; not shown). */
  source?: string;
  /** Poster or picture under the summary (public/images/news/…-1080.webp). */
  image?: string;
  imageAlt?: string;
  /** Link to the story's photos on Facebook. */
  photos?: string;
  /** Hidden from the site when true (kept in the repo). */
  draft?: boolean;
}

const TYPE_LABELS: Record<StoryType, string> = {
  'match-report': 'Match report',
  'club-news': 'Club news',
  fundraising: 'Fundraising',
  awards: 'Awards',
  history: 'History',
  notice: 'Notice',
};

/** A news article. Stories are permanent: new ones are added, old ones stay in the archive. */
export class Story {
  constructor(public readonly data: StoryData) {}

  get slug(): string {
    return this.data.slug;
  }

  get title(): string {
    return this.data.title;
  }

  get date(): Date {
    return this.data.date;
  }

  get year(): number {
    return this.data.date.getFullYear();
  }

  get url(): string {
    return `/news/${this.slug}`;
  }

  get typeLabel(): string {
    return TYPE_LABELS[this.data.type];
  }

  get displayDate(): string {
    return this.data.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  isAbout(teamSlug: string): boolean {
    return this.data.teams.includes(teamSlug);
  }

  static typeLabel(type: StoryType): string {
    return TYPE_LABELS[type];
  }

  toJSON() {
    return { ...this.data, date: this.data.date.toISOString().slice(0, 10), url: this.url, typeLabel: this.typeLabel };
  }
}
