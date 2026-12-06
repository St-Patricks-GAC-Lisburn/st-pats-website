import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import sponsors from '../../src/data/sponsors.json';
import { Sponsor } from '../../src/domain/Sponsor';

describe('sponsors.json', () => {
  it('records each logo’s real size (so pages don’t jump while logos load)', async () => {
    for (const s of sponsors) {
      const { width, height } = await sharp(`public${s.logo}`).metadata();
      expect({ name: s.name, width: s.width, height: s.height }).toEqual({ name: s.name, width, height });
    }
  });

  it('keeps the logo’s shape at a given height', () => {
    expect(new Sponsor({ name: 'x', url: '', logo: '', width: 300, height: 160 }).widthAt(72)).toBe(135);
  });
});
