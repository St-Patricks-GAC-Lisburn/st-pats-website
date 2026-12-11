import type { MemberProfile } from '../../domain/Member';

/** Why the login service said no, in terms the page can explain. */
export type AuthFailure = 'rate-limited' | 'expired-link' | 'unavailable' | 'unknown';

export class AuthError extends Error {
  constructor(readonly reason: AuthFailure, message: string = reason) {
    super(message);
  }
}

export interface ProfileChanges {
  fullName?: string;
  adultConfirmed?: boolean;
  newsletter?: boolean;
}

/**
 * The login service, as the account pages need it. Supabase in the browser
 * (SupabaseAuthProvider); a fake in unit tests (FakeAuthProvider).
 */
export interface AuthProvider {
  /** Emails a sign-in link that brings the member back to `redirectTo`. */
  sendSignInLink(email: string, redirectTo: string): Promise<void>;
  /** The signed-in member's profile, finishing a sign-in from a link if there is one; null when signed out. */
  currentProfile(): Promise<MemberProfile | null>;
  saveProfile(changes: ProfileChanges): Promise<MemberProfile>;
  signOut(): Promise<void>;
  /** Removes the login and everything stored about the member. */
  deleteAccount(): Promise<void>;
}
