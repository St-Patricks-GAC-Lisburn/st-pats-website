import { Story, type StoryData } from '../domain/Story';

export interface StoryYear {
  year: number;
  stories: Story[];
}

/** The news archive. Newest first; nothing is ever overwritten. Draft (hidden) stories are left out. */
export class NewsService {
  private readonly stories: Story[];

  constructor(data: StoryData[]) {
    this.stories = data
      .filter((d) => !d.draft)
      .map((d) => new Story(d)).sort((a, b) => b.date.getTime() - a.date.getTime());
  }

  all(): Story[] {
    return [...this.stories];
  }

  latest(limit = 3): Story[] {
    return this.stories.slice(0, limit);
  }

  bySlug(slug: string): Story | undefined {
    return this.stories.find((s) => s.slug === slug);
  }

  forTeam(teamSlug: string, limit?: number): Story[] {
    const list = this.stories.filter((s) => s.isAbout(teamSlug));
    return limit ? list.slice(0, limit) : list;
  }

  byYear(): StoryYear[] {
    const years = new Map<number, Story[]>();
    for (const s of this.stories) {
      if (!years.has(s.year)) years.set(s.year, []);
      years.get(s.year)!.push(s);
    }
    return [...years.entries()].sort((a, b) => b[0] - a[0]).map(([year, stories]) => ({ year, stories }));
  }

  /** Previous and next stories, for links at the foot of an article. */
  neighbours(slug: string): { newer?: Story; older?: Story } {
    const i = this.stories.findIndex((s) => s.slug === slug);
    if (i < 0) return {};
    return { newer: this.stories[i - 1], older: this.stories[i + 1] };
  }
}
