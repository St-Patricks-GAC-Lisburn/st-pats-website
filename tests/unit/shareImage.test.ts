import { describe, expect, it } from 'vitest';
import { SHARE_HEIGHT, SHARE_WIDTH, ShareImageRenderer } from '../../src/services/ShareImageRenderer';

describe('ShareImageRenderer', () => {
  it('draws a 1200x630 PNG', async () => {
    const png = await new ShareImageRenderer().png({ title: 'U14 girls win the league', kicker: 'Match report' });
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(SHARE_WIDTH);
    expect(png.readUInt32BE(20)).toBe(SHARE_HEIGHT);
  });

  it('shrinks long headlines so they fit', () => {
    expect(ShareImageRenderer.titleSize('Short title')).toBe(78);
    expect(ShareImageRenderer.titleSize('x'.repeat(70))).toBe(66);
    expect(ShareImageRenderer.titleSize('x'.repeat(100))).toBe(56);
  });
});
