import { describe, expect, it } from 'vitest';
import competitions from '../../src/data/competitions.json';
import teams from '../../src/data/teams.json';

const teamSlugs = new Set((teams as { slug: string }[]).map((t) => t.slug));

describe('competitions.json', () => {
  it('maps every competition to a team that exists', () => {
    const unknown = competitions.filter((c) => !teamSlugs.has(c.teamSlug)).map((c) => `${c.name} → ${c.teamSlug}`);
    expect(unknown).toEqual([]);
  });

  it('uses only known providers', () => {
    expect(competitions.every((c) => ['antrim-gaa', 'antrim-lgfa'].includes(c.provider))).toBe(true);
  });

  it('lists each competition once', () => {
    expect(new Set(competitions.map((c) => c.id)).size).toBe(competitions.length);
  });
});
