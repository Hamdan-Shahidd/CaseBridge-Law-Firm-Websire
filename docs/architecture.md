# Architecture

How CaseBridge is put together and why. [specification.md](specification.md) describes what the product does; this document records the design decisions, libraries and the solutions to the harder problems.

## 1. Decisions

| Topic | Decision |
| --- | --- |
| Hosting budget | Free tiers wherever possible. The only paid item is a custom domain. |
| Case visibility | **Staff and Admin see all cases.** **Lawyers see only cases they are assigned to** (`cases.lawyerIds`). **Clients see only their own cases** (`cases.clientIds`) and only client-visible data. |
| Client without a case | A visitor who creates an account at booking is a Client with no cases. Their portal shows consultation history only. |
| Names | Client and party names can be entered in **Urdu script as well as Roman script**. Every name field accepts both (`dir="auto"`). |
| Layout | A `shared/` workspace holds Zod schemas, enums and the permission matrix. Server code is grouped by feature (`server/src/modules/<module>/`). |
| i18n | i18next with English and Urdu. RTL-safe Tailwind logical classes (`ms-`, `pe-`, `start-`, `end-`) throughout. |
| File storage | **Backblaze B2** in production (10 GB free, no card), through its S3-compatible API. Development and tests keep files on the local disk. |
| Drafts | AI drafts are edited in the app in a rich-text editor, then downloaded as **.docx**. |
| LLM provider | **Google Gemini** through the `google-genai` SDK, chosen by `LLM_PROVIDER` and `LLM_MODEL` (no model name is built in). Until a key is set, a scripted **fake provider** runs the chat for tests and demos at no cost. Drafting sends case facts to a real provider only when `LLM_ALLOW_CASE_DATA=true`, because a free tier may let the provider use prompts. |
| Cookies | The custom domain puts both apps on one site: `www.<domain>` for the client and `api.<domain>` for the API. Cookies are `httpOnly; Secure; SameSite=Lax`. |

## 2. Repository layout

```text
casebridge/
├─ client/                 React + Vite
│  └─ src/ app/ (router, role layouts) · features/<module>/{api,components,pages} · components/ui (shadcn) · lib/ · i18n/
├─ server/                 Express API
│  └─ src/ config/ · db/ · middleware/ (auth, rbac, validate, audit, error)
│         modules/<module>/{model,schema,routes,controller,service}.ts + __tests__/
│         services/ (notify, email, storage, audit, conflict, docx) · jobs/ · internal/ (routes only the AI service may call)
├─ shared/                 Zod schemas, enums (roles, statuses), permission matrix, API types
├─ ai-service/             FastAPI
│  └─ app/ main.py · config.py · llm/ (provider interface) · chat/ · drafting/ · tools/ · guardrails/ · express.py
│     tests/ · pyproject.toml (uv)
├─ e2e/                    Playwright journeys
├─ docs/                   Specification, architecture, conventions, integration guides
├─ n8n/  chatwoot/  waha/  Optional integrations: workflows and local setup scripts
├─ .github/workflows/      CI
├─ docker-compose.yml      MongoDB (a replica set) + Mailpit, and the optional integration services
└─ package.json            npm workspaces: client, server, shared
```

## 3. Libraries

### Client

| Library | Why |
| --- | --- |
| React + Vite + TypeScript, React Router | Nested layouts give each role its own area. |
| TanStack Query | Caches server data, refetches after changes, handles pagination. |
| React Hook Form + Zod (`@hookform/resolvers`) | Forms reuse the Zod schemas from `shared/`. |
| Tailwind + shadcn/ui (Radix) + lucide-react | Accessible components, which helps reach Lighthouse 90+. |
| FullCalendar (daygrid and timegrid, MIT) + `temporal-polyfill` | Day, week and month hearing views. Loaded only on the calendar page. |
| Tiptap (MIT core) | Rich-text editor for drafts. Stores structured JSON that converts cleanly to .docx. |
| date-fns + `@date-fns/tz` | Store UTC, display Asia/Karachi time. |
| i18next + react-i18next | English and Urdu strings. |
| three.js (client only) | The home page story. Loaded by dynamic import, never in the first bundle. |
| Vitest + React Testing Library + MSW | Component tests with a mocked API. |

### Server

| Library | Why |
| --- | --- |
| Express 5 | Async errors reach the central error handler without wrappers. |
| Mongoose | Turn on `sanitizeFilter` against NoSQL injection. `express-mongo-sanitize` is unmaintained and breaks on Express 5. |
| Zod (from `shared/`) | One `validate()` middleware for body, query and params. |
| jsonwebtoken, cookie-parser | Access and refresh JWTs in httpOnly cookies. |
| bcryptjs | Pure JS, so no native build problems on Windows. |
| helmet, cors, express-rate-limit | The OWASP baseline from the specification. |
| pino + pino-http | Structured logs with request IDs. |
| multer + file-type | Uploads, plus a magic-byte check that a file really is PDF, JPG, PNG or DOCX. |
| `@aws-sdk/client-s3` + `s3-request-presigner` | Short-lived signed downloads. Works with R2, B2 and MinIO. A local-disk driver exists for tests. |
| nodemailer + handlebars | SMTP sending, and admin-editable templates that can't run code. |
| ics | `.ics` attachments for bookings. |
| docx, pdfkit | Turn a Tiptap draft into a .docx file (right-to-left paragraphs for Urdu included) and produce PDF invoices. |
| node-cron + a Mongo outbox in `notifications` | Retries, a delivery log and exactly-once sending, without Redis. |
| A small matcher (no library) | Fuzzy matching for the conflict check (see section 6). |
| Vitest + Supertest + mongodb-memory-server (replica-set mode) | Tests run against real indexes and transactions, including the 20-parallel-holds test. |
| tsx (dev), tsc (build) | Simple TypeScript tooling. |

### AI service

| Library | Why |
| --- | --- |
| FastAPI + uvicorn, pydantic v2 + pydantic-settings | Typed configuration from environment variables. |
| `google-genai` behind a small `LLMProvider` interface | `LLM_PROVIDER` (`fake` or `gemini`) and `LLM_MODEL` choose it. The service runs its own tool loop (the SDK's automatic function calling is off) to cap rounds, validate arguments and log calls. |
| httpx2 | Calls the Express `/internal/*` endpoints with the service token. The service never connects to MongoDB. |
| jinja2 | Fills the fixed parts of drafting templates. The LLM writes only the free-text sections. |
| pytest + pytest-asyncio | The fake provider stands in for the LLM, and `httpx2.MockTransport` for Express. |
| uv, ruff, pyright | Fast installs, linting and type checks. |

The AI service returns draft content as structured sections. Express stores it as a Tiptap document and produces the .docx file, because .docx export is not an AI task.

### Tooling notes

- **TypeScript stays on 6.0.** typescript-eslint does not support 7 yet.
- **`shared/` compiles to `dist/`.** Root scripts and `npm run dev` build it; run `npm run build:shared` after editing it if you run one workspace's scripts on their own.
- **API port:** `API_PORT` locally. Hosts set `PORT`, used when `API_PORT` is unset.

## 4. Hosting on free tiers

Free-tier limits change. Check each provider's current terms before deploying.

| Piece | Service | Notes |
| --- | --- | --- |
| Domain | Paid (the one cost) | `www.<domain>` for the client, `api.<domain>` for the API, `ai.<domain>` optional. |
| Client | Vercel Hobby | Free static hosting. |
| API | Render free web service | Sleeps after about 15 minutes idle, with a 30–60 s cold start. See "Scheduled jobs" below. |
| AI service | Render free (second service) | Can sleep; a cold start on the first chat message is acceptable. Callable only by Express, with a service token. |
| Database | MongoDB Atlas M0 | 512 MB, a replica set (so transactions work), daily backups. Files go to object storage, never into MongoDB. |
| Email | Resend or Brevo free tier | Verify SPF and DKIM on the custom domain so mail isn't marked as spam. |
| File storage | Backblaze B2 | S3-compatible; `STORAGE_DRIVER=s3` and the `S3_*` settings. Keep the bucket private. The host's disk is erased on restarts, so never `local` there. |
| CI | GitHub Actions | Lint, unit and API tests, and the Playwright journeys on every push and pull request. |
| Keep-alive and scheduled jobs | cron-job.org (free) | See below. |

### Scheduled jobs on a server that sleeps

- **Instant emails** (hearing changed, booking confirmed, task assigned) are sent from the request that caused them, through the outbox. The server is awake at that moment.
- **Reminders** (24 hours before a booking, the day before a hearing) live in one idempotent `runDueJobs()` function. Two things call it:
  - node-cron, while the server is awake;
  - `POST /internal/jobs/run`, protected by a secret header, called by cron-job.org every 10–15 minutes. These calls also keep the API awake during the day.
- If the free hours run short with two services, let the AI service sleep and keep only the API pinged.

## 5. Collections beyond the core

| Collection or field | Why |
| --- | --- |
| `settings` | Firm details and office hours. |
| `paymentSettings` | The booking charge (none, full fee or deposit) and the demo-payment switch, kept in the payments module. |
| `timeEntries`, `feeAgreements`, `invoices` | Billing. Money is whole paisa. Invoices are numbered when issued and never deleted. |
| `payments` | Every attempt to take money and every refund. |
| `authSessions` | Refresh tokens, stored hashed, grouped into one family per login for rotation and reuse detection. |
| `authTokens` | One-time invite and password-reset links, stored hashed with expiry. |
| `notifications.subject`, `.text` | The outbox stores each rendered email, so a retry sends exactly what was first queued. |
| `caseNotes` | Internal notes in their own collection, so no `/portal` query can return them by accident. |
| `documents.groupId` | Links the versions of one document. |
| `faqs`, `drafts` | The chatbot FAQ list, and AI drafts with status `needs_review` or `approved`. |
| `chatSessions` | One conversation each, for staff review: messages, tool events, the times offered and the hold. Deleted 180 days after its last message. |
| `automationevents` | Events sent to n8n, one per record and kind, kept 30 days. |
| `whatsappSessions`, `whatsappConversations`, `whatsappMessages`, `whatsappEvents` | The WhatsApp inbox: the linked number, conversations, messages (unique WAHA id) and webhook events (unique event id, 14 days). |

## 6. Design notes for the harder parts

### Booking without double-booking or overlaps

- Each consultation stores `units`: the 30-minute blocks it covers (one block for a 30-minute slot, two for a 60-minute slot).
- A **unique compound multikey index on `{lawyerId, units}`**, partial on status `held` or `confirmed`, means no two active bookings can share any 30-minute block. This also covers a lawyer changing slot length from 30 to 60 minutes.
- Placing a hold:
  1. Mark this lawyer's expired holds on those blocks as `expired`.
  2. Insert the new hold.
  3. A duplicate-key error becomes "slot just taken".

  This does not rely on MongoDB's TTL cleanup, which runs only about once a minute.
- A partial TTL index removes `expired` holds after a day. Confirmed bookings are never touched.

### Conflict check with Roman and Urdu names

Built in `server/src/modules/intakes/matching/`; the word lists are in `words.ts`.

- **Roman script:** lower-case; remove dots, marks and extra spaces; leave out titles (Mr, Dr, Ch., Syed and the like) and company endings; split off what follows s/o, d/o, w/o, bin or bint as the parent's name; one spelling for common variants (Muhammad, Mohammad, Mohd, M.); join Abdul compounds.
- **Urdu script:** Unicode NFKC; remove vowel marks and the stretching line; map Arabic letter forms to Urdu forms; the same titles and relation words in Urdu.
- **Matching:** word by word, in any order: equal, a typing slip (edit distance counting swapped letters), the same consonant skeleton, or an initial. "Muhammad" in only one name is overlooked. Each hit lists its reasons.
- **Across scripts:** consonant skeletons are compared, and parties may have `aliases`. Such hits are never more than "possible".
- **No database name keys:** every client, case party and intake party is compared in memory, so a changed rule needs no migration and no filter can hide a candidate. Revisit if parties reach tens of thousands.
- The check finds candidates; a Lawyer decides.

### Chatbot and drafting

- **The AI service has no database.** Express keeps conversations, FAQs and drafts, and checks every answer against a schema before using it. The only endpoints the service may call are `/internal/slots`, `/internal/bookings/hold` and `/internal/bookings/confirm`. FAQs and the case facts for a draft travel in the request Express makes, so the service can read nothing it was not sent.
- **Two secrets:** `AI_SERVICE_TOKEN` (Express to the service) and `INTERNAL_API_TOKEN` (the service to `/internal/*`). They must differ. With `AI_SERVICE_URL` unset, the chat offers a booking and "Ask a person" only.
- **No invented times:** only a slot id Express issued in that conversation can be held; the widget's time buttons come from Express's own record; the service replaces any reply naming a time, date or weekday that no tool or FAQ gave it.
- **No legal advice:** a check in code runs before the model (English, Urdu, Roman Urdu) and another on its reply. The Urdu and Roman Urdu fixed replies should be reviewed by an Urdu reader.
- **Limits:** 20 messages per address per 10 minutes, 40 per conversation, 300 a day for the firm, one live hold per conversation, 5 tool rounds per message.
- **Drafts are for Lawyers only** (create, read, edit, approve, share), on their own cases. Any edit removes the approval. Sharing makes a client-visible `.docx`; sharing again adds a version.
- **Case facts** reach a real provider only with `LLM_ALLOW_CASE_DATA=true`.
- **Retention:** chat transcripts hold what visitors typed, including booking details. 180 days is `CHAT_RETENTION_DAYS` in `shared/src/chat.ts`.

### Billing and payments

- **Money is whole paisa.** Hourly time is priced to the nearest paisa. PDF invoices use pdfkit; Urdu text is set in Gulzar.
- **All payment code is in `server/src/modules/payments/`.** Bookings only offer to reserve a held time and confirm it later (`bookings/reservation.ts`), and ask a hook whether a free confirmation is allowed.
- **Two checkout routes:** `POST /public/payments/booking` for visitors and `POST /portal/invoices/:id/checkout` for clients, because each has its own access rule.
- **With a fee set, a booking is confirmed by payment.** The hold lasts 10 minutes from the first checkout; trying again does not extend it. Money that arrives later books the time if it is still free, and is refunded if not.
- **Refunds:** automatic when a visitor cancels (only possible more than 24 hours ahead) or the firm cancels. Admins refund anything else. A refund Safepay refuses is marked for the office to do by hand.
- **The payer's return from Safepay is never proof:** the server asks Safepay, or waits for the signed notice.
- **Demo payments** let anyone mark a payment paid without paying. The switch is for demonstrations only.
- **The chatbot cannot take a fee:** with one set, it sends the visitor to the booking page.

### n8n automations (optional)

- **Decision:** the API tells n8n about events and n8n sends the emails and WhatsApp. Off unless `N8N_WEBHOOK_BASE_URL` is set. Setup and testing are in [integrations/n8n.md](integrations/n8n.md); workflows in `n8n/workflows/`; code in `server/src/modules/automation/`.
- **The webhook carries an id only.** n8n fetches details from `/internal/automation/*` with its own token (`N8N_API_TOKEN`), so no personal data is pushed. One event per record and kind (unique index); the claim step gives exactly one execution the work.
- **At least once.** An unfinished claim is sent again after 10 minutes, up to 6 attempts.
- **Reminders** come from n8n (24 h and 2 h, claimed atomically). The built-in 24-hour email is skipped while `N8N_REMINDERS=true`. The booking emails with the private manage link and calendar file stay in the API, so workflow 2 notifies the firm only.

### Chatwoot live chat (optional)

- **Decision:** the official website widget, loaded once from `RootLayout` on the website and portal pages (not `/book`, `/pay`, `/app`). Setup in [integrations/chatwoot.md](integrations/chatwoot.md); code in `client/src/features/support/` and `server/src/modules/support/`.
- **Identity comes from the API.** `GET /support/chat-identity` returns the session user's id, name and email with an HMAC of the id (`CHATWOOT_IDENTITY_KEY`). No key, no identification: the person stays anonymous.

### WhatsApp through WAHA (optional)

- **Decision:** WAHA (WhatsApp HTTP API) holds the WhatsApp connection; the API talks to it with `X-Api-Key` and receives HMAC-signed webhooks. Staff and Admins use `/app/whatsapp`; only Admins link or unlink the number. Setup in [integrations/whatsapp.md](integrations/whatsapp.md); code in `server/src/modules/whatsapp/` and `client/src/features/whatsapp/`.
- **Sends are saved first, then sent,** so a refusal stays in the history as "Not sent". WAHA's own "message sent" event links a message whose send call failed after the message had gone out.

## 7. Known limitations

- Safepay has only been exercised against a stand-in for the gateway and Safepay's sandbox checkout page; a full sandbox payment, refund and webhook round trip still needs to be run.
- Invoices that are partly paid, tax lines and editing a draft invoice are not built (void it and make another).
- "Clients can download their data" (specification section 6) has no module yet.
- WhatsApp messages have no retention policy or data export.
- Live chat needs a Chatwoot server (self-hosted, or Chatwoot Cloud, which is a paid plan).
- WAHA is an unofficial WhatsApp client: the number can be blocked, and it needs a server of its own.
- The Urdu text has not been reviewed by a native reader, and the project has not been reviewed for use with real clients.

## 8. Risks

| Risk | Mitigation |
| --- | --- |
| A client sees another client's data, or a lawyer sees a case they are not assigned to | A central policy layer, client-safe serializers, a permission-matrix test generated from the route table, and the security review in [security.md](security.md). |
| Double bookings | The units index and the 20-parallel test (section 6). |
| The free API sleeps, so reminders do not run and the first request is slow | The external cron trigger plus keep-alive pings (section 4). Ping more often on demo day. |
| The conflict check misses a match, especially across Roman and Urdu scripts | Normalisation, aliases and the consonant key; the Lawyer's decision stays mandatory. |
| SEO on a client-rendered site | Lighthouse is fine with client-side meta tags. Social previews and non-Google crawlers need prerendering, which is optional later. |
| Emails land in spam | A verified custom domain with SPF and DKIM through Resend or Brevo. |
| The AI gives legal advice or invents slots | A legal-advice check (English, Urdu and Roman Urdu) that returns a fixed reply, slots taken only from API results, tests with a fake LLM, and rate limits at Express. |
