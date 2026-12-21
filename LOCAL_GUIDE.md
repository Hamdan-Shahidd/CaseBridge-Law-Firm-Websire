# CaseBridge: complete local guide

How to finish setting up CaseBridge and run the full version on your laptop. Everything here works with free tools. Where a third party needs an account or a card, it says so.

## 1. What you need installed

| Tool             | Why                                                             | Check              |
| ---------------- | --------------------------------------------------------------- | ------------------ |
| Node 24 (24.15+) | API, web app, tests                                             | `node -v`          |
| Docker Desktop   | MongoDB, the test inbox (Mailpit) and the optional n8n and WAHA | `docker --version` |
| uv               | The AI service (Python)                                         | `uv --version`     |
| Chrome           | Only for the Playwright browser tests (`npm run test:e2e`)      | -                  |

Docker Desktop must be running before step 3.

## 2. Secrets and keys: the complete list

Every value below goes in a `.env` file that Git ignores. Never commit them and never paste them in chat. Generate any random secret with:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

### Needed to run the project

| Where             | Variable                                           | What to put                                                                                  |
| ----------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `server/.env`     | `JWT_ACCESS_SECRET`                                | A random secret (above). The API refuses to start with the example value.                    |
| `server/.env`     | `MONGODB_URI`, `CORS_ORIGINS`, `APP_URL`, `SMTP_*` | Already right in `.env.example` for localhost. SMTP goes to Mailpit, so no user or password. |
| `client/.env`     | `VITE_API_URL`                                     | `http://localhost:4000`                                                                      |
| `ai-service/.env` | `AI_SERVICE_TOKEN`, `INTERNAL_API_TOKEN`           | Two different random secrets. **The same two values must also be in `server/.env`.**         |
| `server/.env`     | `AI_SERVICE_URL`                                   | `http://localhost:8000` (leave empty to switch the website assistant and drafting off)       |

Your machine already has all of these filled in and consistent (I compared the two token pairs without printing them).

### Optional: only add what you want to use

| Feature                             | Variables                                                                                                                           | How to get the value                                                                                                                                                                                                 | Cost                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Real AI model (assistant, drafting) | `ai-service/.env`: `LLM_PROVIDER=gemini`, `LLM_MODEL`, `GEMINI_API_KEY`                                                             | A key from Google AI Studio. Choose `LLM_MODEL` from Google's current list. Leave `LLM_PROVIDER=fake` for the built-in demo bot. Keep `LLM_ALLOW_CASE_DATA=false` until you have read the provider's data terms.     | Free tier, with limits. Your machine is set to `gemini`. |
| Online payments (Safepay)           | `server/.env`: `SAFEPAY_API_KEY`, `SAFEPAY_SECRET_KEY`, `SAFEPAY_WEBHOOK_SECRET` (all three or none)                                | A Safepay sandbox account (getsafepay.pk). Safepay cannot call `localhost`, so a webhook needs a tunnel; locally the return page checks the payment itself. Without keys: Admin, Online payments, **Demo payments**. | Sandbox is free.                                         |
| n8n automations                     | `server/.env`: `N8N_WEBHOOK_BASE_URL`, `N8N_WEBHOOK_TOKEN`, `N8N_API_TOKEN`, `N8N_API_BASE_URL`, optional `AUTOMATION_NOTIFY_EMAIL` | Run `npm run n8n:local`; it writes these for you. Details: `N8N_SETUP.md`.                                                                                                                                           | Free (self-hosted).                                      |
| WhatsApp notice to the lawyer (n8n) | `AUTOMATION_WHATSAPP_TO` plus a Meta token inside n8n                                                                               | A Meta (Facebook) business account, WhatsApp Cloud API, an approved template `new_enquiry`. See `N8N_SETUP.md` section 5.                                                                                            | Meta's pricing applies.                                  |
| WhatsApp inbox (WAHA)               | `server/.env`: `WAHA_URL`, `WAHA_API_KEY`, `WAHA_WEBHOOK_HMAC_KEY`, `WAHA_WEBHOOK_URL`                                              | Generate the two keys yourself; WAHA runs in Docker. Needs a phone with WhatsApp to scan the QR code. See `WAHA_SETUP.md`.                                                                                           | Free, but an unofficial API (block risk).                |
| Live chat (Chatwoot)                | `client/.env`: `CHATWOOT_BASE_URL`, `CHATWOOT_WEBSITE_TOKEN`; `server/.env`: `CHATWOOT_IDENTITY_KEY`                                | Create a website inbox in a Chatwoot server (Settings, Inboxes). See `CHATWOOT_SETUP.md`.                                                                                                                            | Self-hosting needs a server; Cloud is paid.              |
| Document storage in the cloud       | `server/.env`: `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`             | Production only. A Backblaze B2 bucket (private). Locally, files go to `server/.storage`.                                                                                                                            | B2 has a free allowance.                                 |
| Outside job scheduler               | `server/.env`: `JOBS_SECRET`                                                                                                        | A random secret, for a pinger such as cron-job.org. Not needed on your laptop (jobs run inside the API).                                                                                                             | Free.                                                    |
| Real email                          | `server/.env`: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`                                                      | A provider such as Brevo or your own mailbox. Production only; locally Mailpit catches everything.                                                                                                                   | Free tiers exist.                                        |

Not needed for localhost: `S3_*`, `JOBS_SECRET`, `SAFEPAY_*`, `API_PUBLIC_URL`, `TRUST_PROXY` (leave 0).

## 3. First-time setup

```powershell
cd C:\CaseBridge
npm install
docker compose up -d
```

Create the `.env` files if they are missing (yours exist already):

```powershell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
Copy-Item ai-service\.env.example ai-service\.env
```

Then fill in section 2's "Needed" table. Install the AI service's Python packages once:

```powershell
uv sync --directory ai-service
```

Load data. **Either** a made-up demo firm (recommended to look around; every account uses the password `CaseBridge-demo-2026`, see `docs/DEMO.md`):

```powershell
npm run seed:demo -w @casebridge/server
```

**Or** your own first Admin and sample content (the invite link arrives in Mailpit at http://localhost:8025):

```powershell
npm run seed:admin -w @casebridge/server -- --name "Your Name" --email you@example.com
npm run seed:content -w @casebridge/server
```

## 4. Run it

Terminal 1, the app (shared code, API on 4000, web on 5173):

```powershell
npm run dev
```

Terminal 2, the AI service (only for the website assistant and drafting):

```powershell
uv run --directory ai-service uvicorn app.main:app --reload --port 8000
```

| What                 | Address                      |
| -------------------- | ---------------------------- |
| Website and portal   | http://localhost:5173        |
| API health           | http://localhost:4000/health |
| Test inbox (Mailpit) | http://localhost:8025        |

### Optional parts

```powershell
npm run n8n:local                                                         # automations (n8n at http://localhost:5678)
docker compose --env-file server/.env --profile waha up -d waha           # WhatsApp gateway, after adding the WAHA_* values
```

Restart `npm run dev` after changing `server/.env`. Restart the web part after changing `client/.env` (Vite reads it at start).

To switch a part off, empty its main variable (`N8N_WEBHOOK_BASE_URL`, `WAHA_URL`, `AI_SERVICE_URL`, `CHATWOOT_BASE_URL`) and restart. **Your `server/.env` currently has the n8n settings, so start n8n (`npm run n8n:local`) or empty `N8N_WEBHOOK_BASE_URL`.** If n8n is off, the website still works and the API just keeps retrying in the background.

## 5. Check that everything works

1. **Website:** open http://localhost:5173, change language (اردو) and theme, open Practice areas and Lawyers.
2. **Sign in** at `/login` as the demo Admin `admin@demo.example.test` (password above). Open the dashboard, Cases, Billing.
3. **Booking:** `/book`, pick a lawyer and time, confirm. The confirmation email is in Mailpit.
4. **Enquiry:** send the contact form. With n8n running, Mailpit also shows the lawyer notice and the visitor acknowledgement.
5. **Client portal:** sign in as `muhammad.aslam@demo.example.test` (a client): case, documents, messages, an invoice.
6. **Payments:** as Admin, Admin, Online payments, switch on **Demo payments**, set a fee, then book or pay an invoice. (Never leave Demo payments on in production.)
7. **Assistant:** the "Questions and booking" button, with the AI service running.
8. **WhatsApp** (optional): Staff, WhatsApp, Connect, scan the QR code with a phone.

## 6. Checks and tests

```powershell
npm run lint
npm run typecheck
npm run build
npm test -w @casebridge/client
cd ai-service; uv run pytest; uv run ruff check .; uv run pyright; cd ..
```

The server tests download a MongoDB binary (about 780 MB) the first time. On Windows the full server run often crashes at start with exit code 3221226505. It is a known tool problem, not a failing test; run the files one at a time:

```powershell
npm test -w @casebridge/server -- --no-file-parallelism
npm test -w @casebridge/server -- src/modules/auth/__tests__/login.test.ts
```

Browser tests (`npm run test:e2e`) need Docker, uv and Chrome, and empty a database whose name ends in `_e2e`. Run the tests with the laptop plugged in: on battery, slow tests can time out.

## 7. Troubleshooting

| Problem                                             | What to do                                                                                                                                |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| API will not start: "Invalid environment variables" | The message names the variable, never its value. Fix that line in `server/.env`.                                                          |
| "Could not connect to MongoDB"                      | `docker compose up -d`, and check Docker Desktop is running.                                                                              |
| The assistant says it cannot answer                 | The AI service is not running, or the two tokens differ between `server/.env` and `ai-service/.env`.                                      |
| No emails in Mailpit                                | `docker compose up -d`; `SMTP_HOST=localhost`, `SMTP_PORT=1025`; `EMAIL_WORKER_ENABLED=true`.                                             |
| Login fails five times                              | The account locks for 15 minutes (by design). Wait, or sign in as an Admin and reactivate the user (Admin, Users), which clears the lock. |
| A change in `shared/` does not show                 | `npm run build:shared`.                                                                                                                   |
| Ports 4000, 5173, 8000, 8025, 5678, 3001 busy       | Stop whatever uses them, or change `API_PORT` / the Vite port.                                                                            |

## 8. What is still open before this goes online

Local use is complete. Before real clients and real money, read `CODEBASE_AUDIT_REPORT.md`. The main items: real hosting and a deploy guide (none exists), private B2 storage instead of local disk, Safepay and B2 tested for real (neither has been), Demo payments blocked in production, link-bearing emails scrubbed from the outbox, a Content-Security-Policy, backups, `TRUST_PROXY` set on the host, and a privacy page that mentions WhatsApp, live chat and the AI provider. None of these affects your laptop.
