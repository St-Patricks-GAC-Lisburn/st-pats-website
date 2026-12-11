import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { MemberProfile } from '../../domain/Member';
import { AuthError, type AuthFailure, type AuthProvider, type ProfileChanges } from './AuthProvider';

interface ProfileRow {
  id: string;
  full_name: string | null;
  adult_confirmed_at: string | null;
  newsletter_opt_in: boolean;
}

function failureFrom(error: { status?: number; code?: string; message?: string } | null | undefined): AuthFailure {
  if (!error) return 'unknown';
  if (error.status === 429 || /rate.?limit/i.test(error.code ?? error.message ?? '')) return 'rate-limited';
  if (error.code === 'invalid_credentials') return 'wrong-password';
  if (error.code === 'weak_password') return 'weak-password';
  if (error.code === 'otp_expired' || /expired|invalid.*(token|link)/i.test(error.message ?? '')) return 'expired-link';
  if (error.status === 0 || /fetch|network/i.test(error.message ?? '')) return 'unavailable';
  return 'unknown';
}

/**
 * Supabase logins in the browser. Uses only the public (anon) key: the database rules
 * (supabase/migrations) decide what each member can see and change.
 *
 * Sign-in links use the implicit flow so a link requested on one device works on another
 * (ask on a laptop, open the email on a phone).
 */
export class SupabaseAuthProvider implements AuthProvider {
  /** The Supabase client, shared with the shop on the same page (one sign-in session). */
  readonly client: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey, {
      auth: { flowType: 'implicit', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
    });
  }

  async sendSignInLink(email: string, redirectTo: string): Promise<void> {
    const { error } = await this.client.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo, shouldCreateUser: true } }).catch((e: Error) => ({ error: { status: 0, message: e.message } }));
    if (error) throw new AuthError(failureFrom(error), error.message);
  }

  async signInWithPassword(email: string, password: string): Promise<MemberProfile> {
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error || !data.user) throw new AuthError(error?.code === 'invalid_credentials' || error?.status === 400 ? 'wrong-password' : failureFrom(error), error?.message);
    return this.profileFor(data.user.id, data.user.email ?? email);
  }

  async verifyCode(email: string, code: string): Promise<MemberProfile> {
    const { data, error } = await this.client.auth.verifyOtp({ email, token: code, type: 'email' });
    if (error || !data.user) throw new AuthError(error?.status === 429 ? 'rate-limited' : 'wrong-code', error?.message);
    return this.profileFor(data.user.id, data.user.email ?? email);
  }

  async setPassword(password: string): Promise<void> {
    const { error } = await this.client.auth.updateUser({ password });
    if (error) throw new AuthError(failureFrom(error), error.message);
  }

  async currentProfile(): Promise<MemberProfile | null> {
    this.throwIfLinkFailed();
    const { error } = await this.client.auth.getSession();
    if (error) throw new AuthError(failureFrom(error), error.message);
    const user = await this.checkedUser();
    if (!user) return null;
    return this.profileFor(user.id, user.email ?? '');
  }

  async saveProfile(changes: ProfileChanges): Promise<MemberProfile> {
    const { data } = await this.client.auth.getSession();
    const user = data.session?.user;
    if (!user) throw new AuthError('expired-link', 'Signed out');
    const update: Partial<ProfileRow> = {};
    if (changes.fullName !== undefined) update.full_name = changes.fullName;
    if (changes.adultConfirmed) update.adult_confirmed_at = new Date().toISOString();
    if (changes.newsletter !== undefined) update.newsletter_opt_in = changes.newsletter;
    const { error } = await this.client.from('profiles').update(update).eq('id', user.id);
    if (error) throw new AuthError(failureFrom(error), error.message);
    return this.profileFor(user.id, user.email ?? '');
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut({ scope: 'local' });
  }

  async deleteAccount(): Promise<void> {
    const { error } = await this.client.rpc('delete_my_account');
    if (error) throw new AuthError(failureFrom(error), error.message);
    await this.client.auth.signOut({ scope: 'local' });
  }

  private async profileFor(id: string, email: string): Promise<MemberProfile> {
    const { data, error } = await this.client.from('profiles').select('id, full_name, adult_confirmed_at, newsletter_opt_in').eq('id', id).maybeSingle<ProfileRow>();
    if (error) throw new AuthError(failureFrom(error), error.message);
    return { id, email, fullName: data?.full_name ?? null, adultConfirmedAt: data?.adult_confirmed_at ?? null, newsletter: data?.newsletter_opt_in ?? false };
  }

  /** The signed-in member's profile for the header and footer, without finishing a sign-in link (the account page does that). */
  async signedInProfile(): Promise<MemberProfile | null> {
    const user = await this.checkedUser();
    return user ? this.profileFor(user.id, user.email ?? '') : null;
  }

  /**
   * The signed-in login, checked with Supabase: if the account was deleted elsewhere (another
   * device, an admin), this browser is quietly signed out instead of showing a nameless account.
   */
  private async checkedUser(): Promise<{ id: string; email?: string } | null> {
    const { data } = await this.client.auth.getSession();
    if (!data.session) return null;
    const { data: checked, error } = await this.client.auth.getUser();
    if (error || !checked.user) {
      if (error && error.status !== 0 && !/fetch|network/i.test(error.message)) await this.client.auth.signOut({ scope: 'local' });
      return null;
    }
    return checked.user;
  }

  /** A link that failed (expired or already used) comes back with the reason in the address. */
  private throwIfLinkFailed(): void {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    const code = hash.get('error_code') ?? query.get('error_code');
    if (!code && !hash.get('error') && !query.get('error')) return;
    history.replaceState(null, '', window.location.pathname);
    throw new AuthError(code === 'otp_expired' || hash.get('error') === 'access_denied' ? 'expired-link' : 'unknown', code ?? 'link error');
  }
}
