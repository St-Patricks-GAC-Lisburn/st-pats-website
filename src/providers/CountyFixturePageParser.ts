import { parse, type HTMLElement } from 'node-html-parser';
import type { FixtureRecord } from '../domain/Fixture';
import type { LeagueTableRecord, LeagueTableRow } from '../domain/LeagueTable';
import type { CompetitionConfig, CompetitionData } from './FixtureProvider';
import { ClubName } from '../domain/ClubName';

const MONTHS: Record<string, string> = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
  Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

/**
 * Reads the fixtures page used by antrim.gaa.ie (and the same layout on other county sites):
 * league tables are `table.leaguetable`, each match is a `.fixrow`.
 * Only matches and tables that include the club are kept.
 */
export class CountyFixturePageParser {
  private readonly club: ClubName;

  constructor(clubName: string) {
    this.club = new ClubName(clubName);
  }

  parse(html: string, competition: CompetitionConfig): CompetitionData {
    const root = parse(html);
    return {
      fixtures: this.parseFixtures(root, competition),
      tables: this.parseTables(root, competition),
    };
  }

  private parseFixtures(root: HTMLElement, competition: CompetitionConfig): FixtureRecord[] {
    const fixtures: FixtureRecord[] = [];
    for (const row of root.querySelectorAll('.fixrow')) {
      const homeTeam = text(row, '.fixteamhome');
      const awayTeam = text(row, '.fixteamaway');
      if (!this.club.matches(homeTeam) && !this.club.matches(awayTeam)) continue;

      const link = row.querySelector('.fixlink');
      const date = CountyFixturePageParser.parseDate(text(row, '.fixdate'));
      if (!date) continue;

      fixtures.push({
        id: link?.getAttribute('data-uniqueid') ?? `${competition.id}-${date}-${homeTeam}-${awayTeam}`,
        competitionId: competition.id,
        competitionName: competition.name,
        teamSlug: competition.teamSlug,
        date,
        time: text(row, '.fixtime'),
        homeTeam,
        awayTeam,
        homeScore: text(row, '.fixscorehome') || null,
        awayScore: text(row, '.fixscoreaway') || null,
        venue: text(row, '.fixvenue'),
        round: text(row, '.fixround'),
        referee: text(row, '.fixreferee'),
        notes: text(row, '.fixnotes'),
        source: 'county',
      });
    }
    return fixtures;
  }

  private parseTables(root: HTMLElement, competition: CompetitionConfig): LeagueTableRecord[] {
    const blocks = root.querySelectorAll('table.leaguetable').map((table) => this.parseTableRows(table));

    // The county site sometimes splits one table across two <table> elements.
    // Tables whose positions don't overlap are halves of the same table; join them.
    const groups: LeagueTableRow[][] = [];
    for (const rows of blocks) {
      if (rows.length === 0) continue;
      const last = groups.at(-1);
      const overlaps = last?.some((r) => rows.some((n) => n.position === r.position && n.position > 0));
      if (last && !overlaps) last.push(...rows);
      else groups.push([...rows]);
    }

    // A competition can have several groups; keep only the one(s) the club is in.
    return groups
      .filter((rows) => rows.some((r) => this.club.matches(r.team)))
      .map((rows) => ({
        competitionId: competition.id,
        competitionName: competition.name,
        teamSlug: competition.teamSlug,
        rows: rows.sort((a, b) => a.position - b.position),
      }));
  }

  private parseTableRows(table: HTMLElement): LeagueTableRow[] {
    return table
      .querySelectorAll('tr')
      .filter((tr) => !tr.classList.contains('leaguetablehead'))
      .map((tr) => tr.querySelectorAll('td').map((td) => clean(td.text)))
      .filter((cells) => cells.length >= 10)
      .map((c) => ({
        position: num(c[0]),
        team: c[1],
        played: num(c[2]),
        won: num(c[3]),
        lost: num(c[4]),
        drawn: num(c[5]),
        scoresFor: num(c[6]),
        scoresAgainst: num(c[7]),
        difference: num(c[8]),
        points: num(c[9]),
      }));
  }

  /** "Sun 22 Mar 2026" → "2026-03-22" */
  static parseDate(raw: string): string | null {
    const m = raw.match(/(\d{1,2})\s+([A-Za-z]{3})\w*\s+(\d{4})/);
    if (!m) return null;
    const month = MONTHS[m[2].slice(0, 1).toUpperCase() + m[2].slice(1, 3).toLowerCase()];
    if (!month) return null;
    return `${m[3]}-${month}-${m[1].padStart(2, '0')}`;
  }
}

function text(el: HTMLElement, selector: string): string {
  return clean(el.querySelector(selector)?.text ?? '');
}

function clean(s: string): string {
  return s.replace(/&nbsp;/g, ' ').replace(/ /g, ' ').replace(/\s+/g, ' ').trim();
}

function num(s: string): number {
  const n = Number(s.replace(/[^\d-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}
