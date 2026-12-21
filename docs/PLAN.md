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
| File storage | **Backblaze B2** in production (10 GB free, no card), through its S3-compatible API. Development and tests keep files on the local disk. |
| G3 drafts | Edited in the app in a rich-text editor, then downloaded as **.docx**. |
| LLM provider | **Google Gemini** through the `google-genai` SDK, chosen by `LLM_PROVIDER` and `LLM_MODEL` (no model name is built in). Until a key is set, a scripted **fake provider** runs the chat for tests and demos at no cost. Drafting sends case facts to a real provider only when `LLM_ALLOW_CASE_DATA=true`, because a free tier may let the provider use prompts. |
| Cookies | The custom domain puts both apps on one site: `www.<domain>` for the client and `api.<domain>` for the API. Cookies are `httpOnly; Secure; SameSite=Lax`. |

### Still open

Nothing at present.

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
├─ docker-compose.yml      MongoDB (atlas-local image, a replica set) + Mailpit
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
| FullCalendar 7 (`@fullcalendar/react` with its daygrid and timegrid, MIT) + `temporal-polyfill` | Day, week and month hearing views without building a calendar. Loaded only on the calendar page. |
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
| `google-genai` behind a small `LLMProvider` interface | `LLM_PROVIDER` (`fake` or `gemini`) and `LLM_MODEL` choose it. The service runs its own tool loop (the SDK's automatic function calling is off) to cap rounds, validate arguments and log calls. |
| httpx2 | Calls Express `/internal/*` endpoints with the service token. The service never connects to MongoDB. (Pydantic's successor to httpx, which Starlette's test client now requires.) |
| jinja2 | Fills the fixed parts of drafting templates. The LLM writes only the free-text sections. |
| pytest + pytest-asyncio | The fake provider stands in for the LLM, and `httpx2.MockTransport` for Express. |
| uv, ruff, pyright | Fast installs, linting and type checks. |

The AI service returns draft content as structured sections. Express stores it as a Tiptap document and produces the .docx file, because .docx export isn't an AI task.

### Scaffolding notes (Phase 0)

- **TypeScript stays on 6.0.** typescript-eslint does not support 7 yet.
- **`shared/` compiles to `dist/`.** Root scripts and `npm run dev` build it; run `npm run build:shared` after editing it if you run one workspace's scripts on their own.
- **API port:** `API_PORT` locally. Hosts set `PORT`, used when `API_PORT` is unset.
- **Libraries join when first used.** Not installed yet: `.docx`, Tiptap. three.js (MIT, client only) joined on 2026-12-06 for the home page's story; it is loaded by dynamic import, never in the first bundle.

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

- **Look (replaced 2026-12-04, see "Brand v1.0" below):** first built as Indus indigo on marble white with a stamp-paper band under the header.
- **Type (replaced 2026-12-04):** first Atkinson Hyperlegible Next, with Gulzar for Urdu. The server still uses Gulzar for Urdu in PDF invoices.
- **Contrast:** `client/src/styles/__tests__/contrast.test.ts` checks every token pairing in both themes against WCAG 2.2 AA and fails the build otherwise. It caught shadcn's inactive tab text, now fixed.
- **Right to left:** Radix components need `Direction.Provider` (added in `Providers.tsx`, following `<html dir>`); without it radios and menus misplace their parts in Urdu.
- **/styleguide:** development builds only (or `VITE_SHOW_STYLEGUIDE=true`), so its sample text is English, outside i18next.
- **Components added:** textarea, select, checkbox, radio-group, calendar, tabs, sheet, dropdown-menu, skeleton, empty, sonner (without next-themes). Generated files changed for the design system are marked `CaseBridge:`.

### Brand v1.0 redesign (2026-12-04)

The client follows the CaseBridge Brand Guidelines v1.0 (a PDF the owner supplied; not in the repository). Rules are in the `casebridge-ui` skill and its `tokens.md`.

- **Palette:** first the guide's "The Guardian" (dark grey, white, soft gold, monochrome status); then court green and brass (2026-12-05, morning); now navy `#14284B`, gold `#8C6A2F` (lines and the gold buttons, with `--metal-foreground` for their text; `#D2AE68` as the dark theme's primary) and cream `#F6F2EA`, chosen by the owner from a reference design. Status tokens are coloured. Signal Rust stays for hearing changes and deadlines (`#D0663A` on dark, a step lighter than the guide's `#C05A2E`, which reads 4.3:1 as text).
- **Type:** Fraunces (headings) and Inter (interface), with Noto Naskh Arabic (Urdu body) and Noto Nastaliq Urdu (Urdu display). Atkinson and Gulzar left the client. The Inter and Fraunces latin files are preloaded by a Vite plugin that fails the build if they are renamed.
- **Layout:** sticky dark header; the home page is full-bleed, alternating light and dark sections (hero with seal, practice-area marquee, practice areas, the six-step journey, lawyers, updates, office band); every inner public page opens with a dark `PublicHeader`; a full dark footer with the bilingual disclaimer.
- **Motion:** CSS only, no animation library. An intro screen in `index.html` (once a visit, skipped with reduced motion), a route progress bar, page fades, scroll reveals through `useReveal`, drawn bridge lines. Every animation has a reduced-motion override. Playwright runs with `reducedMotion: 'reduce'`.
- **Dark mode (2026-12-05):** a sun and moon button in the header (in the menu panel on phones) switches the whole app; the new theme spreads from the button through a view transition. The choice is kept in localStorage, and the device's setting applies until someone chooses. The header now follows the theme; the footer stays Ink Black.
- **Hero (2026-12-06, fourth version):** after the owner's reference mock-up, using its own photograph: Islamabad at dawn (Faisal Mosque, the towers, the Supreme Court of Pakistan with the flag), cut from the desktop screen of that mock-up with the mock-up's button painted out of the sky (`client/public/images/hero-islamabad.webp`, 981 × 290, 77 KB). The page's sky above it is a gradient sampled from the photograph, the photograph fades into it, and the firm's name, tagline and a gold "Explore our practice areas" button sit in that sky. A navy band of practice areas with icons sits beneath. Dark theme: the same photograph dimmed to dusk under a night sky. On phones it is pinned to the Supreme Court. The reference's wording ("Pakistan's premier law firm", "expert", "results") was not used: Rule 135.
- **Hero photograph, to do:** the crop is small, so it is soft on wide screens. A full-size original of the same photograph (2400 px wide or more) would make it sharp: replace the file and keep the name.
- **The story of a matter (2026-12-06):** "How a matter moves" is a scroll-driven 3D story after the owner's reference (animatedwebs.com, Tarrow & Quist). The section is 800vh tall with a pinned stage. A navy case file with the gold emblem, drawn in three.js (`home/story/stage.ts`, everything made in code, no models or images), turns to the reader, opens and lifts a calendar sheet, sends its pages up in a spiral, stands them in a timeline wall on a gold thread, lifts the moved hearing's sheet with a rust tag, and is sealed in gold wax. Each chapter's words rise in beside it; a rail along the foot shows the six chapters and jumps to them. three.js (MIT) loads only when the section is near and pauses when it is off screen. Reduced motion, or no WebGL (and the tests), get the same chapters as a plain list.
- **Footer (2026-12-05, final):** no columns. Centred notices (copyright, the bilingual disclaimer, legal links, the platform line), the two halves of the bridge reaching for each other, and "CaseBridge" in gold across the full width, cut off by the foot of the page. Nothing follows the pointer.
- **Not yet checked:** Lighthouse scores, and the Urdu taglines and section words, which need review by someone who reads Urdu.

### G5 notes (Urdu and English, built 2026-12-06)

- **Translation:** `client/src/i18n/locales/ur.json` mirrors every key of `en.json` (a test checks keys and placeholders). It is a separate chunk, loaded only for Urdu readers. Lines that show Urdu beside English are empty in it and hidden on Urdu pages (`.ur-echo`).
- **Switch:** a separate "اردو" / "English" button in the header of every page. The choice is stored as `cb-lang`, applied before first paint, and saved to a signed-in account through `PATCH /api/v1/auth/me/language` (audited). Someone who has not chosen sees their account's language.
- **Right to left:** `<html dir>` follows the language; Urdu CSS removes letter spacing, capitals and italics and opens up line heights; the home story mirrors its sides.
- **Emails:** every default template has Urdu (`templates.ur.ts`), with a right-to-left mark on each line. The words slotted into them, dates and calendar entries follow the recipient (`notify/words.ts`, `lib/time.ts`). Stored templates with no Urdu and unchanged English get the app's Urdu; an Admin who emptied the Urdu keeps English. Visitors' booking emails use the language they booked in (`consultations.language`), and an account made from a booking starts in it.
- **Not translated:** PDF invoice labels, bookings made through the chat assistant (they default to English), the developer-only `/styleguide`, and content the firm writes (articles, descriptions) beyond the Urdu name fields.
- **Needs review:** all Urdu text, interface and email, by someone who reads Urdu legal language, before real use.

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

### M5 notes (slices 13–15, built)

- **Access:** every case record (timeline, notes, documents) is reached through `modules/cases/access.ts`. An unassigned Lawyer or another Client gets 403. A deactivated case is 404 to everyone but Admins, and read-only for them.
- **No `POST /cases`:** a case is opened only from a cleared intake. `cases.assign` (Staff, Admin) changes its lawyers; Admins deactivate and reactivate.
- **Timeline:** the system writes "case opened", status changes and shared documents; the firm adds filed, order passed, document received and other entries, internal unless ticked. Only the manual ones can be hidden.
- **Notes** are in their own collection. A test plants a marker in a note, an internal entry and an internal file, then calls every `/portal` route in the route table.
- **Documents:** PDF, JPG, PNG and DOCX up to 10 MB, checked by their bytes. Visibility covers every version. Withdrawing or removing a document also takes its sharing entry off the client's timeline.
- **Downloads:** `POST /documents/:id/download-link` checks access, writes the audit entry and returns a link that works for 60 seconds. A Client gets one only for the current version of a shared document. Local links are `/files?token=…`, signed with a key derived from `JWT_ACCESS_SECRET`; the token is in the query string, which the request log leaves out.
- **Not tested:** the S3 driver against a real B2 bucket. Upload and download one file at deployment.
- **Tasks tab:** a placeholder until M8.

### M6 notes (slices 16–17, built)

- **One transaction** holds each change to a hearing, its timeline entry and the client's queued email (`notifier.queue`); `notifier.flush` sends it after the commit. If the process dies in between, the email worker sends it within a minute. A change that rolls back sends nothing.
- **Emails:** a new date, a moved date or time, and a cancellation go to each active client of the case, with a calendar file. Reasons stay with the firm. A change of court or purpose sends none, but shows on the timeline.
- **Moving** needs a reason and the hearing's `sequence`, so an out-of-date screen or a second simultaneous move gets 409 `HEARING_CHANGED`. Old dates are kept in `history`.
- **Dates:** new ones cannot be before today in Pakistan. An outcome can be recorded from the day of the hearing. A closed case takes no new hearing.
- **Reminder:** due 09:00 the day before, for clients and assigned lawyers. Each hearing is claimed and its emails queued in one transaction, so it goes once. None for a hearing added on its own day, with under 2 hours left (for one without a time, counted to the start of the day), or on a deactivated case.
- **Calendar:** cancelled hearings and deactivated cases are left out. Dates are handed to FullCalendar as plain Pakistan clock readings with `timeZone="UTC"`. A phone starts on the day view.
- **On a sleeping host** reminders depend on the outside scheduler calling `/internal/jobs/run`.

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
| File storage | Backblaze B2 | S3-compatible; `STORAGE_DRIVER=s3` and the `S3_*` settings. Keep the bucket private. The host's disk is erased on restarts, so never `local` there. |
| CI | GitHub Actions | Free minutes are enough for lint, unit and API tests, and the Playwright journeys on every push and pull request. |
| Keep-alive and scheduled jobs | cron-job.org (free) | See below. |

### M7 notes (slices 18–20, built)

- **Screens:** `/portal` lists a client's cases (open ones first), then consultation history, newest first. A client with no cases sees only the history. A case page leads with the next-hearing card; documents and messages are pages of their own, which the emails link to.
- **Checklist:** a request is made to one of the case's clients, and only that client sees it. Items go requested → submitted → accepted or rejected (with a reason the client sees and is emailed). Withdrawn items are hidden, not deleted. A review names the file it judged, so a newer upload gives 409 `CHECKLIST_CHANGED`.
- **Client uploads** join the case's documents in "Client documents", visible to the firm only: another client on the case must not see a CNIC. Sending again makes a new version, which keeps whatever visibility the firm has set.
- **Routes:** the client's side is under `/portal` (`GET /portal/cases/:id/checklist`, `POST /portal/document-requests/:id/items/:itemId/file`); the firm's `PATCH /document-requests/:id/items/:itemId` takes `accept`, `reject` or `withdraw`.
- **Messages:** one thread per case at `/cases/:id/messages` for both sides, as the spec has it; it holds nothing internal. Attachments (3 at most) live with the message, not among the case's documents. Emails say a message is waiting, never what it says: a client's goes to the assigned lawyers, the firm's to the case's clients. 60 messages per address in 15 minutes.
- **No live updates:** the thread and checklist refresh on opening and on returning to the window. Polling would fill the audit log, since every view is recorded.
- **Uploads** use `XMLHttpRequest` for progress (`apiUpload`), can be cancelled, and give up after 60 seconds without movement.
- **Not built:** the privacy rule "clients can download their data" (planned for slice 18). It is still open; decide before the slice 25 quality gate.

### M8–M11 notes (slices 21–24, built)

- **Tasks:** a Lawyer can be given tasks only on cases they are on. The assignee is emailed when a task is given or moved to someone else, including to themselves. "This week and overdue" runs to Sunday and keeps older open tasks, so nothing urgent drops out. It opens on a Lawyer's own tasks and on everyone's for Staff and Admins. No TanStack Table: the lists are simple enough without it.
- **Retries:** one send and three retries, after 1, 5 and 30 minutes (earlier slices had only two). A failed email can be queued again from the delivery log.
- **Bell:** the same records as the email outbox. It shows the subject and a link, never the text; invitations and password resets are left out. The count is checked every minute.
- **Templates:** an edit may hold only text and the words its original uses, with some required (such as the sign-in link). A stored template that still fails to render falls back to the original.
- **Firm details** (name, city, email, phone, address, office hours) are in `settings`, public at `GET /public/settings`, and replace `config/firm.ts`. Once saved, the firm name signs the emails.
- **Activity log:** Admin only and read only, filtered by person, record type, action, days and case number. Names shown are the records' current ones.
- **Dashboards:** Staff see every case, a Lawyer their own cases and consultations. Overdue tasks are those of the visible cases, whoever holds them. The Admin sees three counts; the client's summary tops the portal home.

### End-to-end tests (spec P8.1, built)

- **Five journeys** in `e2e/journeys`: booking; intake to an open case; a moved hearing and its email; a document checklist from a 390px screen; publishing an article.
- **Run:** `npm run test:e2e`, against the built API and web app on ports 4100 and 5174, with its own database (`casebridge_playwright_e2e`, emptied each run) and the Mailpit of `docker compose`. Secrets and the account password are made afresh each run.
- **Set-up** goes through the API; each journey uses the browser for what it is about. One worker, since they share a database and inbox. CI retries a failure once and keeps the trace.
- **Browser:** Chromium in CI; locally the installed Google Chrome, to save a download.

### Lighthouse (spec P8.3)

- **Font:** the build adds a preload for the Latin body font, and stops if it cannot find the file. Without it the late font moved the whole page (layout shift 0.98 on the client case page).
- **Loading:** signed-in pages are at least a screen high, and the home page's first list holds a screen while loading (`QueryState fillScreen`), so nothing on screen jumps when content arrives.
- **Still open:** signed-in pages draw their main content after about 3.5 s on Lighthouse's simulated slow 4G, because the sign-in check, the page's code and its data load one after another.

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

26. G2 chatbot: FAQ answers first, then the slot tools, then "Ask a person". **G2 done** with the fake provider (see the G2 and G3 notes).
27. G3 drafting: the AI writes a draft, it is edited in Tiptap, a Lawyer approves it, and it is downloaded as .docx. The mismatch check on client uploads comes last and is optional. **G3 done** without the mismatch check.
28. G6 billing (time entries, fee agreements, PDF invoices, reports). **G6 done.** It was moved ahead of G1 (decided 2026-12-03), because invoice checkout needs invoices.
29. G1 payments: the consultation fee at booking and online payment of invoices, with the "demo payment" switch. **G1 done** with the demo switch and a stand-in for Safepay (see the G6 and G1 notes).
30. G5 Urdu UI and bilingual email templates. (Built; see the G5 notes.)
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
| `settings` | Firm details and office hours. |
| `paymentSettings` | The booking charge (none, full fee or deposit) and the demo-payment switch, kept in the payments module. |
| `timeEntries`, `feeAgreements`, `invoices` (G6) | Billing. Money is whole paisa. Invoices are numbered when issued and never deleted. |
| `payments` (G1) | Every attempt to take money and every refund. |
| `authSessions` | Refresh tokens, stored hashed, grouped into one family per login for rotation and reuse detection. |
| `authTokens` | One-time invite and password-reset links, stored hashed with expiry. |
| `notifications.subject`, `.text` | The outbox stores each rendered email, so a retry sends exactly what was first queued. |
| `caseNotes` | Internal notes in their own collection, so no `/portal` query can return them by accident. |
| `documents.groupId` | Links the versions of one document. |
| `faqs` (G2), `drafts` (G3) | The chatbot FAQ list, and AI drafts with status `needs_review` or `approved`. |
| `chatSessions` | One conversation each, for staff review: messages, tool events, the times offered and the hold. Deleted 180 days after its last message. |

Internal endpoints for the AI service: `/internal/slots`, `/internal/bookings/hold` and `/internal/bookings/confirm`, nothing else. FAQs and the case facts for a draft travel in the request Express makes, so the AI service can read nothing it was not sent.

The spec's privacy rule "clients can download their data" has no module yet. It was planned for slice 18 and is not built (see the M7 notes).

### G2 and G3 notes (chatbot and drafting)

- **The AI service has no database.** Express keeps conversations, FAQs and drafts, and checks every answer against a schema before using it.
- **Two secrets:** `AI_SERVICE_TOKEN` (Express to the service) and `INTERNAL_API_TOKEN` (the service to `/internal/*`). They must differ. With `AI_SERVICE_URL` unset, the chat offers a booking and "Ask a person" only.
- **No invented times:** only a slot id Express issued in that conversation can be held; the widget's time buttons come from Express's own record; the service replaces any reply naming a time, date or weekday that no tool or FAQ gave it.
- **No legal advice:** a check in code runs before the model (English, Urdu, Roman Urdu) and another on its reply. **The Urdu and Roman Urdu fixed replies still need review by an Urdu reader.**
- **Limits:** 20 messages per address per 10 minutes, 40 per conversation, 300 a day for the firm, one live hold per conversation, 5 tool rounds per message.
- **Drafts are for Lawyers only** (create, read, edit, approve, share), on their own cases. Any edit removes the approval. Sharing makes a client-visible `.docx`; sharing again adds a version.
- **Case facts** reach a real provider only with `LLM_ALLOW_CASE_DATA=true`.
- **Not run:** a real Gemini model. Nothing here has been tested against Google's API.
- **Retention:** chat transcripts hold what visitors typed, including booking details. 180 days is `CHAT_RETENTION_DAYS` in `shared/src/chat.ts`.

### G6 and G1 notes (billing and payments)

- **Money is whole paisa.** Hourly time is priced to the nearest paisa. PDF invoices use pdfkit; Urdu text is set in Gulzar.
- **All payment code is in `server/src/modules/payments/`.** Bookings only offer to reserve a held time and confirm it later (`bookings/reservation.ts`), and ask a hook whether a free confirmation is allowed.
- **Two checkout routes** instead of the spec's one `POST /payments/checkout`: `POST /public/payments/booking` for visitors and `POST /portal/invoices/:id/checkout` for clients, because each has its own access rule.
- **With a fee set, a booking is confirmed by payment.** The hold lasts 10 minutes from the first checkout; trying again does not extend it. Money that arrives later books the time if it is still free, and is refunded if not.
- **Refunds:** automatic when a visitor cancels (only possible more than 24 hours ahead) or the firm cancels. Admins refund anything else. A refund Safepay refuses is marked for the office to do by hand.
- **The payer's return from Safepay is never proof:** the server asks Safepay, or waits for the signed notice.
- **Demo payments** let anyone mark a payment paid without paying. The switch is for demonstrations only.
- **The chatbot cannot take a fee:** with one set, it sends the visitor to the booking page.
- **Not verified against Safepay.** No sandbox account has been used. Check on the first sandbox run: the create-tracker and passport responses, the refund body, which bytes the webhook signature covers, and that `amount` is in paisa.
- **Not built:** invoices partly paid, tax lines, and editing a draft invoice (void it and make another).

### n8n automations (optional)

- **Decision:** the API tells n8n about events and n8n sends the emails and WhatsApp. Off unless `N8N_WEBHOOK_BASE_URL` is set. Setup and testing are in `N8N_SETUP.md`; workflows in `n8n/workflows/`; code in `server/src/modules/automation/`.
- **Webhook carries an id only.** n8n fetches details from `/internal/automation/*` with its own token (`N8N_API_TOKEN`), so no personal data is pushed. One event per record and kind (unique index); the claim step gives exactly one execution the work; events are kept 30 days.
- **At least once.** An unfinished claim is sent again after 10 minutes, up to 6 attempts.
- **Reminders** come from n8n (24 h and 2 h, claimed atomically). The built-in 24-hour email is skipped while `N8N_REMINDERS=true`. The booking emails with the private manage link and calendar file stay in the API, so workflow 2 notifies the firm only.
- **Not tested:** WhatsApp against Meta (the request was checked against a local stand-in), and n8n versions other than 3.6.8.

### Chatwoot live chat (optional)

- **Decision:** the official website widget, loaded once from `RootLayout` on the website and portal pages (not /book, /pay, /app). Setup in `CHATWOOT_SETUP.md`; code in `client/src/features/support/` and `server/src/modules/support/`.
- **Identity comes from the API.** `GET /support/chat-identity` returns the session user's id, name and email with an HMAC of the id (`CHATWOOT_IDENTITY_KEY`). No key, no identification: the person stays anonymous.
- **Open:** needs a Chatwoot server (self-hosted, not free-tier friendly, or paid Cloud). Not run against a real Chatwoot, only a stand-in that mimics its widget API. The Privacy page does not mention it yet.

### WhatsApp through WAHA (optional)

- **Decision:** WAHA (WhatsApp HTTP API) holds the WhatsApp connection; the API talks to it with `X-Api-Key` and receives HMAC-signed webhooks. Staff and Admins use `/app/whatsapp`; only Admins link or unlink the number. Setup in `WAHA_SETUP.md`; code in `server/src/modules/whatsapp/` and `client/src/features/whatsapp/`.
- **Data:** `whatsappSessions`, `whatsappConversations`, `whatsappMessages` (unique WAHA id), `whatsappEvents` (unique event id, 14 days). Sends are saved first, then sent, so a refusal stays in the history as "Not sent".
- **Open:** unofficial API (account block risk); needs its own server; no retention policy or data export for WhatsApp messages; sending and receiving were not tried with a real linked phone, only with WAHA's real session API and signed test webhooks.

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
