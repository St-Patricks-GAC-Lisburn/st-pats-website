import type { MemberProfile } from '../../domain/Member';
import { AuthError, type AuthFailure, type AuthProvider, type ProfileChanges } from './AuthProvider';

/** An in-memory login service for unit tests: records the links it "sends". */
export class FakeAuthProvider implements AuthProvider {
  readonly linksSent: { email: string; redirectTo: string }[] = [];
  readonly accounts = new Map<string, MemberProfile>();
  /** How many times a profile was saved. */
  saves = 0;
  /** The code in the last sign-in email. */
  lastCode = '';
  private readonly passwords = new Map<string, string>();
  private readonly codes = new Map<string, string>();
  private signedIn: string | null = null;
  private nextFailure: AuthFailure | null = null;

  /** Test helper: as if the member had opened their sign-in link. */
  signIn(email: string, details: Partial<Pick<MemberProfile, 'fullName' | 'adultConfirmedAt' | 'newsletter'>> = {}): void {
    const existing = this.accounts.get(email);
    this.accounts.set(email, { id: existing?.id ?? `user-${this.accounts.size + 1}`, email, fullName: null, adultConfirmedAt: null, newsletter: false, ...existing, ...details });
    this.signedIn = email;
  }

  setPasswordFor(email: string, password: string): void {
    this.passwords.set(email, password);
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
    this.lastCode = String(100000 + this.linksSent.length * 7919).slice(0, 6);
    this.codes.set(email, this.lastCode);
  }

  async signInWithPassword(email: string, password: string): Promise<MemberProfile> {
    this.check();
    if (!this.accounts.has(email) || this.passwords.get(email) !== password) throw new AuthError('wrong-password');
    this.signedIn = email;
    return { ...this.accounts.get(email)! };
  }

  async verifyCode(email: string, code: string): Promise<MemberProfile> {
    this.check();
    if (this.codes.get(email) !== code) throw new AuthError('wrong-code');
    this.codes.delete(email);
    this.signIn(email);
    return { ...this.accounts.get(email)! };
  }

  async setPassword(password: string): Promise<void> {
    this.check();
    this.passwords.set(this.signedIn!, password);
  }

  async currentProfile(): Promise<MemberProfile | null> {
    this.check();
    return this.signedIn ? { ...this.accounts.get(this.signedIn)! } : null;
  }

  async saveProfile(changes: ProfileChanges): Promise<MemberProfile> {
    this.check();
    this.saves++;
    const p = this.accounts.get(this.signedIn!)!;
    if (changes.newsletter !== undefined) p.newsletter = changes.newsletter;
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
