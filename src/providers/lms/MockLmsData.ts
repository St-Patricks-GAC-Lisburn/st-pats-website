import type { LmsOrder, PlFixture, PlTeam } from '../../domain/lms/LastManStanding';

/**
 * Made-up data for the Last Man Standing prototype (/lms-prototype/): the 2026-27 Premier
 * League clubs (as in the Fantasy Premier League data), invented fixtures and invented
 * entrants. The real build reads fixtures from the FPL data and entries from GoDaddy orders.
 */

export const PL_TEAMS: PlTeam[] = [
  { id: 'ARS', name: 'Arsenal', colour: '#db0007' },
  { id: 'AVL', name: 'Aston Villa', colour: '#670e36' },
  { id: 'BOU', name: 'Bournemouth', colour: '#b50e12' },
  { id: 'BRE', name: 'Brentford', colour: '#c10d1a' },
  { id: 'BHA', name: 'Brighton', colour: '#0057b8' },
  { id: 'CHE', name: 'Chelsea', colour: '#034694' },
  { id: 'COV', name: 'Coventry City', colour: '#7cc5ec' },
  { id: 'CRY', name: 'Crystal Palace', colour: '#1b458f' },
  { id: 'EVE', name: 'Everton', colour: '#003399' },
  { id: 'FUL', name: 'Fulham', colour: '#1a1a1a' },
  { id: 'HUL', name: 'Hull City', colour: '#f5a12d' },
  { id: 'IPS', name: 'Ipswich Town', colour: '#3a64a3' },
  { id: 'LEE', name: 'Leeds United', colour: '#ffcd00' },
  { id: 'LIV', name: 'Liverpool', colour: '#c8102e' },
  { id: 'MCI', name: 'Manchester City', colour: '#6cabdd' },
  { id: 'MUN', name: 'Manchester United', colour: '#da291c' },
  { id: 'NEW', name: 'Newcastle United', colour: '#241f20' },
  { id: 'NFO', name: "Nott'm Forest", colour: '#c8001e' },
  { id: 'TOT', name: 'Tottenham Hotspur', colour: '#132257' },
  { id: 'SUN', name: 'Sunderland', colour: '#d0101f' },
];

/** Made-up strength (1 strongest to 5 weakest) for difficulty ratings and simulated goals. */
const STRENGTH: Record<string, number> = {
  ARS: 1, LIV: 1, MCI: 1, CHE: 2, NEW: 2, AVL: 2, TOT: 2, MUN: 3, BHA: 3, CRY: 3,
  BOU: 3, FUL: 3, BRE: 3, NFO: 3, EVE: 4, LEE: 4, SUN: 4, COV: 5, HUL: 5, IPS: 5,
};

export function strength(team: string): number {
  return STRENGTH[team] ?? 3;
}

/** Invented fixtures for `count` matchweeks from `first`: every team plays once a matchweek. */
export function mockFixtures(first: number, count: number, firstSaturday = '2027-01-09'): PlFixture[] {
  const ids = PL_TEAMS.map((t) => t.id);
  const fixed = ids[0]!;
  const rest = ids.slice(1);
  const times = ['12:30', '15:00', '15:00', '15:00', '15:00', '17:30', '14:00', '14:00', '16:30', '20:00'];
  const fixtures: PlFixture[] = [];
  for (let r = 0; r < count; r++) {
    const mw = first + r;
    // Circle method: rotate everyone but the first team.
    const turn = r % rest.length;
    const order = [fixed, ...rest.slice(turn), ...rest.slice(0, turn)];
    const saturday = new Date(`${firstSaturday}T00:00:00Z`);
    saturday.setUTCDate(saturday.getUTCDate() + r * 7);
    for (let i = 0; i < order.length / 2; i++) {
      const a = order[i]!;
      const b = order[order.length - 1 - i]!;
      const [home, away] = (r + i) % 2 === 0 ? [a, b] : [b, a];
      const day = new Date(saturday);
      if (i >= 6) day.setUTCDate(day.getUTCDate() + 1);
      const time = times[i]!;
      fixtures.push({
        id: `mw${mw}-${home}-${away}`,
        matchweek: mw,
        home,
        away,
        kickoff: `${day.toISOString().slice(0, 10)}T${time}:00Z`,
        status: 'scheduled',
        homeScore: 0,
        awayScore: 0,
        minute: 0,
        // A strong opponent (1) is a hard match (5).
        homeDifficulty: 6 - strength(away),
        awayDifficulty: 6 - strength(home),
      });
    }
  }
  return fixtures;
}

const PEOPLE = [
  'Aoife K', 'Brendan M', 'Ciarán D', 'Deirdre O', 'Eoin F', 'Fionnuala R', 'Gearóid T', 'Hannah B',
  'Íde C', 'Jamie W', 'Kevin L', 'Laoise N', 'Mark S', 'Niamh P', 'Oisín G', 'Pádraig H',
];

/** Invented paid orders for the LMS shop product; one person buys 2 entries. */
export function mockOrders(): LmsOrder[] {
  return PEOPLE.map((name, i) => ({
    orderId: `mock-${1001 + i}`,
    name,
    email: `${name.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(' ', '.')}@example.com`,
    quantity: i === 4 ? 2 : 1,
    paid: true,
  }));
}

/** A repeatable random number generator (mulberry32), so a simulated matchweek plays the same each time. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Plays `minutes` of a fixture: kick-off if needed, random goals weighted by strength, full
 * time at 90. Stands in for the live scores feed.
 */
export function playMinutes(f: PlFixture, minutes: number, random: () => number): Pick<PlFixture, 'status' | 'homeScore' | 'awayScore' | 'minute'> {
  if (f.status === 'finished' || f.status === 'postponed') return f;
  let { homeScore, awayScore, minute } = f;
  const homeRate = 0.016 + (5 - strength(f.home)) * 0.004;
  const awayRate = 0.012 + (5 - strength(f.away)) * 0.004;
  for (let m = 0; m < minutes && minute < 90; m++) {
    minute++;
    if (random() < homeRate) homeScore++;
    if (random() < awayRate) awayScore++;
  }
  return { status: minute >= 90 ? 'finished' : 'live', homeScore, awayScore, minute };
}

export function teamById(id: string): PlTeam | undefined {
  return PL_TEAMS.find((t) => t.id === id);
}
