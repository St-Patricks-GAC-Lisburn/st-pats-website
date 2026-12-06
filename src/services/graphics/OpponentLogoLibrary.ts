/**
 * One club in src/data/opponents.json. `logo` is the full-size crest's path under assets/ (e.g. /opponents/naomh-seamas.png, so assets/opponents/naomh-seamas.png), or null until someone adds it. The website uses a small copy in public/opponents/web/ (see webLogo).
 * An amalgamation lists its member clubs in `clubs` (names as they appear in the same file); posters show their crests together.
 */
export interface OpponentRecord {
  name: string;
  logo: string | null;
  clubs?: string[];
}

const NOT_INITIALS = new Set(['clg', 'gac', 'gaa', 'gfc', 'cumann', 'lgfa', 'the', 'of', 'and', 'na', 'an']);

/**
 * Finds other clubs' crests for match-day posters. Logos are collected by a person and
 * checked before they go in (never fetched or drawn automatically). Without one, posters
 * show the club's initials instead, so nothing is blocked.
 */
export class OpponentLogoLibrary {
  private readonly byKey = new Map<string, OpponentRecord>();

  constructor(private readonly clubs: OpponentRecord[]) {
    for (const c of clubs) this.byKey.set(OpponentLogoLibrary.key(c.name), c);
  }

  /** "St. Mary's Aghagallon II" and "St Marys Aghagallon" give the same key. */
  static key(name: string): string {
    return name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\s+(ii|iii|iv|2|3)$/i, '')
      .replace(/['’`.]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  /** The full-size crest's path under assets/, or null. */
  logoFor(opponent: string): string | null {
    return this.byKey.get(OpponentLogoLibrary.key(opponent))?.logo ?? null;
  }

  /** The crests to show: the club's own; else, for an amalgamation, its member clubs' crests (those we have); else none. */
  logosFor(opponent: string): string[] {
    const club = this.byKey.get(OpponentLogoLibrary.key(opponent));
    if (!club) return [];
    if (club.logo) return [club.logo];
    return (club.clubs ?? []).map((c) => this.logoFor(c)).filter((l): l is string => l !== null);
  }

  /** The small web version of a crest (made by `npm run crests`): /opponents/x.png → /opponents/web/x.webp. */
  static webLogo(logo: string): string {
    return logo.replace(/^\/opponents\/([^/]+)\.[a-z]+$/i, '/opponents/web/$1.webp');
  }

  /** "Naomh Séamas" → "NS"; "Naomh Treasa CLG / St Teresa's GAC" → "NT" (first name only, at most 3 letters). */
  static initials(opponent: string): string {
    const first = opponent.split('/')[0];
    const words = first
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9 ]+/g, ' ')
      .split(/\s+/)
      .filter((w) => w && !NOT_INITIALS.has(w.toLowerCase()) && !/^(ii|iii|iv)$/i.test(w));
    return words.slice(0, 3).map((w) => w[0].toUpperCase()).join('') || '?';
  }

  /** Opponents in the given list that have no logo yet (for the "logos" report). */
  missing(opponents: string[]): string[] {
    const seen = new Set<string>();
    return opponents.filter((o) => {
      const k = OpponentLogoLibrary.key(o);
      if (seen.has(k)) return false;
      seen.add(k);
      return this.logosFor(o).length === 0;
    });
  }

  get all(): OpponentRecord[] {
    return [...this.clubs];
  }
}
