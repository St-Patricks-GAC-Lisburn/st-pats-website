import { expect, test } from '@playwright/test';

/** The JSON endpoints other tools rely on (social graphics, AI agents): status, type and shape. */
test.describe('API', () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'desktop', 'the same responses at both sizes; check once');
  });

  test('the index lists every endpoint, and each one answers with JSON', async ({ request }) => {
    const index = await (await request.get('/api/index.json')).json();
    const paths = Object.keys(index.endpoints).filter((p) => !p.includes('{'));
    expect(paths.length).toBeGreaterThan(8);
    for (const p of paths) {
      const res = await request.get(p);
      expect(res.status(), p).toBe(200);
      expect(res.headers()['content-type'], p).toContain('application/json');
      await res.json();
    }
  });

  test('fixtures carry their state and outcome', async ({ request }) => {
    const data = await (await request.get('/api/fixtures.json')).json();
    const list = Array.isArray(data) ? data : data.fixtures;
    expect(list.length).toBeGreaterThan(50);
    for (const f of list.slice(0, 20)) {
      expect(f).toMatchObject({ id: expect.any(String), date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), teamSlug: expect.any(String) });
      expect(['played', 'conceded', 'postponed', 'bye', 'scheduled']).toContain(f.state);
    }
  });

  test('shop and committee have the documented shape', async ({ request }) => {
    const shop = await (await request.get('/api/shop.json')).json();
    expect(shop.source).toBe('static');
    expect(shop.sections[0]).toMatchObject({ id: expect.any(String), name: expect.any(String), products: expect.any(Array) });
    expect(shop.sections[0].products[0]).toMatchObject({
      name: expect.any(String),
      url: expect.stringContaining('/ols/products/'),
      priceLabel: expect.stringMatching(/£/),
    });
    const committee = await (await request.get('/api/committee.json')).json();
    expect(committee.groups[0].roles[0]).toMatchObject({ role: expect.any(String), holder: expect.any(String), filled: expect.any(Boolean) });
    expect(JSON.stringify(committee)).not.toMatch(/@/);
  });
});
