import type { MemberProfile } from '../../domain/Member';
import { AuthError, type AuthFailure, type AuthProvider } from './AuthProvider';

/** An in-memory login service for unit tests: records the links it "sends". */
export class FakeAuthProvider implements AuthProvider {
  readonly linksSent: { email: string; redirectTo: string }[] = [];
  readonly accounts = new Map<string, MemberProfile>();
  private signedIn: string | null = null;
  private nextFailure: AuthFailure | null = null;

  /** Test helper: as if the member had opened their sign-in link. */
  signIn(email: string, details: Partial<Pick<MemberProfile, 'fullName' | 'adultConfirmedAt'>> = {}): void {
    const existing = this.accounts.get(email);
    this.accounts.set(email, { id: existing?.id ?? `user-${this.accounts.size + 1}`, email, fullName: null, adultConfirmedAt: null, ...existing, ...details });
    this.signedIn = email;
  }

  failNextWith(reason: AuthFailure): void {
    this.nextFailure = reason;
  }

  private check(): void {
    if (this.nextFailure) {
      const reason = this.nextFailure;
      this.nextFailure = null;
      throw new AuthError(reason);
    }
  }

  async sendSignInLink(email: string, redirectTo: string): Promise<void> {
    this.check();
    this.linksSent.push({ email, redirectTo });
  }

  async currentProfile(): Promise<MemberProfile | null> {
    this.check();
    return this.signedIn ? { ...this.accounts.get(this.signedIn)! } : null;
  }

  async saveProfile(changes: { fullName?: string; adultConfirmed?: boolean }): Promise<MemberProfile> {
    this.check();
    const p = this.accounts.get(this.signedIn!)!;
    if (changes.fullName !== undefined) p.fullName = changes.fullName;
    if (changes.adultConfirmed) p.adultConfirmedAt = new Date().toISOString();
    return { ...p };
  }

  async signOut(): Promise<void> {
    this.signedIn = null;
  }

  async deleteAccount(): Promise<void> {
    this.check();
    this.accounts.delete(this.signedIn!);
    this.signedIn = null;
  }
}
