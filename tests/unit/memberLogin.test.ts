import { describe, expect, it } from 'vitest';
import { emailProblem, greetingFor, nameProblem, needsDetails, normaliseEmail, passwordProblem } from '../../src/domain/Member';
import { AccountService } from '../../src/services/AccountService';
import { FakeAuthProvider } from '../../src/providers/auth/FakeAuthProvider';

const redirect = 'http://localhost:4322/account/';

describe('member checks', () => {
  it('tidies and checks email addresses', () => {
    expect(normaliseEmail('  Member.One@Example.COM ')).toBe('member.one@example.com');
    expect(emailProblem('')).toBe('Enter your email address.');
    expect(emailProblem('member.one')).toBe('Enter a valid email address, like name@example.com.');
    expect(emailProblem('member.one@example')).toBe('Enter a valid email address, like name@example.com.');
    expect(emailProblem('member.one@example.com')).toBeNull();
  });

  it('checks names', () => {
    expect(nameProblem('   ')).toBe('Enter your name.');
    expect(nameProblem('x'.repeat(81))).toBe('Keep your name to 80 characters or fewer.');
    expect(nameProblem('Seán Ó Néill')).toBeNull();
  });

  it('a new member must give a name and confirm they are 18 or over', () => {
    expect(needsDetails({ id: 'a', email: 'a@example.com', fullName: null, adultConfirmedAt: null, newsletter: false })).toBe(true);
    expect(needsDetails({ id: 'a', email: 'a@example.com', fullName: 'A', adultConfirmedAt: null, newsletter: false })).toBe(true);
    expect(needsDetails({ id: 'a', email: 'a@example.com', fullName: 'A', adultConfirmedAt: '2026-12-11T10:00:00Z', newsletter: false })).toBe(false);
  });
});

describe('the account flow', () => {
  it('signed out → link sent (to the tidied address, back to /account/)', async () => {
    const auth = new FakeAuthProvider();
    const account = new AccountService(auth, redirect);
    expect(await account.start()).toEqual({ step: 'signed-out' });
    expect(await account.requestLink(' Member.One@Example.com ')).toEqual({ step: 'link-sent', email: 'member.one@example.com' });
    expect(auth.linksSent).toEqual([{ email: 'member.one@example.com', redirectTo: redirect }]);
  });

  it('a bad email address sends nothing and says why', async () => {
    const auth = new FakeAuthProvider();
    const account = new AccountService(auth, redirect);
    expect(await account.requestLink('nope')).toEqual({ step: 'signed-out', problem: 'Enter a valid email address, like name@example.com.' });
    expect(auth.linksSent).toEqual([]);
  });

  it('first sign-in asks for details; then the account shows', async () => {
    const auth = new FakeAuthProvider();
    auth.signIn('member.one@example.com');
    const account = new AccountService(auth, redirect);
    expect(await account.start()).toMatchObject({ step: 'needs-details', profile: { email: 'member.one@example.com', fullName: null } });
    expect(await account.saveDetails('  Member One ', false)).toMatchObject({ step: 'needs-details', problem: "Tick to confirm you're 18 or over." });
    expect(await account.saveDetails('', true)).toMatchObject({ step: 'needs-details', problem: 'Enter your name.' });
    const done = await account.saveDetails('  Member One ', true);
    expect(done).toMatchObject({ step: 'signed-in', profile: { fullName: 'Member One' } });
    expect(done.step === 'signed-in' && done.profile.adultConfirmedAt).toBeTruthy();
    // Next visit goes straight to the account.
    expect(await new AccountService(auth, redirect).start()).toMatchObject({ step: 'signed-in' });
  });

  it('changes the name, signs out, and deletes the account', async () => {
    const auth = new FakeAuthProvider();
    auth.signIn('member.two@example.com', { fullName: 'Member Two', adultConfirmedAt: '2026-12-11T10:00:00Z' });
    const account = new AccountService(auth, redirect);
    await account.start();
    expect(await account.changeName('Member 2')).toMatchObject({ step: 'signed-in', profile: { fullName: 'Member 2' }, notice: 'Name saved.' });
    expect(await account.changeName(' ')).toMatchObject({ step: 'signed-in', problem: 'Enter your name.', profile: { fullName: 'Member 2' } });
    expect(await account.signOut()).toEqual({ step: 'signed-out', notice: "You're signed out." });
    auth.signIn('member.two@example.com');
    await account.start();
    expect(await account.deleteAccount()).toEqual({ step: 'deleted' });
    expect(auth.accounts.has('member.two@example.com')).toBe(false);
  });

  it('turns login service errors into plain words', async () => {
    const auth = new FakeAuthProvider();
    auth.failNextWith('rate-limited');
    const account = new AccountService(auth, redirect);
    expect(await account.requestLink('member.one@example.com')).toEqual({
      step: 'signed-out',
      problem: 'Too many sign-in emails just now. Wait a minute and try again.',
    });
    auth.failNextWith('unavailable');
    expect(await account.requestLink('member.one@example.com')).toEqual({
      step: 'signed-out',
      problem: "We couldn't reach the sign-in service. Check your connection and try again.",
    });
    auth.failNextWith('expired-link');
    expect(await account.start()).toEqual({ step: 'signed-out', problem: 'That sign-in link has expired or was already used. Ask for a new one.' });
  });
});

describe('newsletter choice', () => {
  it('is off for a new member; can be ticked at first sign-in', async () => {
    const auth = new FakeAuthProvider();
    auth.signIn('member.one@example.com');
    const account = new AccountService(auth, redirect);
    expect(await account.start()).toMatchObject({ step: 'needs-details', profile: { newsletter: false } });
    expect(await account.saveDetails('Member One', true, true)).toMatchObject({ step: 'signed-in', profile: { newsletter: true } });
  });

  it('turns on and off in My account, and never twice', async () => {
    const auth = new FakeAuthProvider();
    auth.signIn('member.two@example.com', { fullName: 'Member Two', adultConfirmedAt: '2026-12-11T10:00:00Z' });
    const account = new AccountService(auth, redirect);
    await account.start();
    expect(await account.setNewsletter(true)).toMatchObject({ profile: { newsletter: true }, notice: "You're subscribed to the club newsletter." });
    expect(await account.setNewsletter(true)).toMatchObject({ profile: { newsletter: true }, notice: "You're already subscribed." });
    expect(auth.saves).toBe(1);
    expect(await account.setNewsletter(false)).toMatchObject({ profile: { newsletter: false }, notice: "You won't get the club newsletter any more." });
  });
});

describe('the header', () => {
  it('shows the first name, or initials on a phone', () => {
    expect(greetingFor({ fullName: 'Aoife Ní Mhurchú' })).toEqual({ firstName: 'Aoife', initials: 'AM' });
    expect(greetingFor({ fullName: 'Seán' })).toEqual({ firstName: 'Seán', initials: 'S' });
    expect(greetingFor({ fullName: null })).toEqual({ firstName: 'Your account', initials: '' });
  });
});

describe('passwords and codes', () => {
  it('checks passwords: 8 or more characters, with a letter and a number', () => {
    expect(passwordProblem('')).toBe('Enter a password.');
    expect(passwordProblem('short1')).toBe('Use at least 8 characters.');
    expect(passwordProblem('abcdefgh')).toBe('Use at least one letter and one number.');
    expect(passwordProblem('12345678')).toBe('Use at least one letter and one number.');
    expect(passwordProblem('Fáilte2027')).toBeNull();
  });

  it('signs in with email and password', async () => {
    const auth = new FakeAuthProvider();
    auth.signIn('aoife@example.com', { fullName: 'Aoife', adultConfirmedAt: '2026-12-11T10:00:00Z' });
    auth.setPasswordFor('aoife@example.com', 'Fáilte2027');
    await auth.signOut();
    const account = new AccountService(auth, redirect);
    expect(await account.signInWithPassword('aoife@example.com', '')).toEqual({ step: 'signed-out', problem: 'Enter your password.' });
    expect(await account.signInWithPassword('aoife@example.com', 'wrong-one1')).toEqual({
      step: 'signed-out',
      problem: "That email and password don't match. Try again, or email yourself a sign-in link.",
    });
    expect(await account.signInWithPassword(' Aoife@Example.com ', 'Fáilte2027')).toMatchObject({ step: 'signed-in', profile: { fullName: 'Aoife' } });
  });

  it('signs in with the 6-digit code from the email', async () => {
    const auth = new FakeAuthProvider();
    const account = new AccountService(auth, redirect);
    await account.requestLink('new.member@example.com');
    expect(await account.verifyCode('12')).toEqual({ step: 'link-sent', email: 'new.member@example.com', problem: 'Enter the 6-digit code from the email.' });
    expect(await account.verifyCode('000000')).toEqual({
      step: 'link-sent',
      email: 'new.member@example.com',
      problem: "That code isn't right or has expired. Check the newest email, or ask for a new one.",
    });
    expect(await account.verifyCode(` ${auth.lastCode} `)).toMatchObject({ step: 'needs-details', profile: { email: 'new.member@example.com' } });
  });

  it('sets a password in My account, then it signs in', async () => {
    const auth = new FakeAuthProvider();
    auth.signIn('brendan@example.com', { fullName: 'Brendan', adultConfirmedAt: '2026-12-11T10:00:00Z' });
    const account = new AccountService(auth, redirect);
    await account.start();
    expect(await account.setPassword('short1', 'short1')).toMatchObject({ step: 'signed-in', problem: 'Use at least 8 characters.' });
    expect(await account.setPassword('Fáilte2027', 'Failte2027')).toMatchObject({ problem: "The two passwords don't match." });
    expect(await account.setPassword('Fáilte2027', 'Fáilte2027')).toMatchObject({
      step: 'signed-in',
      notice: 'Password saved. Next time you can sign in with your email and password.',
    });
    await account.signOut();
    expect(await account.signInWithPassword('brendan@example.com', 'Fáilte2027')).toMatchObject({ step: 'signed-in' });
  });
});
