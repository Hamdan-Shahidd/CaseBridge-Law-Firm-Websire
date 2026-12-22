// Sets up the automations on this computer: adds the n8n settings to server/.env (once), starts
// n8n in Docker, and loads the credentials and workflows into it. Run: npm run n8n:local
// Needs Docker. Emails go to Mailpit (http://localhost:8025). Safe to run again.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const envFile = join(root, 'server', '.env');
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...opts,
  });
const docker = (...args) => run('docker', args);
const secret = () => randomBytes(48).toString('base64url');

// 1. server/.env
let env = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
const get = (name) => new RegExp(`^${name}=(.*)$`, 'm').exec(env)?.[1]?.trim() ?? '';
if (!get('N8N_WEBHOOK_BASE_URL')) {
  const lines = [
    '',
    '# n8n automations on this computer (added by npm run n8n:local)',
    'N8N_WEBHOOK_BASE_URL=http://localhost:5678',
    'N8N_API_BASE_URL=http://host.docker.internal:' + (get('API_PORT') || '4000'),
    `N8N_WEBHOOK_TOKEN=${get('N8N_WEBHOOK_TOKEN') || secret()}`,
    `N8N_API_TOKEN=${get('N8N_API_TOKEN') || secret()}`,
  ];
  appendFileSync(envFile, lines.join('\n') + '\n');
  env = readFileSync(envFile, 'utf8');
  console.log('Added the n8n settings to server/.env');
}
const apiPort = get('API_PORT') || '4000';

// 2. Docker: MongoDB, Mailpit, n8n
docker('compose', '--profile', 'n8n', 'up', '-d', '--wait', 'mongodb', 'mailpit');
docker('compose', '--profile', 'n8n', 'up', '-d', 'n8n');
// n8n migrates its own database on first start; wait until it answers.
for (let i = 0; ; i += 1) {
  try {
    if ((await fetch('http://localhost:5678/healthz')).ok) break;
  } catch {
    // not up yet
  }
  if (i > 90) throw new Error('n8n did not start. Run: docker logs casebridge-n8n-1');
  await new Promise((resolve) => setTimeout(resolve, 2000));
}

// 3. Credentials and workflows, copied with this computer's addresses
const work = mkdtempSync(join(tmpdir(), 'cb-n8n-'));
const header = (id, name, headerName, value) => ({
  id,
  name,
  type: 'httpHeaderAuth',
  data: { name: headerName, value },
});
writeFileSync(
  join(work, 'creds.json'),
  JSON.stringify([
    header(
      'casebridge-webhook-token',
      'CaseBridge webhook token',
      'x-casebridge-token',
      get('N8N_WEBHOOK_TOKEN'),
    ),
    header(
      'casebridge-api-token',
      'CaseBridge API token',
      'Authorization',
      `Bearer ${get('N8N_API_TOKEN')}`,
    ),
    header(
      'whatsapp-cloud-token',
      'WhatsApp Cloud API token',
      'Authorization',
      'Bearer not-set-up',
    ),
    {
      id: 'casebridge-smtp',
      name: 'CaseBridge SMTP',
      type: 'smtp',
      data: {
        user: '',
        password: '',
        host: 'mailpit',
        port: 1025,
        secure: false,
        disableStartTls: true,
      },
    },
  ]),
);
mkdirSync(join(work, 'wf'));
const files = [
  '1-new-contact-enquiry',
  '2-consultation-request',
  '3-appointment-reminders',
  '4-whatsapp-lawyer-notification',
  '5-daily-summary-email',
];
for (const [index, name] of files.entries()) {
  const text = readFileSync(join(root, 'n8n', 'workflows', `${name}.json`), 'utf8').replaceAll(
    'https://api.yourdomain.example',
    `http://host.docker.internal:${apiPort}`,
  );
  const workflow = JSON.parse(text);
  workflow.id = `casebridge-wf${index + 1}`;
  writeFileSync(join(work, 'wf', `${name}.json`), JSON.stringify(workflow));
}
docker('cp', join(work, 'creds.json'), 'casebridge-n8n-1:/tmp/creds.json');
docker('cp', join(work, 'wf'), 'casebridge-n8n-1:/tmp/wf');
docker('exec', 'casebridge-n8n-1', 'n8n', 'import:credentials', '--input=/tmp/creds.json');
docker('exec', 'casebridge-n8n-1', 'n8n', 'import:workflow', '--separate', '--input=/tmp/wf/');

// 4. Activate 1, 2, 3 and 5. Workflow 4 (WhatsApp) stays off until it is set up.
for (const index of [1, 2, 3, 5]) {
  docker('exec', 'casebridge-n8n-1', 'n8n', 'publish:workflow', `--id=casebridge-wf${index}`);
}
docker('restart', 'casebridge-n8n-1');
console.log(`
Ready. Restart the API (npm run dev) so it reads server/.env, then:
  - send the contact form, or book a consultation, on http://localhost:5173
  - read the emails at http://localhost:8025
  - n8n editor: http://localhost:5678 (create the owner account the first time)
Workflow 4 (WhatsApp) is not active: it needs a Meta account (see docs/integrations/n8n.md).`);
