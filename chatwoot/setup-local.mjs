// Starts a local Chatwoot server in Docker for the live-chat widget. Run: npm run chatwoot:local
// First run makes chatwoot/.env with random secrets, pulls the images (about 2 GB), prepares the
// database and starts everything. Safe to run again. Chatwoot: http://localhost:3000
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const envFile = join(root, 'chatwoot', '.env');
const run = (...args) =>
  execFileSync('docker', ['compose', '--profile', 'chatwoot', ...args], {
    cwd: root,
    stdio: 'inherit',
  });

if (!existsSync(envFile)) {
  const hex = (bytes) => randomBytes(bytes).toString('hex');
  const redis = hex(16);
  const text = readFileSync(join(root, 'chatwoot', '.env.example'), 'utf8')
    .replace(/^SECRET_KEY_BASE=.*$/m, `SECRET_KEY_BASE=${hex(64)}`)
    .replace(/^POSTGRES_PASSWORD=.*$/m, `POSTGRES_PASSWORD=${hex(16)}`)
    .replace(/^REDIS_PASSWORD=.*$/m, `REDIS_PASSWORD=${redis}`)
    .replace(/^REDIS_URL=.*$/m, `REDIS_URL=redis://:${redis}@chatwoot-redis:6379`);
  writeFileSync(envFile, text);
  console.log('Made chatwoot/.env with random secrets.');
}

run('up', '-d', 'mailpit', 'chatwoot-postgres', 'chatwoot-redis');
// Creates the database tables on the first run and updates them on later ones.
run('run', '--rm', 'chatwoot-rails', 'bundle', 'exec', 'rails', 'db:chatwoot_prepare');
run('up', '-d', 'chatwoot-rails', 'chatwoot-sidekiq');

for (let i = 0; ; i += 1) {
  try {
    if ((await fetch('http://localhost:3000/api')).ok) break;
  } catch {
    // not up yet
  }
  if (i > 90)
    throw new Error(
      'Chatwoot did not start. Run: docker compose --profile chatwoot logs chatwoot-rails',
    );
  await new Promise((resolve) => setTimeout(resolve, 3000));
}
console.log(`
Chatwoot is running: http://localhost:3000
First visit: create the administrator account there, then follow docs/integrations/chatwoot.md
(inbox, website token, identity token).`);
