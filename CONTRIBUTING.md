# Contributing to CaseBridge

This guide covers how to run the project, how the code is organised, the rules every change follows, and the checks to run before opening a pull request.

## Project layout

| Folder        | Contents                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------- |
| `client/`     | React 19, Vite, TypeScript, Tailwind 4, shadcn/ui, React Router, TanStack Query, i18next       |
| `server/`     | Node 24, Express 5, TypeScript, Mongoose, Zod, pino                                            |
| `shared/`     | Zod schemas, types, enums and the permission matrix used by both sides                         |
| `ai-service/` | Python 3.12, FastAPI, managed with uv. AI features only; it never touches MongoDB.             |
| `e2e/`        | Playwright browser journeys                                                                    |
| `n8n/`        | Optional automation workflows and a local setup script                                         |
| `chatwoot/`   | Optional live-chat server for local use                                                        |
| `waha/`       | Optional WhatsApp gateway setup script                                                         |
| `docs/`       | Specification, architecture, conventions and integration guides (see the index in `README.md`) |

- Server code lives in `server/src/modules/<module>/`, with tests in `__tests__/`.
- Client code lives in `client/src/features/<module>/{api,components,pages}`. Routes and layouts are in `app/`, and shadcn components are in `components/ui/`.

## Getting started

```bash
npm install                  # all npm workspaces
docker compose up -d         # MongoDB :27017 and Mailpit (inbox at http://localhost:8025)
npm run dev                  # shared watcher, API :4000, web :5173
```

First run: copy `.env.example` to `.env` in `server/`, `client/` and `ai-service/`, set `JWT_ACCESS_SECRET` in `server/.env`, then create the first Admin with `seed:admin` and open the invite link from Mailpit. The full walkthrough is in [docs/local-development.md](docs/local-development.md).

```bash
npm run seed:admin -w @casebridge/server -- --name "Full Name" --email you@example.com
npm run seed:content -w @casebridge/server   # sample practice areas, lawyers, working hours, articles
npm run seed:demo -w @casebridge/server      # a demo firm: 20 clients, 15 cases (see docs/demo.md)
```

The AI service (website assistant and drafting) runs beside the app:

```bash
uv run --directory ai-service uvicorn app.main:app --reload --port 8000
```

Set `AI_SERVICE_URL=http://localhost:8000` and the same two tokens in `server/.env` and `ai-service/.env`. `LLM_PROVIDER=fake` (the default) needs no key.

## Checks

Run from the repository root. CI runs the same steps (`.github/workflows/ci.yml`).

```bash
npm run lint                 # ESLint and Prettier check
npm run typecheck
npm test                     # server and client
npm run build
npm run test:e2e             # 9 Playwright journeys; needs docker compose up -d, uv and Chrome
```

```bash
cd ai-service
uv run ruff check . && uv run ruff format --check . && uv run pyright
uv run pytest
```

One workspace or one test file:

```bash
npm test -w @casebridge/server -- src/config/__tests__/env.test.ts
npm test -w @casebridge/client
```

Format everything with `npm run format` (and `uv run ruff format .` for Python). Do not disable a lint rule, skip a test or loosen a configuration to get a check to pass; fix the cause.

## Rules every change follows

- Every route has Zod validation, an authentication and role check, and an audit log entry for case, document or user access. See [docs/api-conventions.md](docs/api-conventions.md).
- Responses are `{ data }` or `{ error: { code, message } }`. Stack traces never reach the client.
- Access: Admin and Staff see all cases. Lawyers see only cases they are assigned to. Clients see only their own cases and only documents marked `visibility=client`. Internal notes never reach `/portal`.
- Records are deactivated, never hard-deleted.
- Times are stored in UTC and shown in Asia/Karachi.
- Names accept Urdu script as well as Roman.
- Every UI string goes through i18next, and layouts use direction-safe classes so Urdu can be right to left. See [docs/ui-conventions.md](docs/ui-conventions.md).
- Public copy follows [docs/content-guidelines.md](docs/content-guidelines.md): no "best lawyer" wording, rankings or win-rate claims, and no legal advice from the AI.
- Write or update tests with every feature.
- Never commit `.env` files, secrets or real client data. Seed data is fake.
- Prefer free or open-source services. Say so in the pull request before adding anything that needs a card or a paid plan.

## Things to know

- `shared/` compiles to `dist/`. After editing it, run `npm run build:shared` before using a single workspace's scripts.
- Relative imports in `server/` and `shared/` end in `.js` (Node ESM).
- Express 5 makes `req.query` read-only. Read parsed input from `res.locals.validated`.
- Mongoose `sanitizeFilter` is on, so wrap each of your own operator objects in `mongoose.trusted()`, including those inside `$or`. Wrapping the array is not enough and silently matches nothing.
- Who may call a route is declared in the route table (`server/src/http/routes.ts`) and `PERMISSIONS` in `shared`. A test calls every route as every role.
- Requests that change data must carry a trusted `Origin` header. Tests use `browser(app)` from `server/src/test/helpers.ts`.
- Money is whole paisa (`shared/src/money.ts`). Payment code stays in `server/src/modules/payments/`. The Safepay webhook is mounted before the JSON parser because its signature covers the raw bytes.
- Express form schemas are also what the client sends after parsing, so an optional field they turn into `null` must accept `null` back.
- The design system (tokens, components, every state, light/dark/right-to-left) is at `/styleguide` in development. Text contrast is enforced by a test, so token changes must keep WCAG AA.
- Locally the API port is `API_PORT`; hosts set `PORT`.
- TypeScript stays on 6.0 until typescript-eslint supports 7.
- The AI service tests use `httpx2`, not `httpx`. The service reads real environment variables over `.env`, and its tests clear them so a developer's own keys never change a result.
- Server tests run in Vitest's `threads` pool, because the default process pool crashes at random on Windows. A full run can still exit with `0xC0000409` (npm code 3221226505) when a worker dies as it starts. Running the files one at a time is reliable: `npm test -w @casebridge/server -- --no-file-parallelism`.
- Playwright journeys are in `e2e/`. Their seed empties its database and refuses one whose name does not end in `_e2e`.
- ESLint and Prettier do not cover Python. Use ruff there.

## Optional integrations

Each integration is off until configured, and the API never waits for it.

- **n8n automations:** [docs/integrations/n8n.md](docs/integrations/n8n.md). The API only emits events (`server/src/modules/automation/`); a failed send must not fail the request. Emails to people stay plain text.
- **Live chat (Chatwoot):** [docs/integrations/chatwoot.md](docs/integrations/chatwoot.md). The browser gets only the public website token; who a signed-in visitor is comes from `GET /support/chat-identity`, signed on the server.
- **WhatsApp (WAHA):** [docs/integrations/whatsapp.md](docs/integrations/whatsapp.md). The WAHA key and webhook key stay on the server. Only call endpoints that exist in WAHA's OpenAPI document. The webhook is mounted before the JSON parser.
