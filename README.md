# CaseBridge

A website and client portal for Pakistani law firms, in English and Urdu.

## What it does

- **Visitors** read about practice areas and lawyers, read general legal articles, book a consultation and ask a website assistant about the firm.
- **The firm** handles intake with a conflict check, cases, documents, hearings, tasks, billing, payments, reports and lawyer-reviewed AI drafts.
- **Clients** follow their case, send requested documents, message their lawyer and pay invoices.

Access is limited by role, access to cases, documents and users is logged, and records are deactivated rather than deleted. Times are stored in UTC and shown in Pakistan time.

The website assistant does not give legal advice.

## Built with

| Part          | Technology                                                        |
| ------------- | ----------------------------------------------------------------- |
| `client/`     | React 19, Vite, TypeScript, Tailwind 4, shadcn/ui, TanStack Query |
| `server/`     | Node 24, Express 5, TypeScript, MongoDB with Mongoose, Zod        |
| `shared/`     | Schemas and types used by both                                    |
| `ai-service/` | Python 3.12, FastAPI, managed with uv                             |

## Run it locally

You need Node 24, Docker Desktop and, for the website assistant and drafting, [uv](https://docs.astral.sh/uv/). No paid service or API key is needed.

Install, and start MongoDB and the test email inbox:

```bash
npm install
docker compose up -d
```

Copy `.env.example` to `.env` in `server/`, `client/` and `ai-service/`. In `server/.env`, replace `JWT_ACCESS_SECRET` with a long random value:

```bash
node -e "console.log(crypto.randomBytes(48).toString('base64url'))"
```

Add either a made-up firm to click through (see [docs/demo.md](docs/demo.md) for its accounts):

```bash
npm run seed:demo -w @casebridge/server
```

or your own first Admin, with some sample content:

```bash
npm run seed:admin -w @casebridge/server -- --name "Full Name" --email you@example.com
npm run seed:content -w @casebridge/server
```

Start the app:

```bash
npm run dev
```

| What             | Address               |
| ---------------- | --------------------- |
| Website          | http://localhost:5173 |
| API              | http://localhost:4000 |
| Test email inbox | http://localhost:8025 |

All email goes to the test inbox, including the Admin's invite link.

### The website assistant and drafting

They need the AI service running as well. Set `AI_SERVICE_URL=http://localhost:8000` in `server/.env`, and put the same two random values for `AI_SERVICE_TOKEN` and `INTERNAL_API_TOKEN` in both `server/.env` and `ai-service/.env`. Then, in a second terminal:

```bash
uv run --directory ai-service uvicorn app.main:app --reload --port 8000
```

By default it uses a rule-based demo model, so no key is needed.

## Check it

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

The first server test run downloads a MongoDB binary of about 780 MB. The end-to-end journeys need Docker, uv and Chrome.

## Optional integrations

Each is off until configured, and the site works without them.

| Integration | What it adds                                                   | Guide                                                          |
| ----------- | -------------------------------------------------------------- | -------------------------------------------------------------- |
| n8n         | Email notifications, appointment reminders and a daily summary | [docs/integrations/n8n.md](docs/integrations/n8n.md)           |
| Chatwoot    | A live-chat widget for visitors and clients                    | [docs/integrations/chatwoot.md](docs/integrations/chatwoot.md) |
| WAHA        | A WhatsApp inbox for staff                                     | [docs/integrations/whatsapp.md](docs/integrations/whatsapp.md) |
| Safepay     | Online payments for bookings and invoices                      | [docs/architecture.md](docs/architecture.md)                   |

## Documentation

- [docs/specification.md](docs/specification.md): what the product does
- [docs/architecture.md](docs/architecture.md): design decisions, libraries, hosting and risks
- [docs/local-development.md](docs/local-development.md): every setting and key, setup and troubleshooting
- [docs/api-conventions.md](docs/api-conventions.md), [docs/ui-conventions.md](docs/ui-conventions.md), [docs/design-tokens.md](docs/design-tokens.md), [docs/content-guidelines.md](docs/content-guidelines.md): how code and copy are written
- [docs/security.md](docs/security.md) and [docs/performance.md](docs/performance.md): review results
- [docs/demo.md](docs/demo.md): the demo firm and a short tour
- [CONTRIBUTING.md](CONTRIBUTING.md): commands, rules and checks

All people, cases and firm details in the seed data are made up. The Urdu text has not yet been reviewed by a native reader, and the project has not been reviewed for use with real clients.
