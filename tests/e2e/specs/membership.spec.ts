import { expect, test } from '../fixtures';

test.describe('family membership form', () => {
  test('never charges a family more than the cap', async ({ joinPage }) => {
    await joinPage.open();
    await joinPage.addMembers(4);
    await expect(joinPage.members).toHaveCount(6);
    for (let i = 0; i < 6; i++) await joinPage.member(i).membershipType.selectOption({ index: 0 });
    await expect(joinPage.quote).toContainText('Family cap of £350');
    await expect(joinPage.quoteTotal).toContainText('£350');
  });

  test('will not send until every member has a name and date of birth', async ({ joinPage }) => {
    await joinPage.open();
    await joinPage.fillContact('Test Parent', 'parent@example.com');
    const first = joinPage.member(0);
    const second = joinPage.member(1);
    await first.name.fill('First Member');
    await first.dateOfBirth.fill('1984-11-02');
    await second.name.fill('Second Member');
    await second.skipBrowserRequiredCheck();
    await joinPage.submit();
    await expect(joinPage.page).toHaveURL(/\/join\/$/);
    await expect(joinPage.errors).toContainText('Enter a date of birth for Second Member');
    await second.dateOfBirth.fill('2015-03-12');
    await expect(joinPage.errors).toBeHidden();
    await expect(joinPage.membersField).toHaveValue(/2\. Second Member, born 12\/03\/2015/);
  });

  test('the forms post to the thank-you page and carry the Netlify markers', async ({ sitePage, netlifyForm }) => {
    for (const [path, name] of [['/contact/', 'contact'], ['/volunteer/', 'volunteer'], ['/join/', 'family-membership']]) {
      await sitePage.open(path);
      await expect(netlifyForm.form(name)).toHaveAttribute('action', '/thanks/');
      await expect(netlifyForm.formNameField(name)).toHaveCount(1);
      await expect(netlifyForm.subjectField(name)).toHaveCount(1);
    }
  });
});
