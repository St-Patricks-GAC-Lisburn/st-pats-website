import { expect, test } from '../fixtures';
import { ROUTES } from '../routes';

/** axe-core on every page (WCAG 2.1 A/AA rules). Serious and critical issues fail the run. */
for (const path of ROUTES) {
  test(`accessibility ${path}`, async ({ sitePage }) => {
    await sitePage.open(path);
    expect(await sitePage.accessibilityProblems()).toEqual([]);
  });
}
