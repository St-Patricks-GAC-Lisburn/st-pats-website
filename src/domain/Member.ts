/**
 * A website member (docs/plans/member-login.md): a login plus a profile. Separate from Foireann,
 * which stays the club's official membership register.
 */

export interface MemberProfile {
  id: string;
  email: string;
  /** Null until the member gives it on first sign-in. */
  fullName: string | null;
  /** When they confirmed they're 18 or over; null until then. */
  adultConfirmedAt: string | null;
  /** Wants the club newsletter (one setting per account, so never on the list twice). */
  newsletter: boolean;
}

export const NAME_MAX = 80;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailProblem(email: string): string | null {
  const e = normaliseEmail(email);
  if (!e) return 'Enter your email address.';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(e)) return 'Enter a valid email address, like name@example.com.';
  return null;
}

export function nameProblem(name: string): string | null {
  const n = name.trim();
  if (!n) return 'Enter your name.';
  if (n.length > NAME_MAX) return `Keep your name to ${NAME_MAX} characters or fewer.`;
  return null;
}

/** What the header shows: the first name (initials on a phone). */
export function greetingFor(profile: Pick<MemberProfile, 'fullName'>): { firstName: string; initials: string } {
  const parts = (profile.fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: 'Your account', initials: '' };
  const initials = (parts.length > 1 ? parts[0]![0]! + parts[parts.length - 1]![0]! : parts[0]![0]!).toUpperCase();
  return { firstName: parts[0]!, initials };
}

/** A member who hasn't yet given their name and confirmed they're 18 or over. */
export function needsDetails(profile: MemberProfile): boolean {
  return !profile.fullName || !profile.adultConfirmedAt;
}
