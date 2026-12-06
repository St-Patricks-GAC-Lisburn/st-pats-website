import { describe, expect, it } from 'vitest';
import { NewsService } from '../../src/services/NewsService';
import type { StoryData } from '../../src/domain/Story';

const story = (slug: string, date: string, draft?: boolean): StoryData => ({
  slug, title: slug, date: new Date(date), author: 'St Pats PRO', summary: '', type: 'club-news', teams: [], draft,
});

describe('NewsService', () => {
  it('lists stories newest first and leaves out drafts', () => {
    const news = new NewsService([story('old', '2026-01-05'), story('hidden', '2026-06-01', true), story('new', '2026-11-01')]);
    expect(news.all().map((s) => s.slug)).toEqual(['new', 'old']);
    expect(news.bySlug('hidden')).toBeUndefined();
  });
});
