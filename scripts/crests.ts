/**
 * Makes the small web versions of opponents' crests used in fixture lists on the site.
 *
 *   npm run crests
 *
 * Reads every logo in src/data/opponents.json (public/opponents/*.png, 512px, used by the
 * social graphics) and writes a 72px WebP to public/opponents/web/. Run it after adding a
 * crest; a unit test fails if one is missing.
 */
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import opponents from '../src/data/opponents.json';
import { OpponentLogoLibrary } from '../src/services/graphics/OpponentLogoLibrary';

const root = path.resolve(import.meta.dirname, '..');
const pub = (p: string) => path.join(root, 'public', p);

await mkdir(pub('/opponents/web'), { recursive: true });
let made = 0;
for (const club of opponents.clubs) {
  if (!club.logo) continue;
  const out = pub(OpponentLogoLibrary.webLogo(club.logo));
  if (existsSync(out) && !process.argv.includes('--force')) continue;
  await sharp(pub(club.logo)).resize(72, 72, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 85 }).toFile(out);
  made++;
}
console.log(`${made} web crest${made === 1 ? '' : 's'} made in public/opponents/web/.`);
