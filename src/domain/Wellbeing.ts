/** A link to an outside organisation on the Wellbeing page. */
export interface SupportLink {
  title: string;
  url: string;
  note?: string;
}

export interface SafeguardingContact {
  role: string;
  name: string;
  /** A club role address (never a personal one). */
  email?: string;
}

/** src/data/wellbeing.json */
export interface WellbeingRecord {
  intro: string;
  values: string[];
  safeguarding: { team: SafeguardingContact[]; statement: string; statementFile: string };
  cardiac: { paragraphs: string[]; form: { title: string; file: string } };
  firstAid: { steps: string[]; links: SupportLink[] };
  support: { title: string; links: SupportLink[] }[];
  disclaimer: string;
}

/** Every outside link on the page, e.g. for link checks. */
export function wellbeingLinks(w: WellbeingRecord): SupportLink[] {
  return [...w.firstAid.links, ...w.support.flatMap((g) => g.links)];
}
