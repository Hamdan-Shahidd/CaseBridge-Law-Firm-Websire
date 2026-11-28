# CaseBridge: Build Plan

Approved plan for building `docs/SPEC.md`. The spec is still the source of truth for features; this file records the layout, libraries, build order, decisions and risks. Update it when a decision changes.

## 0. Decisions so far

| Topic | Decision |
| --- | --- |
| Team | Solo developer. Keep process light: one branch per slice, `/code-review` before merging, no staging environment. |
| Budget | Free tiers wherever possible. The only paid item is a custom domain. |
| Case visibility | **Staff and Admin see all cases.** **Lawyers see only cases they are assigned to** (`cases.lawyerIds`). **Clients see only their own cases** (`cases.clientIds`) and only client-visible data. |
| Client without a case | A visitor who creates an account at booking is a Client with no cases. Their portal shows **consultation history only**. |
| Names | Client and party names can be entered in **Urdu script as well as Roman script**. Every name field accepts both (`dir="auto"`), even before the Urdu UI (G5) exists. |
| Layout | `shared/` workspace for Zod schemas, enums and the permission matrix. Server code grouped by feature (`server/src/modules/<module>/`). |
| i18n | i18next set up from day one with English strings only. Use RTL-safe Tailwind logical classes (`ms-`, `pe-`, `start-`, `end-`) from the first page. |
| G3 drafts | Edited in the app in a rich-text editor, then downloaded as **.docx**. |
| Cookies | The custom domain puts both apps on one site: `www.<domain>` for the client and `api.<domain>` for the API. Cookies are `httpOnly; Secure; SameSite=Lax`. |

### Still open (decide by the slice named)

| Topic | Options | Decide by |
| --- | --- | --- |
| Production file storage | Cloudflare R2 (10 GB free; needs a card on file) or Backblaze B2 (10 GB free). Both are S3-compatible, so the code is the same. | Slice 15 (documents) |
| LLM model | Set through `LLM_MODEL`. The default is `claude-opus-5-5`. A cheaper model for the public chat widget is your call. Tests use a fake provider, so development costs almost nothing. | Slice 26 (chatbot) |

## 1. Monorepo layout

```text
casebridge/
├─ client/                 React + Vite
│  └─ src/ app/ (router, role layouts) · features/<module>/{api,components,pages} · components/ui (shadcn) · lib/ · i18n/
├─ server/                 Express API
│  └─ src/ config/ · db/ · middleware/ (auth, rbac, validate, audit, error)
│         modules/<module>/{model,schema,routes,controller,service}.ts + __tests__/
│         services/ (notify, email, storage, audit, conflict, docx) · jobs/ · internal/ (routes only ai-service may call)
├─ shared/                 Zod schemas, enums (roles, statuses), permission matrix, API types
├─ ai-service/             FastAPI
│  └─ app/ main.py · config.py · llm/ (provider interface) · chat/ · drafting/ · tools/ · guardrails/ · express_client.py
│     prompts/ · templates/ · tests/ · pyproject.toml (uv)
├─ e2e/                    Playwright journeys
├─ docs/                   SPEC.md, PLAN.md, DEPLOY.md, DEMO.md
├─ .claude/  .github/workflows/
├─ docker-compose.yml      MongoDB (atlas-local image, a replica set) + Mailpit; local S3 storage joins at slice 15
└─ package.json            npm workspaces: client, server, shared
```

## 2. Libraries

### Client

| Library | Why |
| --- | --- |
| React + Vite + TypeScript, React Router | As in the spec. Nested layouts give each role its own area. |
| TanStack Query | Caches server data, refetches after changes, handles pagination. |
| React Hook Form + Zod (`@hookform/resolvers`) | Forms reuse the Zod schemas from `shared/`. |
| Tailwind + shadcn/ui (Radix) + lucide-react | Accessible components, which helps reach Lighthouse 90+. |
| TanStack Table | Server-paginated case, task and audit tables. |
| FullCalendar (React; daygrid/timegrid, MIT) | Day, week and month hearing views without building a calendar. |
| Tiptap (MIT core) | Rich-text editor for G3 drafts. Stores structured JSON that converts cleanly to .docx. |
| date-fns + `@date-fns/tz` | Store UTC, display Asia/Karachi time. |
| i18next + react-i18next | Set up on day one, so G5 is translation work, not a refactor. |
| Vitest + React Testing Library + MSW | Component tests with a mocked API. |

### Server

| Library | Why |
| --- | --- |
| Express 5 | Async errors reach the central error handler without wrappers. |
| Mongoose | As in the spec. Turn on `sanitizeFilter` against NoSQL injection. `express-mongo-sanitize` is unmaintained and breaks on Express 5. |
| Zod (from `shared/`) | One `validate()` middleware for body, query and params. |
| jsonwebtoken, cookie-parser | Access and refresh JWTs in httpOnly cookies. |
| bcryptjs | Pure JS, so no native build problems on Windows. |
| helmet, cors, express-rate-limit | The OWASP baseline from spec section 6. |
| pino + pino-http | Structured logs with request IDs. |
| multer + file-type | Uploads, plus a magic-byte check that a file really is PDF, JPG, PNG or DOCX. |
| `@aws-sdk/client-s3` + `s3-request-presigner` | Short-lived signed downloads. Works with R2, B2 and MinIO. A local-disk driver exists for tests. |
| nodemailer + handlebars | SMTP sending, and admin-editable templates that can't run code. |
| ics | `.ics` attachments for bookings. |
| docx | Turns a Tiptap draft into a .docx file, including right-to-left paragraphs for Urdu text. |
| node-cron + a Mongo outbox in `notifications` | Retries, a delivery log and exactly-once sending, without Redis. |
| A small matcher of our own (no library) | Fuzzy matching for the conflict check (see section 5). |
| Vitest + Supertest + mongodb-memory-server (replica-set mode) | Tests run against real indexes and transactions, including the 20-parallel-holds test. |
| tsx (dev), tsc (build) | Simple TypeScript tooling. |

### AI service

| Library | Why |
| --- | --- |
| FastAPI + uvicorn, pydantic v2 + pydantic-settings | As in the spec, with typed configuration from environment variables. |
| `anthropic` SDK (Tool Runner) behind a small `LLMProvider` interface | `LLM_PROVIDER` and `LLM_MODEL` choose the provider. Tests use a fake provider. Booking tools use `tool_choice: auto` with strict schemas, and the code handles a `refusal` stop reason. |
| httpx2 | Calls Express `/internal/*` endpoints with the service token. The service never connects to MongoDB. (Pydantic's successor to httpx, which Starlette's test client now requires.) |
| jinja2 | Fills the fixed parts of drafting templates. The LLM writes only the free-text sections. |
| pytest + pytest-asyncio + respx | Mocks Express and the LLM. At slice 26, check that respx supports httpx2. |
| uv, ruff, pyright | Fast installs, linting and type checks. |

The AI service returns draft content as structured sections. Express stores it as a Tiptap document and produces the .docx file, because .docx export isn't an AI task.

### Scaffolding notes (Phase 0)

- **TypeScript stays on 6.0.** typescript-eslint does not support 7 yet.
- **`shared/` compiles to `dist/`.** Root scripts and `npm run dev` build it; run `npm run build:shared` after editing it if you run one workspace's scripts on their own.
- **API port:** `API_PORT` locally. Hosts set `PORT`, used when `API_PORT` is unset.
- **Libraries join when first used.** Not installed yet: uploads, storage, `.ics`, `.docx`, TanStack Table, FullCalendar, Tiptap, date-fns.

### M1 notes (slices 1–4, built)

The approved design is in `docs/M1-PLAN.md`. Changes made while building it:

- **Collections:** sessions and one-time links are separate collections, `authSessions` and `authTokens` (section 5 below).
- **Access cookie lifetime:** the access cookie lives as long as the session (7 days idle), while the JWT inside it still expires after 15 minutes. With a 15-minute cookie the browser dropped it, so the API could never answer `TOKEN_EXPIRED` and the client could not tell "expired" from "signed out".
- **Logout is public**, so signing out works after the access token has expired.
- **Lock email** links to the forgot-password page instead of carrying its own reset link, so someone guessing passwords cannot make the system send reset links.
- **Extra Admin action:** reactivate a deactivated user.
- **Sign-out is a full page load** of `/login` after the server ends the session. Signing out inside the single-page app let the old page's guard redirect to `/login?next=<previous user's page>` (the router shows the new page before its navigation settles). A full load also leaves nothing from the session in memory on shared office computers.
- **Server tests** run in Vitest's `threads` pool: the default process pool crashed at random on Windows (0xC0000409).
- **Test database:** `mongodb-memory-server` downloads a MongoDB binary (about 780 MB) into `node_modules/.cache` the first time the server tests run.

### Slice 5 notes (design system, built)

- **Look:** Indus indigo (from ajrak and Multani pottery) on a cool marble white, ink text, quiet status colours. The one flourish is a stamp-paper guilloche band under the site header. Tokens are in `client/src/index.css`; rules in the `casebridge-ui` skill.
- **Type:** Atkinson Hyperlegible Next (clear I/l/1 and O/0 for case and CNIC numbers) replaces Geist. Urdu uses Gulzar (Nastaliq); only its Arabic-script subset loads, and only when Urdu text appears.
- **Contrast:** `client/src/styles/__tests__/contrast.test.ts` checks every token pairing in both themes against WCAG 2.2 AA and fails the build otherwise. It caught shadcn's inactive tab text, now fixed.
- **Right to left:** Radix components need `Direction.Provider` (added in `Providers.tsx`, following `<html dir>`); without it radios and menus misplace their parts in Urdu.
- **/styleguide:** development builds only (or `VITE_SHOW_STYLEGUIDE=true`), so its sample text is English, outside i18next.
- **Components added:** textarea, select, checkbox, radio-group, calendar, tabs, sheet, dropdown-menu, skeleton, empty, sonner (without next-themes). Generated files changed for the design system are marked `CaseBridge:`.

### Slices 6–8 notes (public site, content admin, enquiries, built)

- **Public API** is under `/api/v1/public/`; content management under `/api/v1/admin/`; the inbox under `/api/v1/enquiries`.
- **Collections:** `practiceAreas`, `lawyerProfiles`, `articles`, `enquiries`. A lawyer profile belongs to a user with the Lawyer role; it is hidden when unpublished or when that account is deactivated. The directory is sorted by name, never ranked.
- **Articles** are plain text (an empty line starts a paragraph, `## ` a heading), not rich text. Lawyers and Staff write drafts; only an Admin publishes or changes a published one.
- **Enquiries:** the public form is limited to `ENQUIRY_RATE_LIMIT_MAX` (5) per hour per address. Lawyers, Staff and Admins read the inbox; Staff and Admins change the status. No email is sent for a new enquiry yet.
- **Firm details** are made-up demonstration values in `client/src/config/firm.ts` until Admin settings (slice 23).
- **SEO** is set in the browser (`lib/seo.ts`): title, description, canonical, Open Graph and `LegalService` JSON-LD. Search engines that run JavaScript see it; link previews that do not will show only `index.html`. Pre-rendering is undecided. Set `VITE_SITE_URL` in production.
- **Booking buttons** open the contact form until online booking (slice 10).
- **Before launch:** a lawyer reviews the public copy. The privacy page states no retention period and cites no law.

### M3 notes (slices 9–11, built)

- **Double booking:** `consultations` has a unique index on `{lawyerId, units}` for `held` and `confirmed`. The API waits for it before listening. No code looks before writing: a duplicate key becomes `SLOT_TAKEN`.
- **Rules** are constants in `shared/src/booking.ts`: holds 10 minutes, changes until 24 hours before, bookings from 3 hours to 60 days ahead, a half-hour grid.
- **Paths differ from spec section 5:** booking routes are under `/api/v1/public/bookings/`, lawyers are addressed by slug, and `lookup` and `release` were added.
- **Slots** accept up to 61 days in one request, so the calendar loads once. Reading slots is under the general rate limit only; the stricter booking limit (30 per 15 minutes per address) covers everything that changes data, and lookup.
- **Online meetings:** a lawyer may offer online without saving a video link; the email then says the office will send one.
- **Manage link:** `/bookings/<id>/manage#<token>`. Only a hash is stored. The token stays in the address so a reload works. The link stops working once the consultation starts.
- **Reminders:** `runDueJobs()`, every 5 minutes by node-cron and on demand by `POST /internal/jobs/run` with `x-jobs-secret` (set `JOBS_SECRET`; point cron-job.org at it in production). The reminder carries no link, because changes are closed by then.
- **Firm side:** new permission `consultations.manage`. Staff, Admins and the booked lawyer may cancel any time before the start.
- **Accounts:** the optional account reuses the client invite. An existing email gets the same answer, so booking reveals nothing about who has an account.
- **Not yet:** hearings (M6) do not block booking times; consultations are not linked to client records (M4).

### M4 notes (slices 12 and part of 13, built)

- **Intake:** one per consultation or enquiry (asked again, the same one comes back). Staff, Admins and Lawyers see all intakes; a Lawyer may start one only from their own consultation.
- **States:** draft → checked → cleared or conflict → opened. Changing any client or opposing-party name or alias returns it to draft.
- **Who is searched:** client records, opposing parties in cases, and everyone in other intakes without a case. Accounts without a client record (booking accounts, hand-made invites) are not searched.
- **What a hit shows:** the other name, its side, case numbers and whom to ask; never facts or case titles. A hit is a warning when the two are on opposite sides.
- **Decision:** Lawyers only, on the check they were shown (`checkedAt`). They may change it until a case is opened.
- **Open case:** needs "No conflict", the client's email and at least one active Lawyer. The check runs again; a new warning sends the intake back for a decision. Client account, client record, case and intake change in one transaction; the invite is sent afterwards. An existing client account is reused only if the name is the same or very similar.
- **Case numbers** are the firm's own, `YYYY-0001`, in a `counters` collection. Court numbers can be recorded with M5.
- **Left for slice 13:** the case list, filters and access scoping.

## 3. Free-tier hosting

Free-tier limits change. Check each provider's current terms before deploying.

| Piece | Service | Notes |
| --- | --- | --- |
| Domain | Paid (the one cost) | `www.<domain>` for the client, `api.<domain>` for the API, `ai.<domain>` optional. |
| Client | Vercel Hobby | Free static hosting. |
| API | Render free web service | Sleeps after about 15 minutes idle, with a 30–60 s cold start. See "Scheduled jobs" below. |
| AI service | Render free (second service) | Can sleep; a cold start on the first chat message is acceptable for a good-to-have. Callable only by Express, with a service token. |
| Database | MongoDB Atlas M0 | 512 MB, a replica set (so transactions work), daily backups. Files go to object storage, never into MongoDB. |
| Email | Resend or Brevo free tier | Verify SPF and DKIM on the custom domain so mail isn't marked as spam. |
| File storage | R2 or B2 (see open decisions) | S3-compatible; the storage driver is set by an environment variable. |
| CI | GitHub Actions | Free minutes are enough for lint, unit and API tests. Playwright runs on pushes to `main` only. |
| Keep-alive and scheduled jobs | cron-job.org (free) | See below. |

### Scheduled jobs on a server that sleeps

- **Instant emails** (hearing changed, booking confirmed, task assigned) are sent from the request that caused them, through the outbox. The server is awake at that moment, so the "email within one minute" check holds.
- **Reminders** (24 hours before a booking, the day before a hearing) live in one idempotent `runDueJobs()` function. Two things call it:
  - node-cron, while the server is awake;
  - `POST /internal/jobs/run`, protected by a secret header, called by cron-job.org every 10–15 minutes. These calls also keep the API awake during the day.
- If Render's free hours run short with two services, let the AI service sleep and keep only the API pinged.

## 4. Build order (vertical slices)

Each slice covers model, API, UI and tests, and ends on a spec "Done when" check. Merge each slice before starting the next.

**Phase 0: Foundations**

- Scaffold, CI, `docker-compose.yml`, both `/health` endpoints (spec P0.2).
- CLAUDE.md, the project skills and the hooks (spec P0.3).

**A. Core (thin first versions of M1, M9 and M10, which every later slice needs)**

1. Login, logout, refresh and `/auth/me`, a seeded Admin, `requireAuth` and `requireRole`, and a placeholder landing page per role. Also a permission-matrix test that fails if any route is missing from the matrix and checks that a Client gets 403 on every staff route.
2. An `audit()` helper that writes to `auditLogs` (no viewer yet).
3. A first `notify()`: the email outbox, seeded templates, Mailpit, 3 retries.
4. Admin creates staff accounts; client invite and accept-invite; forgot and reset password; lock for 15 minutes after 5 failed logins. **M1 done.**

**B. Public site**

5. Design system and `/styleguide` (spec P2.1).
6. Practice areas and the lawyer directory and profiles (read-only from seed data), static pages, the disclaimer, SEO tags, `LegalService` JSON-LD.
7. Admin CRUD for practice areas, lawyer profiles and articles (draft and published).
8. Contact form, enquiries and the staff inbox. **M2 done** after the Lighthouse check.

**C. Booking**

9. Availability settings, slot generation and the slot picker (read-only).
10. Hold and confirm with the unique index (section 5), the 20-parallel test, the countdown and the "slot just taken" message.
11. Confirmation email with `.ics`, signed reschedule and cancel links, the 24-hour reminder, and optional client-account creation. **M3 done.**

**D. Intake and cases**

12. Intake from a consultation or enquiry, the conflict check (Roman and Urdu names), and the Lawyer's decision gate.
13. Open case in one transaction (client, case, intake update, invite). Case list with filters. Access scoping: Staff and Admin see all cases, Lawyers see assigned cases only.
14. Timeline and internal notes, plus a test that no `/portal` response contains notes.
15. Documents: upload, storage driver, versions, visibility, signed download, audit entries. **M4 and M5 done.**

**E. Hearings**

16. Hearing CRUD, reschedule with history, an immediate client email, a timeline event.
17. Calendar views and the day-before reminders. **M6 done.**

**F. Client portal**

18. My cases, the next-hearing card, shared documents and consultation history. A Client with no cases sees consultation history only.
19. The document checklist on both staff and client sides, with emails.
20. Messages with attachments. **M7 done.**

**G. Finish the must-haves**

21. Tasks, "My tasks" and the "due this week" view. **M8 done.**
22. Notification bell, template editor and delivery log. **M9 done.**
23. Admin users and settings, the audit-log viewer, deactivation. **M10 done.**
24. A dashboard per role. **M11 done.**
25. Quality gate: the 5 Playwright journeys, the security review, Lighthouse (spec phase 8).

**Good-to-haves (in this order)**

26. G2 chatbot: FAQ answers first, then the slot tools, then "Ask a person".
27. G3 drafting: the AI writes a draft, it is edited in Tiptap, a Lawyer approves it, and it is downloaded as .docx. The mismatch check on client uploads comes last and is optional.
28. G1 payments, for the consultation fee only, with the "demo payment" switch.
29. G6 billing (time entries, invoices, PDF), then invoice payment through G1. G1's invoice payment depends on G6's invoices.
30. G5 Urdu UI and bilingual email templates.
31. G4 SMS and WhatsApp as new `notify()` channels.
32. G7 extras.

If time runs short, cut from the bottom: G7, G4, then the G6 reports. The must-haves plus G2 and G3 make a complete demo.

## 5. Design notes for the hard parts

### Booking without double-booking or overlaps

- Each consultation stores `units`: the 30-minute blocks it covers (one block for a 30-minute slot, two for a 60-minute slot).
- A **unique compound multikey index on `{lawyerId, units}`**, partial on status `held` or `confirmed`, means no two active bookings can share any 30-minute block. This also covers a lawyer changing slot length from 30 to 60 minutes.
- Placing a hold:
  1. Mark this lawyer's expired holds on those blocks as `expired`.
  2. Insert the new hold.
  3. A duplicate-key error becomes "slot just taken".

  This doesn't rely on MongoDB's TTL cleanup, which runs only about once a minute.
- A partial TTL index removes `expired` holds after a day. Confirmed bookings are never touched.

### Conflict check with Roman and Urdu names

Built in `server/src/modules/intakes/matching/`; the word lists are in `words.ts`.

- **Roman script:** lower-case; remove dots, marks and extra spaces; leave out titles (Mr, Dr, Ch., Syed and the like) and company endings; split off what follows s/o, d/o, w/o, bin or bint as the parent's name; one spelling for common variants (Muhammad, Mohammad, Mohd, M.); join Abdul compounds.
- **Urdu script:** Unicode NFKC; remove vowel marks and the stretching line; map Arabic letter forms to Urdu forms (ي→ی, ك→ک, ه→ہ); the same titles and relation words in Urdu.
- **Matching:** word by word, in any order: equal, a typing slip (edit distance counting swapped letters), the same consonant skeleton, or an initial. "Muhammad" in only one name is overlooked. Each hit lists its reasons.
- **Across scripts:** consonant skeletons are compared, and parties may have `aliases`. Such hits are never more than "possible".
- **No database name keys:** every client, case party and intake party is compared in memory, so a changed rule needs no migration and no filter can hide a candidate. Revisit if parties reach tens of thousands.
- The check finds candidates; a Lawyer decides.

### Collections the spec doesn't list

| Collection or field | Why |
| --- | --- |
| `settings` | Firm details, office hours, the deposit setting, the demo-payment switch. |
| `authSessions` | Refresh tokens, stored hashed, grouped into one family per login for rotation and reuse detection. |
| `authTokens` | One-time invite and password-reset links, stored hashed with expiry. |
| `notifications.subject`, `.text` | The outbox stores each rendered email, so a retry sends exactly what was first queued. |
| `caseNotes` | Internal notes in their own collection, so no `/portal` query can return them by accident. |
| `documents.groupId` | Links the versions of one document. |
| `faqs` (G2), `drafts` (G3) | The chatbot FAQ list, and AI drafts with status `draft`, `needs_review` or `approved`. |

Internal endpoints for the AI service, besides those in the spec: `/internal/bookings/confirm`, `/internal/faqs`, `/internal/chat-sessions`, `/internal/enquiries`, `/internal/cases/:id/draft-context`.

The spec's privacy rule "clients can download their data" has no module yet. It goes in slice 18 (portal).

## 6. Risks

| Risk | Mitigation |
| --- | --- |
| A client sees another client's data, or a lawyer sees a case they aren't assigned to | Central policy layer, client-safe serializers, a permission-matrix test generated from the route table, and the security review in slice 25. |
| Double bookings | The units index and the 20-parallel test (section 5). |
| Free API sleeps, so reminders don't run and the first request is slow | The external cron trigger plus keep-alive pings (section 3). Ping more often on demo day. |
| Conflict check misses a match, especially across Roman and Urdu scripts | Normalisation, aliases and the transliteration key; the Lawyer's decision stays mandatory. |
| Spec gaps | The collections in section 5. |
| SEO on a client-rendered site | Lighthouse is fine with client-side meta tags. Social previews and non-Google crawlers need prerendering, which is optional later. |
| Emails land in spam | A verified custom domain with SPF and DKIM through Resend or Brevo. |
| AI gives legal advice or invents slots | A legal-advice check (English, Urdu and Roman Urdu) that returns a fixed reply, slots taken only from API results, tests with a fake LLM, and rate limits at Express. |
| Scope for one developer (25 slices before the first good-to-have) | Strict slice order and the cut list in section 4. |
