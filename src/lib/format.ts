/** Display formatting, kept in one place so every page reads the same way. */
export class Format {
  static date(iso: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string {
    return new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', opts);
  }

  static longDate(iso: string): string {
    return Format.date(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  static time(hhmm: string): string {
    if (!hhmm) return 'Time TBC';
    const [h, m] = hhmm.split(':').map(Number);
    const suffix = h >= 12 ? 'pm' : 'am';
    const hour = h % 12 || 12;
    return m ? `${hour}:${String(m).padStart(2, '0')}${suffix}` : `${hour}${suffix}`;
  }

  /** Tidies county team names, e.g. "Naomh Treasa CLG /St Teresa's GAC" → "Naomh Treasa CLG / St Teresa's GAC". */
  static team(name: string): string {
    return name.replace(/\s*\/\s*/g, ' / ').trim();
  }
}
