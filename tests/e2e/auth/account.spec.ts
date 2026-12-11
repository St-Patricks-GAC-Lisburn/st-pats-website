import { expect, test as base } from '@playwright/test';
import { Mailbox } from '../api/Mailbox';
import { AccountPage } from '../pages/AccountPage';

/**
 * Member login against a local Supabase (npx supabase start). Run with `npm run test:e2e:auth`.
 * Sign-in emails go to the local mail viewer, never a real inbox. Each test uses its own
 * address so tests can run side by side.
 */
const test = base.extend<{ account: AccountPage; mailbox: Mailbox }>({
  account: async ({ page }, use) => use(new AccountPage(page)),
  mailbox: async ({ request }, use) => use(new Mailbox(request)),
});

/** A fresh example.com address per test and screen size, e.g. member.one+desktop-1@example.com. */
const address = (who: string, info: { project: { name: string }; retry: number }) =>
  `${who}+${info.project.name}-${Date.now()}-${info.retry}@example.com`;

test.describe('member login', () => {
  test('a new member signs in by email link, gives their details, changes their name and signs out', async ({ account, mailbox, page }, info) => {
    const email = address('member.one', info);
    await account.open();
    await expect(account.app.getByRole('heading', { name: 'Sign in' })).toBeVisible();

    await account.requestLinkAndWait(email);
    await expect(account.app.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    await expect(account.app).toContainText(email);

    const mail = await mailbox.latestTo(email);
    expect(mail.subject).toMatch(/sign.?in|magic link|confirm/i);
    await page.goto(mailbox.linkIn(mail));

    await expect(account.app.getByRole('heading', { name: 'Welcome to St Pats' })).toBeVisible();
    await account.giveDetails('Member One', false);
    await expect(account.problem).toHaveText("Tick to confirm you're 18 or over.");
    await account.giveDetails('Member One');

    await expect(account.app.getByRole('heading', { name: 'Hello, Member One' })).toBeVisible();
    await expect(account.app).toContainText(email);
    await account.changeName('Member Uno');
    await expect(account.notice).toHaveText('Name saved.');
    await page.reload();
    await expect(account.app.getByRole('heading', { name: 'Hello, Member Uno' })).toBeVisible();

    await account.signOut();
    await expect(account.notice).toHaveText("You're signed out.");
    await page.reload();
    await expect(account.app.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('a returning member goes straight to their account; then deletes it', async ({ account, mailbox, page }, info) => {
    const email = address('member.two', info);
    await account.open();
    await account.requestLinkAndWait(email);
    await page.goto(await mailbox.signInLink(email));
    await account.giveDetails('Member Two');
    await account.signOut();

    await mailbox.deleteTo(email);
    // One sign-in email per person per second locally (about a minute on the live site).
    await page.waitForTimeout(1_100);
    await account.requestLinkAndWait(email);
    await page.goto(await mailbox.signInLink(email));
    await expect(account.app.getByRole('heading', { name: 'Hello, Member Two' })).toBeVisible();

    await account.deleteAccount();
    await expect(account.app.getByRole('heading', { name: 'Your account has been deleted' })).toBeVisible();
    // Signing in again starts from scratch.
    await mailbox.deleteTo(email);
    // One sign-in email per person per second locally (about a minute on the live site).
    await page.waitForTimeout(1_100);
    await account.open();
    await account.requestLinkAndWait(email);
    await page.goto(await mailbox.signInLink(email));
    await expect(account.app.getByRole('heading', { name: 'Welcome to St Pats' })).toBeVisible();
  });

  test('a used link says so; a bad email address is explained', async ({ account, mailbox, page, browser }, info) => {
    const email = address('parent.three', info);
    await account.open();
    await account.requestLink('parent.three');
    await expect(account.problem).toHaveText('Enter a valid email address, like name@example.com.');

    await account.requestLinkAndWait(email);
    const link = await mailbox.signInLink(email);
    await page.goto(link);
    await expect(account.app.getByRole('heading', { name: 'Welcome to St Pats' })).toBeVisible();

    // The same link again, in a fresh browser: already used.
    const other = await browser.newPage();
    await other.goto(link);
    const again = new AccountPage(other);
    await expect(again.problem).toHaveText('That sign-in link has expired or was already used. Ask for a new one.');
    await expect(again.app.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await other.close();
  });

  test('every step is accessible and fits a phone', async ({ account, mailbox, page }, info) => {
    const email = address('member.four', info);
    await account.open();
    expect(await account.accessibilityProblems()).toEqual([]);
    await account.requestLinkAndWait(email);
    await expect(account.app.getByRole('heading', { name: 'Check your email' })).toBeVisible();
    expect(await account.accessibilityProblems()).toEqual([]);
    await page.goto(await mailbox.signInLink(email));
    await expect(account.app.getByRole('heading', { name: 'Welcome to St Pats' })).toBeVisible();
    expect(await account.accessibilityProblems()).toEqual([]);
    await account.giveDetails('Member Four');
    await expect(account.app.getByRole('heading', { name: 'Hello, Member Four' })).toBeVisible();
    await account.deleteSection.click();
    expect(await account.sidewaysScroll()).toBe(0);
    expect(await account.accessibilityProblems()).toEqual([]);
  });
});

test.describe('member login: header and newsletter', () => {
  test('the header shows who is signed in, on every page, with My account and Sign out', async ({ account, mailbox, page }, info) => {
    const email = address('aoife.header', info);
    await account.open();
    await expect(account.headerSignIn).toBeVisible();
    await expect(account.headerMember).toBeHidden();

    await account.requestLinkAndWait(email);
    await page.goto(await mailbox.signInLink(email));
    await account.giveDetails('Aoife Ní Mhurchú');
    await expect(account.headerMember).toBeVisible();
    await expect(account.headerMember).toHaveAccessibleName('Your account: Aoife Ní Mhurchú');
    await expect(account.headerSignIn).toBeHidden();

    // Another page: still signed in.
    await page.goto('/news/');
    await expect(account.headerMember).toBeVisible();
    await account.openMemberMenu();
    await account.siteHeader.getByRole('link', { name: 'My account' }).click();
    await expect(page).toHaveURL(/\/account\/$/);
    await expect(account.app.getByRole('heading', { name: 'Hello, Aoife Ní Mhurchú' })).toBeVisible();

    // Sign out from the header, on the account page: both change.
    await account.signOutFromHeader();
    await expect(account.headerSignIn).toBeVisible();
    await expect(account.app.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    // ...and on another page.
    await page.goto('/club/');
    await expect(account.headerSignIn).toBeVisible();
  });

  test('the newsletter: tick at first sign-in, change in My account, never twice; the footer knows', async ({ account, mailbox, page }, info) => {
    const email = address('news.reader', info);
    await account.open();
    // Signed out: the usual footer form.
    await expect(account.footerNewsletter.getByLabel('Email')).toBeVisible();

    await account.requestLinkAndWait(email);
    await page.goto(await mailbox.signInLink(email));
    await account.giveDetails('News Reader', true, true);
    await expect(account.newsletterChoice).toBeChecked();
    await expect(account.footerNewsletter).toContainText("You're getting the club newsletter");
    await expect(account.footerNewsletter.getByLabel('Email')).toBeHidden();

    await account.newsletterChoice.uncheck();
    await expect(account.notice).toHaveText("You won't get the club newsletter any more.");
    await page.reload();
    await expect(account.newsletterChoice).not.toBeChecked();

    // Signed in but not subscribed: one click in the footer, on any page.
    await page.goto('/club/');
    await account.footerNewsletter.getByRole('button', { name: 'Send me the club newsletter' }).click();
    await expect(account.footerNewsletter).toContainText("You're getting the club newsletter");
    await account.open();
    await expect(account.newsletterChoice).toBeChecked();
  });
});
