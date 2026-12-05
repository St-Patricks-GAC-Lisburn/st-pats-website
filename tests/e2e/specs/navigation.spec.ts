import { expect, test } from '../fixtures';

test.describe('navigation', () => {
  test('the mobile menu opens and closes', async ({ homePage, isMobile }) => {
    test.skip(!isMobile, 'phones only');
    await homePage.open();
    const { header } = homePage;
    await expect(header.menuButton).toHaveAttribute('aria-expanded', 'false');
    await header.toggleMenu();
    await expect(header.menuButton).toHaveAttribute('aria-expanded', 'true');
    await expect(header.navLink('Fixtures & results')).toBeVisible();
    await header.toggleMenu();
    await expect(header.menuButton).toHaveAttribute('aria-expanded', 'false');
  });

  test('the desktop menu shows every section', async ({ homePage, isMobile }) => {
    test.skip(isMobile, 'desktop only');
    await homePage.open();
    for (const name of ['Teams', 'Fixtures & results', 'News', 'Shop', 'Club', 'Sponsors', 'Contact']) {
      await expect(homePage.header.navLink(name)).toBeVisible();
    }
  });
});
