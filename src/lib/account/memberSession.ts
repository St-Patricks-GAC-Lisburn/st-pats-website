import type { MemberProfile } from '../../domain/Member';
import { SupabaseAuthProvider } from '../../providers/auth/SupabaseAuthProvider';

/**
 * One sign-in session per page, shared by the header (MemberNav), the footer newsletter box and
 * the account page. Member login is switched on when the header carries the Supabase address
 * (data-member-url), which happens only when PUBLIC_SUPABASE_URL is set at build time.
 */

const EVENT = 'stpats:member';
let provider: SupabaseAuthProvider | null | undefined;
let loading: Promise<MemberProfile | null> | null = null;

export function memberProvider(): SupabaseAuthProvider | null {
  if (provider !== undefined) return provider;
  const el = document.querySelector<HTMLElement>('[data-member-url]');
  provider = el?.dataset.memberUrl && el.dataset.memberKey ? new SupabaseAuthProvider(el.dataset.memberUrl, el.dataset.memberKey) : null;
  return provider;
}

/** The signed-in member, or null (loaded once per page). */
export function loadMember(): Promise<MemberProfile | null> {
  const p = memberProvider();
  if (!p) return Promise.resolve(null);
  loading ??= p.signedInProfile().catch(() => null);
  return loading;
}

/** Tells the header, footer and account page that the member changed (signed in or out, new name, newsletter). */
export function announceMember(profile: MemberProfile | null): void {
  loading = Promise.resolve(profile);
  window.dispatchEvent(new CustomEvent<MemberProfile | null>(EVENT, { detail: profile }));
}

export function onMemberChange(listener: (profile: MemberProfile | null) => void): void {
  window.addEventListener(EVENT, (e) => listener((e as CustomEvent<MemberProfile | null>).detail));
}
