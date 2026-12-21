# CaseBridge

Law firm website and client portal for Pakistani firms.

- `docs/SPEC.md` is the source of truth for features.
- `docs/PLAN.md` holds the decisions, libraries, slice order and risks. Follow its slice order, and update it when a decision changes.

## Stack

- `client/`: React 19, Vite, TypeScript, Tailwind 4, shadcn/ui, React Router, TanStack Query, React Hook Form + Zod, i18next
- `server/`: Node 24, Express 5, TypeScript, Mongoose, Zod, pino
- `shared/`: Zod schemas, types and enums used by both
- `ai-service/`: Python 3.12, FastAPI, managed with uv. AI features only; it never touches MongoDB.

## Commands

Run from the repo root.

```bash
npm install                  # all npm workspaces
docker compose up -d         # MongoDB :27017 and Mailpit (inbox at http://localhost:8025)
npm run dev                  # shared watcher, API :4000, web :5173
npm run lint                 # ESLint + Prettier check
npm run typecheck
npm test                     # server and client
npm run test:e2e             # 9 Playwright journeys; needs docker compose up -d, uv and Chrome
npm run build
npm run format               # Prettier on everything
npm run seed:admin -w @casebridge/server -- --name "Full Name" --email you@example.com
npm run seed:content -w @casebridge/server   # sample practice areas, lawyers, working hours, articles
npm run seed:demo -w @casebridge/server      # a demo firm: 20 clients, 15 cases (see docs/DEMO.md)
```

One workspace or one test file:

```bash
npm test -w @casebridge/server -- src/config/__tests__/env.test.ts
npm test -w @casebridge/client
```

AI service (needed for the website chat and drafting):

```bash
uv run --directory ai-service uvicorn app.main:app --reload --port 8000
cd ai-service && uv run pytest
cd ai-service && uv run ruff check . && uv run ruff format --check . && uv run pyright
```

To switch chat and drafting on locally, set `AI_SERVICE_URL=http://localhost:8000` and the two tokens in `server/.env`, the same two tokens in `ai-service/.env`, and run the AI service beside `npm run dev`. `LLM_PROVIDER=fake` (the default) needs no key.

First run: copy `.env.example` to `.env` in `server/`, `client/` and `ai-service/`, set `JWT_ACCESS_SECRET` in `server/.env`, then create the first Admin with `seed:admin` and open the invite link from Mailpit. The first server test run downloads a MongoDB binary (about 780 MB) into `node_modules/.cache`.

## Layout

- Server: `server/src/modules/<module>/`, with tests in `__tests__/`
- Client: `client/src/features/<module>/{api,components,pages}`; routes and layouts in `app/`; shadcn components in `components/ui/`

## Rules

- Every route: Zod validation, auth and role check, and an audit log entry for case, document or user access.
- Responses are `{ data }` or `{ error: { code, message } }`. Never leak stack traces.
- Access: Admin and Staff see all cases. Lawyers see only cases they are assigned to. Clients see only their own cases, and only documents marked `visibility=client`. Internal notes never reach `/portal`.
- Records are deactivated, never hard-deleted.
- Times are stored in UTC and shown in Asia/Karachi.
- Names accept Urdu script as well as Roman.
- Every UI string goes through i18next, and layouts use direction-safe classes so Urdu can be right to left.
- Write or update tests with every feature. Run the `verify` skill before committing.
- Never commit `.env` files or real client data. Seed data is fake.
- Public copy follows the `legal-content-rules` skill: no "best lawyer" wording, rankings or win-rate claims, and no legal advice from the AI.
- Solo developer on free tiers (only the domain is paid). Say so before adding anything that needs a card or a paid plan.

## Gotchas

- `shared/` compiles to `dist/`. After editing it, run `npm run build:shared` before using a single workspace's scripts.
- Relative imports in `server/` and `shared/` end in `.js` (Node ESM).
- Express 5 makes `req.query` read-only. Read parsed input from `res.locals.validated`.
- Mongoose `sanitizeFilter` is on, so wrap each of your own operator objects in `mongoose.trusted()`, including those inside `$or`: wrapping the array is not enough and silently matches nothing.
- The design system (tokens, components, every state, light/dark/right-to-left) is at `/styleguide` in development. Text contrast is enforced by a test, so token changes must keep WCAG AA.
- Who may call a route is declared in the route table (`server/src/http/routes.ts`) and `PERMISSIONS` in shared; a test calls every route as every role.
- Requests that change data must carry a trusted `Origin` header. Tests use `browser(app)` from `server/src/test/helpers.ts`.
- Server tests run in Vitest's `threads` pool; the default process pool crashes at random on Windows. The full run still often exits with 0xC0000409 (npm code 3221226505): a worker dies as it starts, whatever the file. Running files one at a time has been reliable, at about 5 minutes: `npm test -w @casebridge/server -- --no-file-parallelism`.
- Locally the API port is `API_PORT`; hosts set `PORT`.
- TypeScript stays on 6.0 until typescript-eslint supports 7.
- The AI service tests use `httpx2`, not `httpx`.
- The AI service reads real environment variables over `.env`; its tests clear them so a developer's own keys never change a result.
- Express form schemas are also what the client sends after parsing, so an optional field they turn into `null` must accept `null` back.
- Money is whole paisa (`shared/src/money.ts`). Payment code stays in `server/src/modules/payments/`; the Safepay webhook is mounted before the JSON parser because its signature covers the raw bytes.
- Playwright journeys are in `e2e/`. Their seed empties its database, and refuses one whose name does not end in `_e2e`.
- A hook runs ESLint `--fix` and Prettier on each file changed with the Edit or Write tools. After changing files through a shell command, run `npm run format` and `npm run lint`. The hook does not cover Python; use ruff.

- n8n automations are optional (`N8N_SETUP.md`). The API only emits events through `server/src/modules/automation/`; it never waits for n8n, and a failed send must not fail the request. Emails to people stay plain text.
- Live chat (Chatwoot, optional): the browser gets only the public website token. Who a signed-in visitor is comes from `GET /support/chat-identity`, signed on the server. See `CHATWOOT_SETUP.md`.
- WhatsApp (WAHA, optional): the WAHA key and webhook key stay on the server (`WAHA_*` in `server/.env`). Only call endpoints that exist in WAHA's OpenAPI document. The webhook is mounted before the JSON parser (its signature covers the raw bytes). See `WAHA_SETUP.md`.

## Project skills

| Skill                 | Use it when                                                                       |
| --------------------- | --------------------------------------------------------------------------------- |
| `casebridge-api`      | Adding or changing anything in `server/` or an API contract in `shared/`          |
| `casebridge-ui`       | Adding or changing pages, components, forms or styles in `client/`                |
| `legal-content-rules` | Writing public page copy, email templates, chatbot prompts or AI drafting prompts |
| `verify`              | Before every commit, and when asked whether everything passes                     |
