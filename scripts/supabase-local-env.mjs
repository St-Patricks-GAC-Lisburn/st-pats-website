// Points `npm run dev` at the local Supabase (npx supabase start): writes PUBLIC_SUPABASE_URL and
// the local public (anon) key to .env.local, which git ignores. Local keys only; never live ones.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

let status;
try {
  status = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
} catch {
  console.error('Local Supabase is not running. Start Docker, then run `npx supabase start`.');
  process.exit(1);
}
const env = Object.fromEntries([...status.matchAll(/^([A-Z_]+)="?([^"\r\n]*)"?$/gm)].map((m) => [m[1], m[2]]));

const keep = existsSync('.env.local')
  ? readFileSync('.env.local', 'utf8')
      .split(/\r?\n/)
      .filter((l) => l && !/^PUBLIC_SUPABASE_(URL|ANON_KEY)=/.test(l))
  : [];
writeFileSync('.env.local', [...keep, `PUBLIC_SUPABASE_URL=${env.API_URL}`, `PUBLIC_SUPABASE_ANON_KEY=${env.ANON_KEY}`, ''].join('\n'));
console.log(`.env.local points at the local Supabase (${env.API_URL}). Sign-in emails: ${env.MAILPIT_URL}`);
