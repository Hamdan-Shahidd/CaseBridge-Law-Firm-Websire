// Sets up WhatsApp (WAHA) on this computer. Run: npm run waha:local
// First run adds the WAHA_* settings to server/.env with random keys, then starts WAHA in Docker.
// Safe to run again: existing values are kept. WAHA: http://localhost:3001
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const envPath = join(root, 'server', '.env');
if (!existsSync(envPath))
  throw new Error('server/.env is missing. Copy server/.env.example first.');

let text = readFileSync(envPath, 'utf8');
const valueOf = (name) => new RegExp(`^${name}=(.*)$`, 'm').exec(text)?.[1]?.trim() ?? '';
const set = (name, value) => {
  const line = `${name}=${value}`;
  text = new RegExp(`^${name}=.*$`, 'm').test(text)
    ? text.replace(new RegExp(`^${name}=.*$`, 'm'), line)
    : `${text.replace(/\s*$/, '\n')}${line}\n`;
};
const keep = (name, make) => {
  if (!valueOf(name)) set(name, make());
};
const key = () => randomBytes(24).toString('hex');

keep('WAHA_URL', () => 'http://localhost:3001');
keep('WAHA_API_KEY', key);
keep('WAHA_SESSION', () => 'default');
// WAHA runs in Docker and the API on this computer, so WAHA reaches it through the host name.
keep('WAHA_WEBHOOK_URL', () => 'http://host.docker.internal:4000/api/v1/whatsapp/webhook');
keep('WAHA_WEBHOOK_HMAC_KEY', key);
writeFileSync(envPath, text);

execFileSync(
  'docker',
  ['compose', '--env-file', 'server/.env', '--profile', 'waha', 'up', '-d', 'waha'],
  { cwd: root, stdio: 'inherit' },
);

const port = valueOf('WAHA_URL').replace(/\/$/, '') || 'http://localhost:3001';
for (let i = 0; ; i += 1) {
  try {
    if ((await fetch(`${port}/ping`)).ok) break;
  } catch {
    // not up yet
  }
  if (i > 40) throw new Error('WAHA did not start. Run: docker compose --profile waha logs waha');
  await new Promise((resolve) => setTimeout(resolve, 3000));
}
console.log(`
WAHA is running at ${port}, and the settings are in server/.env.
Next: restart "npm run dev", sign in as an Admin, open WhatsApp, press Connect and scan the
QR code (WhatsApp on the phone, Linked devices). Steps are in docs/integrations/whatsapp.md.`);
