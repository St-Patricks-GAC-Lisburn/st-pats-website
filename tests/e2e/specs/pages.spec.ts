import { expect, test } from '../fixtures';
import { ROUTES } from '../routes';

/** Every page: loads, has one main heading, a title, no console errors, and never scrolls sideways. */
for (const path of ROUTES) {
  test(`page ${path}`, async ({ sitePage }) => {
    const errors = sitePage.watchForErrors();
    const res = await sitePage.open(path);
    expect(res?.status(), 'status').toBe(200);
    await expect(sitePage.heading).toHaveCount(1);
    await expect(sitePage.page).toHaveTitle(/St Pats/);
    expect(await sitePage.sidewaysScroll(), 'sideways scroll in px').toBe(0);
    expect(errors, 'console errors').toEqual([]);
  });
}

test('unknown pages return the 404 page', async ({ sitePage }) => {
  const res = await sitePage.open('/no-such-page/');
  expect(res?.status()).toBe(404);
  await expect(sitePage.heading).toHaveText('Wide of the posts');
});
