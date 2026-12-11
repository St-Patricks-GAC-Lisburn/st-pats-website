import { emailProblem, nameProblem, needsDetails, normaliseEmail, passwordProblem, tidyCode, type MemberProfile } from '../domain/Member';
import { AuthError, type AuthFailure, type AuthProvider } from '../providers/auth/AuthProvider';

/** Where the member is in signing in, and what the account page shows. */
export type AccountState =
  | { step: 'signed-out'; problem?: string; notice?: string }
  | { step: 'link-sent'; email: string; problem?: string }
  | { step: 'needs-details'; profile: MemberProfile; problem?: string }
  | { step: 'signed-in'; profile: MemberProfile; problem?: string; notice?: string }
  | { step: 'deleted' };

const FAILURE_TEXT: Record<AuthFailure, string> = {
  'rate-limited': 'Too many sign-in emails just now. Wait a minute and try again.',
  'expired-link': 'That sign-in link has expired or was already used. Ask for a new one.',
  'wrong-password': "That email and password don't match. Try again, or email yourself a sign-in link.",
  'wrong-code': "That code isn't right or has expired. Check the newest email, or ask for a new one.",
  'weak-password': 'Choose a stronger password: at least 8 characters, with a letter and a number.',
  unavailable: "We couldn't reach the sign-in service. Check your connection and try again.",
  unknown: 'Something went wrong. Try again, or contact the club if it keeps happening.',
};

function problemText(err: unknown): string {
  return FAILURE_TEXT[err instanceof AuthError ? err.reason : 'unknown'];
}

/**
 * The member account flow: signed out → link sent → (first time) details → signed in, plus
 * changing the name, signing out and deleting the account. Works with any AuthProvider.
 */
export class AccountService {
  private profile: MemberProfile | null = null;
  /** Where the last sign-in email went, for the code. */
  private linkSentTo = '';

  constructor(
    private readonly auth: AuthProvider,
    /** Where the sign-in link brings the member back to: the account page. */
    private readonly redirectTo: string,
  ) {}

  private stateFor(profile: MemberProfile | null): AccountState {
    this.profile = profile;
    if (!profile) return { step: 'signed-out' };
    return needsDetails(profile) ? { step: 'needs-details', profile } : { step: 'signed-in', profile };
  }

  async start(): Promise<AccountState> {
    try {
      return this.stateFor(await this.auth.currentProfile());
    } catch (err) {
      return { step: 'signed-out', problem: problemText(err) };
    }
  }

  async requestLink(email: string): Promise<AccountState> {
    const problem = emailProblem(email);
    if (problem) return { step: 'signed-out', problem };
    const tidy = normaliseEmail(email);
    try {
      await this.auth.sendSignInLink(tidy, this.redirectTo);
      this.linkSentTo = tidy;
      return { step: 'link-sent', email: tidy };
    } catch (err) {
      return { step: 'signed-out', problem: problemText(err) };
    }
  }

  async signInWithPassword(email: string, password: string): Promise<AccountState> {
    const problem = emailProblem(email) ?? (password ? null : 'Enter your password.');
    if (problem) return { step: 'signed-out', problem };
    try {
      return this.stateFor(await this.auth.signInWithPassword(normaliseEmail(email), password));
    } catch (err) {
      return { step: 'signed-out', problem: problemText(err) };
    }
  }

  /** Signs in with the 6-digit code from the email just sent to `email`. */
  async verifyCode(code: string, email = this.linkSentTo): Promise<AccountState> {
    const tidy = tidyCode(code);
    if (!tidy) return { step: 'link-sent', email, problem: 'Enter the 6-digit code from the email.' };
    try {
      return this.stateFor(await this.auth.verifyCode(email, tidy));
    } catch (err) {
      return { step: 'link-sent', email, problem: problemText(err) };
    }
  }

  async setPassword(password: string, again: string): Promise<AccountState> {
    const profile = this.profile!;
    const problem = passwordProblem(password) ?? (password === again ? null : "The two passwords don't match.");
    if (problem) return { step: 'signed-in', profile, problem };
    try {
      await this.auth.setPassword(password);
      return { step: 'signed-in', profile, notice: 'Password saved. Next time you can sign in with your email and password.' };
    } catch (err) {
      return { step: 'signed-in', profile, problem: problemText(err) };
    }
  }

  async saveDetails(fullName: string, isAdult: boolean, newsletter = false): Promise<AccountState> {
    const profile = this.profile!;
    const problem = nameProblem(fullName) ?? (isAdult ? null : "Tick to confirm you're 18 or over.");
    if (problem) return { step: 'needs-details', profile, problem };
    try {
      return this.stateFor(await this.auth.saveProfile({ fullName: fullName.trim(), adultConfirmed: true, ...(newsletter ? { newsletter: true } : {}) }));
    } catch (err) {
      return { step: 'needs-details', profile, problem: problemText(err) };
    }
  }

  async changeName(fullName: string): Promise<AccountState> {
    const profile = this.profile!;
    const problem = nameProblem(fullName);
    if (problem) return { step: 'signed-in', profile, problem };
    try {
      this.profile = await this.auth.saveProfile({ fullName: fullName.trim() });
      return { step: 'signed-in', profile: this.profile, notice: 'Name saved.' };
    } catch (err) {
      return { step: 'signed-in', profile, problem: problemText(err) };
    }
  }

  /** Turns the club newsletter on or off. Ticking it again changes nothing: one setting per account. */
  async setNewsletter(on: boolean): Promise<AccountState> {
    const profile = this.profile!;
    if (profile.newsletter === on) {
      return { step: 'signed-in', profile, notice: on ? "You're already subscribed." : "You're not subscribed." };
    }
    try {
      this.profile = await this.auth.saveProfile({ newsletter: on });
      return { step: 'signed-in', profile: this.profile, notice: on ? "You're subscribed to the club newsletter." : "You won't get the club newsletter any more." };
    } catch (err) {
      return { step: 'signed-in', profile, problem: problemText(err) };
    }
  }

  async signOut(): Promise<AccountState> {
    await this.auth.signOut();
    this.profile = null;
    return { step: 'signed-out', notice: "You're signed out." };
  }

  async deleteAccount(): Promise<AccountState> {
    try {
      await this.auth.deleteAccount();
      this.profile = null;
      return { step: 'deleted' };
    } catch (err) {
      return { step: 'signed-in', profile: this.profile!, problem: problemText(err) };
    }
  }
}
