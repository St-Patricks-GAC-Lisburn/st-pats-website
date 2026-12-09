import { expect, test } from '../fixtures';

test.describe('newsletter sign-up', () => {
  test('every page has the sign-up form in the footer, ready for Netlify', async ({ sitePage, netlifyForm }) => {
    for (const path of ['/', '/news/', '/contact/']) {
      await sitePage.open(path);
      await expect(netlifyForm.form('newsletter')).toHaveCount(1);
      await expect(netlifyForm.form('newsletter')).toHaveAttribute('action', '/thanks/newsletter/');
      await expect(netlifyForm.formNameField('newsletter')).toHaveValue('newsletter');
      await expect(netlifyForm.subjectField('newsletter')).toHaveCount(1);
    }
  });

  test('asks for a name, an email and a yes to club emails before sending', async ({ sitePage, netlifyForm }) => {
    await sitePage.open('/');
    await expect(netlifyForm.field('newsletter', 'Name')).toHaveAttribute('required', '');
    await expect(netlifyForm.field('newsletter', 'Email')).toHaveAttribute('type', 'email');
    await expect(netlifyForm.field('newsletter', 'Yes, send me the St Pats club newsletter.')).toHaveAttribute('required', '');
  });

  test('the thank-you page confirms the sign-up', async ({ sitePage }) => {
    await sitePage.open('/thanks/newsletter/');
    await expect(sitePage.heading).toHaveText("You're signed up");
  });

  test('every form links to the privacy page', async ({ sitePage, netlifyForm }) => {
    for (const [path, name] of [['/contact/', 'contact'], ['/volunteer/', 'volunteer'], ['/join/', 'family-membership'], ['/', 'newsletter']]) {
      await sitePage.open(path);
      await expect(netlifyForm.form(name).locator('a[href="/privacy/"]'), name).toHaveCount(1);
    }
  });
});
