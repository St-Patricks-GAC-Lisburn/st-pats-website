import { describe, expect, it } from 'vitest';
import { SearchIndexing } from '../../src/domain/SearchIndexing';

describe('SearchIndexing', () => {
  it('blocks indexing on the test domain with a meta tag and a header for every path', () => {
    const blocked = new SearchIndexing({ allowSearchIndexing: false });
    expect(blocked.allowed).toBe(false);
    expect(blocked.metaRobots).toBe('noindex, nofollow');
    expect(blocked.netlifyHeaders()).toBe('/*\n  X-Robots-Tag: noindex, nofollow\n');
  });

  it('adds nothing once indexing is allowed at launch', () => {
    const open = new SearchIndexing({ allowSearchIndexing: true });
    expect(open.allowed).toBe(true);
    expect(open.metaRobots).toBeNull();
    expect(open.netlifyHeaders()).toBe('');
  });
});
