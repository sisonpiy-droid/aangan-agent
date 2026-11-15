// Copies every value in .env to the LINKED Vercel project (production), then you redeploy.
//   vercel link --project aangan-agent-two   (logged in to the account that owns it)
//   npm run vercel:env -- https://aangan-agent-two.vercel.app
// Values go straight to the CLI and are never printed. BOLNA_API_KEY is skipped (the webhook does not need it).
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const base = process.argv[2]?.replace(/\/$/, '');
if (!base) { console.error('Usage: npm run vercel:env -- https://<your-project>.vercel.app'); process.exit(1); }
const vars = {};
for (const l of readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && m[2].trim() && m[1] !== 'BOLNA_API_KEY') vars[m[1]] = m[2];
}
vars.PUBLIC_BASE_URL = base;
for (const [k, v] of Object.entries(vars)) {
  const r = spawnSync('npx', ['vercel', 'env', 'add', k, 'production', '--value', v, '--force', '--yes'], { shell: process.platform === 'win32', stdio: ['ignore', 'ignore', 'pipe'] });
  console.log(r.status === 0 ? `ok   ${k}` : `FAIL ${k}: ${String(r.stderr).split('\n')[0]}`);
}
console.log('Now: npx vercel --prod');
