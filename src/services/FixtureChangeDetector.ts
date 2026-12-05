import type { FixtureRecord } from '../domain/Fixture';

export interface DetectedChange {
  id: string;
  teamSlug: string;
  description: string;
  kind: 'new' | 'moved' | 'removed';
  /** The fixture as it is now (as it was, for a removed one). */
  fixture: FixtureRecord;
  /** For a moved fixture: how it was before. */
  previous?: FixtureRecord;
}

/**
 * Compares the previous sync with the new one and lists fixtures the county
 * has moved, added or removed, so the PRO can be alerted.
 */
export class FixtureChangeDetector {
  detect(previous: FixtureRecord[], next: FixtureRecord[]): DetectedChange[] {
    const before = new Map(previous.map((f) => [f.id, f]));
    const changes: DetectedChange[] = [];

    for (const f of next) {
      const old = before.get(f.id);
      const label = `${f.competitionName}: ${f.homeTeam} v ${f.awayTeam}`;
      if (!old) {
        if (!f.homeScore) changes.push({ id: f.id, teamSlug: f.teamSlug, description: `New fixture ${label} on ${f.date} ${f.time}`.trim(), kind: 'new', fixture: f });
        continue;
      }
      const moved: string[] = [];
      if (old.date !== f.date) moved.push(`date ${old.date} → ${f.date}`);
      if (old.time !== f.time) moved.push(`time ${old.time || '?'} → ${f.time || '?'}`);
      if (old.venue !== f.venue) moved.push(`venue ${old.venue || '?'} → ${f.venue || '?'}`);
      if (moved.length) changes.push({ id: f.id, teamSlug: f.teamSlug, description: `${label}: ${moved.join(', ')}`, kind: 'moved', fixture: f, previous: old });
    }

    const nextIds = new Set(next.map((f) => f.id));
    for (const f of previous) {
      if (!nextIds.has(f.id) && !f.homeScore) {
        changes.push({ id: f.id, teamSlug: f.teamSlug, description: `Removed: ${f.competitionName}: ${f.homeTeam} v ${f.awayTeam} (${f.date})`, kind: 'removed', fixture: f });
      }
    }
    return changes;
  }
}
