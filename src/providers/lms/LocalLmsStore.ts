import type { LmsState } from '../../domain/lms/LastManStanding';

/** Everything the prototype keeps: the game, the pretend clock and the pretend signed-in person. */
export interface PrototypeSave {
  game: LmsState;
  /** The prototype's own clock, moved on by the simulator. */
  now: string;
  /** Seed for the next simulated goals. */
  seed: number;
  /** Email of the pretend signed-in person, "organiser", or null. */
  viewer: string | null;
  /** True while no competition is running: the page shows nothing but "not running". */
  closed?: boolean;
  /** Finished competitions, newest first. */
  past?: PastCompetition[];
}

export interface PastCompetition {
  startMatchweek: number;
  endMatchweek: number;
  entered: number;
  winners: string[];
  prizePerWinner: number;
}

/**
 * Keeps the prototype in this browser's localStorage (the real build uses Supabase). Falls back
 * to memory when storage is blocked.
 */
export class LocalLmsStore {
  private memory: PrototypeSave | null = null;

  constructor(private readonly key = 'lms-prototype-v1') {}

  load(): PrototypeSave | null {
    try {
      const raw = localStorage.getItem(this.key);
      if (raw) return JSON.parse(raw) as PrototypeSave;
    } catch {
      // Storage blocked or corrupt: use memory.
    }
    return this.memory;
  }

  save(data: PrototypeSave): void {
    this.memory = data;
    try {
      localStorage.setItem(this.key, JSON.stringify(data));
    } catch {
      // Memory only.
    }
  }

  clear(): void {
    this.memory = null;
    try {
      localStorage.removeItem(this.key);
    } catch {
      // Nothing to clear.
    }
  }
}
