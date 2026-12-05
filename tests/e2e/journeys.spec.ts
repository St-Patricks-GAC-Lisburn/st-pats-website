import { expect, test, type Page } from '@playwright/test';

test.describe('navigation', () => {
  test('the mobile menu opens and closes', async ({ page, isMobile }) => {
    test.skip(!isMobile, 'phones only');
    await page.goto('/');
    const toggle = page.locator('.menu-toggle');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#site-nav').getByRole('link', { name: 'Fixtures & results' })).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('the desktop menu shows every section', async ({ page, isMobile }) => {
    test.skip(isMobile, 'desktop only');
    await page.goto('/');
    for (const name of ['Teams', 'Fixtures & results', 'News', 'Shop', 'Club', 'Sponsors', 'Contact']) {
      await expect(page.locator('#site-nav').getByRole('link', { name, exact: true })).toBeVisible();
    }
  });
});

test.describe('fixtures', () => {
  test('the team filter shows only that team, and is kept in the address', async ({ page }) => {
    await page.goto('/fixtures/');
    await page.locator('#team-filter').selectOption('senior-ladies');
    await expect(page).toHaveURL(/team=senior-ladies/);
    const visible = page.locator('#results li[data-team]:visible');
    expect(await visible.count()).toBeGreaterThan(0);
    const teams = await visible.evaluateAll((els) => els.map((e) => e.getAttribute('data-team')));
    expect(new Set(teams)).toEqual(new Set(['senior-ladies']));
  });

  test('switching season keeps the chosen team', async ({ page }) => {
    await page.goto('/fixtures/?team=senior-men');
    await page.locator('#season-select').selectOption({ label: '2025' });
    await expect(page).toHaveURL(/\/fixtures\/2025\/\?team=senior-men$/);
    await expect(page.locator('h1')).toHaveText('Results 2025');
    await expect(page.locator('#team-filter')).toHaveValue('senior-men');
    await expect(page.locator('#upcoming')).toHaveCount(0);
  });

  test('a walkover shows who conceded, without a made-up score', async ({ page }) => {
    await page.goto('/teams/girls-u14-u16/');
    const walkover = page.locator('.fx', { hasText: 'Walkover' }).first();
    await expect(walkover).toContainText('conceded the game');
    await expect(walkover.locator('.fx__s')).toHaveCount(0);
    await expect(walkover.locator('.fx__badge')).toHaveText('Won');
  });

  test('team pages link to their previous seasons', async ({ page }) => {
    await page.goto('/teams/senior-men/');
    await page.locator('.seasons').getByRole('link', { name: '2024' }).click();
    await expect(page).toHaveURL(/\/fixtures\/2024\/\?team=senior-men$/);
  });
});

test.describe('family membership form', () => {
  const addMembers = async (page: Page, n: number) => {
    for (let i = 0; i < n; i++) await page.locator('#add-member').click();
  };

  test('never charges a family more than the cap', async ({ page }) => {
    await page.goto('/join/');
    await addMembers(page, 4);
    const rows = page.locator('#member-list .member');
    await expect(rows).toHaveCount(6);
    for (let i = 0; i < 6; i++) await rows.nth(i).locator('select').selectOption({ index: 0 });
    await expect(page.locator('#quote')).toContainText('Family cap of £350');
    await expect(page.locator('#quote .total')).toContainText('£350');
  });

  test('will not send until every member has a name and date of birth', async ({ page }) => {
    await page.goto('/join/');
    await page.locator('input[name="contact-name"]').fill('Test Parent');
    await page.locator('input[name="email"]').fill('parent@example.com');
    await page.locator('input[name="consent"]').check();
    const rows = page.locator('#member-list .member');
    await rows.nth(0).locator('[data-role="name"]').fill('First Member');
    await rows.nth(0).locator('[data-role="dob"]').fill('1984-11-02');
    await rows.nth(1).locator('[data-role="name"]').fill('Second Member');
    // Switch off the browser's own "required" check so the form's own validation is tested too.
    await rows.nth(1).locator('[data-role="dob"]').evaluate((el: HTMLInputElement) => (el.required = false));
    await page.locator('.family__form button[type="submit"]').click();
    await expect(page).toHaveURL(/\/join\/$/);
    await expect(page.locator('#form-errors')).toContainText('Enter a date of birth for Second Member');
    await rows.nth(1).locator('[data-role="dob"]').fill('2015-03-12');
    await expect(page.locator('#form-errors')).toBeHidden();
    await expect(page.locator('#members-field')).toHaveValue(/2\. Second Member, born 12\/03\/2015/);
  });

  test('the forms post to the thank-you page and carry the Netlify markers', async ({ page }) => {
    for (const path of ['/contact/', '/volunteer/', '/join/']) {
      await page.goto(path);
      const form = page.locator('form[data-netlify="true"]');
      await expect(form).toHaveAttribute('action', '/thanks/');
      await expect(form.locator('input[name="form-name"]')).toHaveCount(1);
      await expect(form.locator('input[name="subject"]')).toHaveCount(1);
    }
  });
});

test.describe('shop (fixed test products)', () => {
  test('shows only categories with something on sale, then coming soon, then the lotto', async ({ page }) => {
    await page.goto('/shop/');
    const headings = await page.locator('.cats > li > h2').allTextContents();
    expect(headings).toEqual(['Events and tickets', 'Draws and raffles', 'Club gear', 'G4MO', 'More from the club shop', 'Camps', 'Club lotto']);
    await expect(page.locator('.cat--coming')).toContainText('Coming 2027');
  });

  test('products list with prices, link to their own page, and show photos only when approved', async ({ page }) => {
    await page.goto('/shop/');
    const jersey = page.getByRole('link', { name: /Club Jersey/ });
    await expect(jersey).toHaveAttribute('href', '/shop/club-jersey/');
    await expect(jersey).toContainText('£34.20');
    await expect(page.locator('.products img')).toHaveCount(1);
    await expect(page.getByRole('link', { name: /Christmas Raffle/ })).toContainText('From £5.00');
  });

  test('a product page shows its details; buying (and choosing a size) happens on the GoDaddy store', async ({ page }) => {
    await page.goto('/shop/');
    await page.getByRole('link', { name: /Club Jersey/ }).click();
    await expect(page).toHaveURL(/\/shop\/club-jersey\/$/);
    await expect(page.locator('h1')).toHaveText('Club Jersey');
    await expect(page.locator('.price')).toHaveText('£34.20');
    await expect(page.locator('.product__image')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Choose your size and buy' })).toHaveAttribute('href', 'https://naomh-padraig.com/club-online-shop/ols/products/club-jersey');
  });

  test('a product without a photo shows its price range', async ({ page }) => {
    await page.goto('/shop/christmas-raffle/');
    await expect(page.locator('.price')).toHaveText('From £5.00');
    await expect(page.locator('.product__image')).toHaveCount(0);
  });

  test('the home page says what is on sale', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('main a[href="/shop"]')).toContainText('On sale now:');
  });
});

test.describe('fixture rows', () => {
  test('upcoming games show both crests and home or away with the venue', async ({ page }) => {
    await page.goto('/');
    const row = page.locator('.fx--upcoming').first();
    await expect(row).toBeVisible();
    await expect(row.locator('.fx__team.is-us .crest img')).toHaveAttribute('src', '/images/crest-104.png');
    await expect(row.locator('.fx__team:not(.is-us) .crest')).toHaveCount(1);
    await expect(row.locator('.fx__venue')).toHaveText(/^(Home|Away)( · .+)?$/);
  });
});
