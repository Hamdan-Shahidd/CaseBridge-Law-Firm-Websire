# CaseBridge: Functional Spec & Claude Code Build Guide

Nov 25, 2026 · @Salman

## 1. Overview

CaseBridge is a law firm website and client portal for small and mid-size Pakistani law firms (2–20 lawyers). It is built on the MERN stack (MongoDB, Express, React, Node.js). Python is used only for a separate AI service that runs the chatbot and drafting features.

The must-have features make a complete, demo-ready system. The good-to-have features are added only after the must-haves work end to end.

### Users and roles

| Role | Who | What they do |
| --- | --- | --- |
| Visitor | Anyone on the public website | Reads practice areas and lawyer profiles, sends an enquiry, books a consultation |
| Client | A person or business with an open case | Uses the portal: case timeline, next hearing, document uploads, messages, invoices |
| Lawyer | Partner or associate | Manages own cases, hearings, consultations, tasks and notes |
| Staff | Clerk or receptionist | Handles intake and conflict checks, the hearing calendar and document requests |
| Admin | Firm owner or office manager | Manages users, roles, site content, settings and the activity log |

### Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| Frontend | React + Vite + TypeScript, Tailwind CSS, shadcn/ui components, React Router, TanStack Query, React Hook Form + Zod | Fast builds, typed code, accessible ready-made components, clean data fetching and form validation |
| Backend | Node.js (LTS) + Express + TypeScript, Mongoose, Zod validation | Standard MERN backend with typed, validated requests |
| Database | MongoDB Atlas (free tier for development) | Hosted MongoDB with no server to manage |
| Auth | JWT access token + refresh token in httpOnly cookies, bcrypt password hashing, role-based middleware | Secure sessions without storing tokens in the browser's JavaScript |
| Files | Multer + S3-compatible storage (Cloudinary or local disk in development) | Private document uploads checked against case access |
| Jobs | node-cron (or BullMQ + Redis later) | Sends reminders and hearing alerts on a schedule |
| AI service | Python + FastAPI, an LLM API with tool calling | Chatbot and drafting only; talks to the Express API, never to MongoDB directly |
| Payments | Safepay sandbox (good to have) | Cards, JazzCash and Easypaisa in rupees |
| Email | Nodemailer with an SMTP provider (Resend, Brevo or Gmail SMTP for testing) | Confirmations, reminders and alerts |
| Testing | Vitest + React Testing Library, Supertest, Playwright, pytest | Unit, API, end-to-end and AI-service tests |
| DevOps | Git + GitHub, GitHub Actions, Docker Compose; deploy the frontend to Vercel and the API and AI service to Render or Railway | Free or low-cost hosting that suits a student project |

## 2. Architecture

&#91;embedded content: CaseBridge architecture · 3 services, 5 outside systems\]

The browser only ever calls the Express API. Express owns every business rule and the database; the Python service handles AI and reaches data only through Express's internal endpoints.

### Folder structure

```text
casebridge/
├─ client/              React + Vite app: pages/, components/, hooks/, api/
├─ server/              Express API: routes/, controllers/, services/, models/, middleware/, jobs/, tests/
├─ ai-service/          FastAPI app: app/main.py, tools/, prompts/, tests/
├─ docs/                SPEC.md (this document), DEPLOY.md, DEMO.md
├─ .claude/             skills/, agents/, settings.json (hooks)
├─ docker-compose.yml   MongoDB + Mailpit for development
└─ CLAUDE.md            Project memory for Claude Code
```

## 3. Must-have functionality

These eleven modules make a complete system you can demo. Each ends with the checks that prove it is done.

### M1. Accounts, login and roles

- Staff accounts are created by an Admin (no public sign-up for staff).
- Clients get an invite email with a one-time link to set a password; visitors who book a consultation can create a client account.
- Login with email and password; "forgot password" sends a reset link that expires in 30 minutes.
- Five roles: Visitor (not logged in), Client, Lawyer, Staff, Admin. Every API route checks the role.
- Account lock for 15 minutes after 5 failed logins.

Done when: a Client cannot open any staff page or another client's case, even by typing the URL or calling the API directly.

### M2. Public website

- Pages: Home, About, Practice areas (one page each), Lawyers, Legal updates, Contact, Disclaimer, Privacy.
- Lawyer directory with search by practice area and city; each profile shows courts, education, languages and a "Book a consultation" button.
- Legal updates (articles) written by staff in the admin panel, with draft and published states.
- Contact form with enquiry type (family, property, corporate, criminal, other); the enquiry lands in the staff inbox.
- Every page is factual: no "best lawyer" wording, rankings or win-rate claims (see section 6).
- Mobile-first, fast, with SEO tags and schema.org `LegalService` structured data.

Done when: an Admin can add a practice area or article without touching code, and the site scores 90+ for accessibility in Lighthouse.

### M3. Consultation booking

- Lawyers set weekly working hours, slot length (30 or 60 minutes), breaks and days off.
- Visitors pick a practice area or lawyer, then a date and an open slot, in-person or online.
- The chosen slot is held for 10 minutes while the visitor fills in a short form (name, phone, email, issue summary).
- Double-booking is impossible: the database enforces one booking per lawyer per slot.
- Confirmation email with an add-to-calendar (.ics) file, then a reminder 24 hours before.
- Visitors can reschedule or cancel from a link in the email, up to 24 hours before.

Done when: two people booking the same slot at the same moment results in one booking and one "slot just taken" message.

### M4. New-client intake and conflict check

- Staff turn a consultation or enquiry into an intake record: client details, opposing party names, case type, short facts.
- Conflict check: the app searches all existing clients and opposing parties for similar names (fuzzy match) and lists any hits.
- A Lawyer must mark the check "No conflict" or "Conflict found" before a case can be opened.
- Opening a case sends the client a portal invite.

Done when: entering an opposing party who is already a client shows a warning, and the case cannot be opened until a Lawyer clears it.

### M5. Case management

- Case record: case number, title, court, judge, case type, status (Open, On hold, Closed), assigned lawyers, parties, notes.
- Case timeline of events: filed, hearing held, order passed, document received, and so on.
- Case documents with folders and version history; each file is marked "shared with client" or "internal".
- Internal notes visible only to staff.
- Search and filters by status, court, lawyer and client.

Done when: a Lawyer sees only the cases assigned to them (Admins see all), and internal notes never appear in the client portal.

### M6. Hearing calendar and automatic alerts

- A hearing belongs to a case: date, time, court, purpose, outcome.
- Calendar views by day, week and month, filtered by lawyer or court.
- When a hearing is postponed, staff enter the new date and reason; the old date is kept in history.
- Every new or changed hearing date sends the client an email straight away.
- Reminders go to the lawyer and client the day before each hearing.

Done when: changing a hearing date in the calendar produces an email to the right client within one minute, and the change shows on the case timeline.

### M7. Client portal

- My cases list, then each case's timeline with the next hearing date shown first.
- Document checklist: staff request items (for example "CNIC copy", "Property papers"); the client uploads each one; staff accept it or reject it with a reason.
- Secure messages with the case team, with file attachments.
- Shared documents to download.
- Consultation history.

Done when: a client can finish a 3-item checklist from a phone, and staff see the status change on their side.

### M8. Tasks

- Tasks linked to a case: title, assignee, due date, priority, status.
- "My tasks" list and overdue highlighting.
- Email to the assignee when a task is assigned.

Done when: a clerk can see every task due this week across all their cases on one screen.

### M9. Notifications

- Email for: booking confirmation and reminder, portal invite, hearing date set or changed, hearing reminder, document requested, document rejected, new message, task assigned.
- In-app notification bell for logged-in users.
- All emails come from editable templates.

Done when: every event above sends exactly one email, and a failed send is retried and logged.

### M10. Admin panel and activity log

- Manage users and roles, practice areas, lawyer profiles, articles, office hours and firm details.
- Activity log: who viewed, created, changed or deleted any case, document or user, and when.
- Deactivate (never hard-delete) users and cases.

Done when: opening a client document creates a log entry with the user, time and file.

### M11. Dashboards

- Lawyer and staff home: today's hearings, upcoming consultations, overdue tasks, documents waiting for review, new enquiries.
- Admin home: counts of open cases, consultations this month and new enquiries.
- Client home: next hearing, outstanding documents, unread messages.

Done when: each role lands on its own dashboard after login.

## 4. Good-to-have functionality

Build these only after every must-have passes its checks. The AI features live in the Python service; everything else stays in Node.js.

### G1. Online payments (Safepay)

- Consultation fee at booking (full fee or a deposit, set by the Admin) and online payment of invoices.
- Flow: the Express API creates a Safepay checkout, the client pays by card, JazzCash or Easypaisa, and a signed webhook marks the payment as paid.
- The slot stays held only while payment is pending; unpaid holds expire after 10 minutes.
- Refunds for cancellations made more than 24 hours ahead.
- A "demo payment" switch in settings, so the demo works even without sandbox access.

### G2. AI chatbot (Python service)

- A chat widget on the public site that answers common questions (fees, office hours, which practice area handles what) from an FAQ list the Admin manages.
- Books consultations through tool calling: `get_open_slots`, `hold_slot`, `create_booking`. The bot only repeats slots the API returns; it never invents times.
- Hard rule: no legal advice. Questions such as "Will I win my case?" get a fixed reply that suggests booking a consultation.
- Every conversation is saved so staff can review it; an "Ask a person" button creates an enquiry.

### G3. AI document drafting (Python service)

- Templates for a legal notice, an affidavit, a wakalatnama and a fee agreement, filled with the case and client details.
- The AI writes a first draft; it is saved as "Draft, needs lawyer review" and can't be shared with a client until a Lawyer approves it.
- Optional: when a client uploads a file, the AI checks whether it looks like the requested document and flags a likely mismatch for staff.

### G4. SMS and WhatsApp alerts

- Hearing changes and reminders sent by SMS or WhatsApp as well as email, using the client's chosen channel.
- Built behind one `notify()` function so a new channel needs no changes elsewhere.

### G5. Urdu and English

- Language switch on every page using i18next, with right-to-left layout for Urdu.
- Email templates in both languages, sent in the client's chosen language.

### G6. Billing and reports

- Time entries per case, fee agreements, PDF invoices, payment status.
- Reports: open cases by status, hearings per week, lawyer workload, revenue by month, consultation-to-case conversion.

### G7. Extras

- Two-step login (authenticator app) for staff.
- Video consultation links created automatically for online bookings.
- Deadline alerts, for example the last day to file an appeal, entered by a lawyer and reminded in advance.
- "Find the right lawyer" questionnaire that sends visitors to a practice area.
- An agent-ready booking endpoint so outside AI assistants can request a consultation, which staff then confirm.

## 5. Data model and API

MongoDB holds 19 must-have collections; 4 more arrive with the good-to-haves. All collections get `createdAt` and `updatedAt`, and records are deactivated rather than deleted.

### MongoDB collections

| Collection | Key fields | Notes |
| --- | --- | --- |
| users | name, email, passwordHash, role, phone, language, isActive, failedLogins, lockUntil | Unique index on email |
| lawyerProfiles | userId, slug, bio, practiceAreaIds, city, courts, education, languages, photoUrl, isPublished | Public directory data |
| practiceAreas | name (en, ur), slug, description, order | Managed by Admin |
| articles | title, slug, body, authorId, status, publishedAt | Draft or published |
| availability | lawyerId, weeklyHours \[{day, start, end}\], slotMinutes, breaks, daysOff | One per lawyer |
| consultations | lawyerId, start, end, mode, status, holdExpiresAt, visitor {name, email, phone}, clientId, summary | Partial unique index on {lawyerId, start} while status is held or confirmed; TTL clean-up of expired holds |
| enquiries | type, name, email, phone, message, source, status | Source = form or chatbot |
| clients | userId, kind (person or business), name, aliases, phone, email | Names and aliases indexed for conflict search |
| intakes | clientId, opposingParties, caseType, facts, conflictHits, conflictDecision, decidedBy, decidedAt | Case can't open until decided |
| cases | caseNumber, title, court, judge, type, status, clientIds, lawyerIds, opposingParties, openedAt, closedAt | Lawyers see only their own |
| hearings | caseId, dateTime, court, purpose, outcome, status, history \[{oldDate, newDate, reason, changedBy}\] | A date change triggers alerts |
| caseEvents | caseId, type, title, date, visibleToClient | The case timeline |
| documents | caseId, folder, storageKey, fileName, mimeType, size, version, visibility, uploadedBy | visibility = client or internal |
| documentRequests | caseId, clientId, items \[{label, status, documentId, rejectReason}\], dueDate | The client checklist |
| messages | caseId, senderId, body, attachmentIds, readBy | Per-case thread |
| tasks | caseId, title, assigneeId, dueDate, priority, status |  |
| notifications | userId, type, data, channel, deliveryStatus, readAt | In-app bell and email log |
| auditLogs | userId, action, entity, entityId, ip, at | Append-only |
| emailTemplates | key, subject (en, ur), body (en, ur) | Editable by Admin |
| payments, invoices, timeEntries, chatSessions | (good to have) | Added with G1, G2 and G6 |

### REST API (prefix `/api/v1`)

| Area | Endpoints | Who |
| --- | --- | --- |
| Auth | `POST /auth/login`, `/auth/logout`, `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/accept-invite`; `GET /auth/me` | Everyone |
| Public site | `GET /public/practice-areas`, `/public/lawyers?area=&city=`, `/public/lawyers/:slug`, `/public/articles`; `POST /public/enquiries` | Visitors |
| Booking | `GET /public/lawyers/:id/slots?date=`; `POST /bookings/hold`; `POST /bookings/:id/confirm`; `PATCH /bookings/:id/reschedule`; `POST /bookings/:id/cancel` | Visitors (signed link for changes) |
| Intake | `POST /intakes`; `POST /intakes/:id/conflict-check`; `PATCH /intakes/:id/decision`; `POST /intakes/:id/open-case` | Staff, Lawyer |
| Cases | `GET /cases`, `POST /cases`, `GET /cases/:id`, `PATCH /cases/:id`, `GET /cases/:id/timeline` | Lawyer, Staff, Admin |
| Hearings | `GET /hearings?from=&to=&lawyer=`; `POST /cases/:id/hearings`; `PATCH /hearings/:id` | Lawyer, Staff |
| Documents | `POST /cases/:id/documents`; `GET /documents/:id/download`; `POST /cases/:id/document-requests`; `PATCH /document-requests/:id/items/:itemId` | Staff, Lawyer; Client for own uploads |
| Messages | `GET /cases/:id/messages`, `POST /cases/:id/messages` | Case team and the case's clients |
| Tasks | `GET /tasks?mine=true`; `POST /cases/:id/tasks`; `PATCH /tasks/:id` | Lawyer, Staff |
| Client portal | `GET /portal/cases`, `GET /portal/cases/:id` (client-safe view, no internal notes) | Client |
| Notifications | `GET /notifications`; `PATCH /notifications/:id/read` | Logged-in users |
| Admin | CRUD on `/admin/users`, `/admin/practice-areas`, `/admin/articles`, `/admin/settings`, `/admin/email-templates`; `GET /admin/audit-logs` | Admin |
| AI (proxy) | `POST /ai/chat`, `POST /ai/drafts` (Express forwards to the Python service) | Visitors (chat), Lawyer (drafts) |
| Payments | `POST /payments/checkout`; `POST /payments/webhook/safepay` | Visitor, Client; Safepay |

The Python service exposes only `POST /chat`, `POST /draft` and `GET /health`. When the chatbot needs data, it calls internal Express endpoints (`/internal/slots`, `/internal/bookings/hold`) with a service token, so all business rules stay in one place.

## 6. Non-functional requirements

Security and confidentiality come first, because a law firm's files are among the most sensitive data a small business holds.

| Area | Requirement |
| --- | --- |
| Security | Follow the OWASP Top 10: helmet headers, CORS allowlist, rate limiting on login and booking, Zod validation on every request, protection against NoSQL injection, httpOnly + SameSite cookies, secrets only in environment variables |
| Files | Allow only PDF, JPG, PNG and DOCX up to 10 MB; random storage names; downloads through short-lived signed links after an access check |
| Privacy | Store the minimum personal data; clients can download their data; internal notes never reach the portal; demo uses made-up data only |
| Audit | Every view or change of a case, document or user is written to `auditLogs` |
| Performance | Common API calls answer in under 500 ms at the 95th percentile on test data; lists are paginated; indexes on every filter field; Lighthouse mobile performance 80+ |
| Accessibility | WCAG 2.2 AA: keyboard navigation, visible focus, labels on every field, 4.5:1 text contrast, right-to-left layout for Urdu; Lighthouse accessibility 90+ |
| Reliability | Health-check endpoints for both services; email sends retried 3 times and logged; daily database backups (Atlas) |
| Browsers | Latest two versions of Chrome, Edge, Firefox and Safari, including Chrome on Android |
| Code quality | TypeScript strict mode, ESLint + Prettier, 70%+ test coverage on backend services, CI must pass before merge |

### Rules specific to a Pakistani law firm

- **No solicitation:** Rule 135 of the Pakistan Legal Practitioners and Bar Councils Rules, 1976 prohibits soliciting work through advertising. Public pages stay factual, with no "best lawyer" wording, rankings, testimonials used as advertising or win-rate claims.
- **No legal advice from AI:** the chatbot handles questions about the firm and bookings only, and every page shows a disclaimer that the site is not legal advice.
- **Confidentiality:** clients see only their own cases and shared files; staff access is logged.
- Open question: confirm the current status of Pakistan's personal data protection law before a real launch.

## 7. Claude Code setup across the SDLC

Install a small set of plugins per phase rather than everything at once: each one adds instructions Claude has to read. The official marketplace (`claude-plugins-official`) is registered automatically, so most installs are one command typed inside Claude Code.

### Plugins and skills by SDLC phase

| SDLC phase | Install (type inside Claude Code) | What it gives you |
| --- | --- | --- |
| Setup | `/init` (built in) | Creates `CLAUDE.md`, the project memory Claude reads every session |
| Setup | `/plugin install claude-code-setup@claude-plugins-official` | Scans the repo read-only and recommends hooks, skills, MCP servers and subagents |
| Requirements and design | `/plugin install feature-dev@claude-plugins-official` | `/feature-dev` command: explores the code, designs the architecture, then reviews, using specialist agents |
| UI design and frontend | `/plugin install frontend-design@claude-plugins-official` | Pushes Claude toward distinctive, production-grade UI instead of generic layouts |
| Frontend and backend | `/plugin install context7@claude-plugins-official` | Looks up current, version-specific docs for React, Express, Mongoose, Tailwind, FastAPI and so on, so Claude doesn't use outdated APIs |
| Frontend and backend | `/plugin install typescript-lsp@claude-plugins-official` | Type errors after every edit; first run `npm i -g typescript typescript-language-server` |
| Database | `/plugin install mongodb@claude-plugins-official` | Bundles the MongoDB MCP server so Claude can inspect your dev database; connect it to a local or dev database only |
| AI service (Python) | `/plugin install pyright-lsp@claude-plugins-official` | Python type checking; first run `npm i -g pyright` |
| Testing | `/plugin marketplace add anthropics/skills`, then `/plugin install example-skills@anthropic-agent-skills` | Includes the `webapp-testing` skill: Claude drives your running app with Playwright, takes screenshots and reads browser logs |
| Testing | `/plugin install playwright@claude-plugins-official` | Playwright browser automation for end-to-end tests |
| Review and security | `/plugin install code-review@claude-plugins-official` | Parallel review agents that catch bugs before you commit |
| Review and security | `/plugin install security-guidance@claude-plugins-official` | Checks Claude's changes for injection, XSS, SSRF, exposed secrets, IDOR and auth bypass; may already be on, so check with `/plugin` |
| Git and release | `/plugin install commit-commands@claude-plugins-official` | Clean commits, pushes and pull requests |
| Git and release | `/plugin install github@claude-plugins-official` | GitHub integration for issues and pull requests |
| Automation | `/plugin install hookify@claude-plugins-official` | Helps you write hooks, such as "run Prettier and ESLint after every edit" |

Run `/plugin` at any time to see what is installed and to switch plugins on or off.

### Project skills to write yourself

Put these in `.claude/skills/<name>/SKILL.md` so every session follows the same rules:

- **`verify`**: runs `npm run lint`, `npm test` in client and server, and `pytest` in the AI service. Claude Code runs a skill named `verify` right before each commit.
- **`casebridge-api`**: the API conventions: route layout, Zod validation, the `{ data, error }` response shape, the RBAC middleware, pagination, audit logging.
- **`casebridge-ui`**: the design system: colours, type scale, spacing, shadcn/ui components to use, form patterns, empty and error states, Urdu right-to-left rules.
- **`legal-content-rules`**: the Rule 135 wording rules and the chatbot's no-legal-advice policy, for any page or prompt text Claude writes.

Tip: ask Claude to write these for you with the `skill-creator` plugin (`/plugin install skill-creator@claude-plugins-official`), then edit them.

### Starter CLAUDE.md

```markdown
# CaseBridge
Law firm website + client portal for Pakistani firms. Spec: docs/SPEC.md (source of truth).

## Stack
- client/: React + Vite + TypeScript + Tailwind + shadcn/ui, TanStack Query, React Hook Form + Zod
- server/: Node.js + Express + TypeScript + Mongoose + Zod
- ai-service/: Python + FastAPI (AI features only; never touches MongoDB directly)

## Commands
- docker compose up -d        # MongoDB + Mailpit
- npm run dev                 # client + server
- npm test / npm run lint     # in client/ and server/
- uvicorn app.main:app --reload; pytest   # in ai-service/

## Rules
- Every route: Zod validation, auth + role check, audit log for case/document/user access.
- Responses: { data } or { error: { code, message } }. Never leak stack traces.
- Clients may only see their own cases and documents marked visibility=client.
- Times stored in UTC, shown in Asia/Karachi.
- Write or update tests with every feature. Run the verify skill before committing.
- Never commit .env files or real client data. Seed data is fake.
- Public copy follows legal-content-rules (no "best lawyer", no win-rate claims).
```

### Hooks and subagents

- **Hook:** after every file edit, run Prettier and ESLint on that file, so formatting never drifts.
- **Subagents** (in `.claude/agents/`): a `test-writer` and a `security-reviewer`, each with `model: sonnet` in its settings so they stay cheap while your main session uses a bigger model.

## 8. Which model and mode to use

Plan with Opus, build with Sonnet, and use Haiku for small chores. The default model on Pro, Max, Team, Enterprise and API accounts is Opus 5.5, so switch down deliberately to save usage.

### How to switch

| What | Command |
| --- | --- |
| Change model now | `/model opus`, `/model sonnet`, `/model haiku`, `/model fable`, or `/model opusplan` |
| Start with a model | `claude --model sonnet` |
| Plan first, then build | `/model opusplan`: Opus while in plan mode, Sonnet when it starts writing code |
| Plan mode on or off | Press `Shift+Tab` until the footer says plan mode; Claude researches and proposes a plan without editing files |
| Thinking depth | `/effort low`, `medium`, `high`, `xhigh` or `max`; Opus, Sonnet and Haiku 5.5 default to `medium` |
| One-off deep thinking | Put `ultrathink` in a single prompt |
| Fresh start between phases | `/clear` (keeps CLAUDE.md and skills, drops the chat) |

### Model per task

| Task | Model | Effort | Mode |
| --- | --- | --- | --- |
| Architecture, data model, permission matrix, booking concurrency design | `opus` (or `opusplan`) | high | Plan mode |
| A bug you can't find after two tries (race condition, auth leak, flaky test) | `opus` at `xhigh`, or `fable` | xhigh | Normal |
| Implementing a planned feature (routes, pages, tests) | `sonnet` | medium | Normal (accept edits) |
| UI pages with the frontend-design plugin | `sonnet`; `opus` for the first design-system pass | medium / high | Normal |
| Security and code review before a merge | `opus` | high | Normal |
| Writing tests for existing code | `sonnet` | medium | Normal |
| Seed data, renames, README, small CSS fixes, commit messages | `haiku` | low | Normal |
| Python AI service design (tool calling, guardrails) | `opus` | high | Plan mode |

Notes:

- `fable` is the most capable model for long, hard tasks, but it is not the default and its use may bill to usage credits; you'll see a consent prompt first. You don't need it for this project; keep it for a bug that beats Opus.
- Claude Code may switch from Opus to Sonnet automatically when you hit a usage threshold.
- `max` effort can overthink; use `high` or `xhigh` first.

## 9. Prompt playbook for Claude Code

Build in 11 phases of small vertical slices: plan with Opus, then build and test with Sonnet. Each prompt below says which model, effort and mode to set first.

### Before you start

1. Export this doc as Markdown and save it in your repo as `docs/SPEC.md`. Every prompt refers to it.
2. Install Node.js LTS, Python 3.12 or newer, Docker Desktop and Git, then create an empty GitHub repo and open it in a terminal.
3. Run `claude`, then install the plugins from section 7.

### After every phase

1. Run the `verify` skill (lint + all tests) and fix anything red.
2. Run `/code-review` with `/model opus`.
3. Commit with the commit-commands plugin, then run `/clear` before the next phase.

### Phase 0: Plan and scaffold

**P0.1 Plan the project.** Model: `/model opus` · Effort: `high` · Mode: plan mode (`Shift+Tab`)

```text
Read docs/SPEC.md fully. We are building CaseBridge with the MERN stack plus a Python FastAPI service used only for AI. Propose: (1) a monorepo layout with client/, server/, ai-service/ and docs/; (2) the libraries for each part, with one-line reasons; (3) the order to build sections 3 and 4 as small vertical slices; (4) the main risks. Don't write code yet. Ask me about anything unclear.
```

**P0.2 Scaffold.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Implement only the scaffolding from the approved plan.
client: Vite + React + TypeScript, Tailwind, shadcn/ui, React Router, TanStack Query, React Hook Form + Zod.
server: Express + TypeScript, Mongoose, Zod, helmet, cors allowlist, rate limiting, pino logging, a central error handler, GET /health.
ai-service: FastAPI with GET /health and pytest.
Also: docker-compose.yml with MongoDB and Mailpit; ESLint + Prettier; Vitest for client; Vitest + Supertest for server; a GitHub Actions workflow that lints and tests all three; .env.example files; `npm run dev` starts client and server together.
Prove it works: run every test suite and call both /health endpoints.
```

**P0.3 Memory and project skills.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Update CLAUDE.md from the starter in docs/SPEC.md section 7, using the real commands in this repo. Then use the skill-creator plugin to create the project skills verify, casebridge-api, casebridge-ui and legal-content-rules in .claude/skills/, as section 7 describes. Keep each SKILL.md under 150 lines. Add a hook that runs Prettier and ESLint on every file Claude edits.
```

### Phase 1: Accounts and roles (M1)

**P1.1 Plan auth.** Model: `/model opusplan` · Effort: `high` · Mode: plan mode

```text
Plan M1 from docs/SPEC.md: the users model, JWT access + refresh tokens in httpOnly SameSite cookies with refresh rotation, invite flow, password reset, account lock after 5 failed logins, requireAuth and requireRole middleware, and a permission matrix for all 5 roles across every resource in section 5. List the tests you will write first.
```

**P1.2 Build auth.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Implement the approved M1 plan test-first, following the casebridge-api and casebridge-ui skills.
Server: models, routes, middleware, invite and reset emails (sent to Mailpit in development).
Client: login, forgot password, reset password and accept-invite pages, an AuthProvider, and protected routes per role, each role landing on its own placeholder dashboard.
Done when every M1 check in the spec passes, including a test proving a Client gets 403 on every staff route.
```

### Phase 2: Design system and public website (M2)

**P2.1 Design system.** Model: `/model opus` · Effort: `high` · Mode: normal

```text
Use the frontend-design plugin and the casebridge-ui skill to create the CaseBridge design system: calm and trustworthy for a Pakistani law firm, avoiding scales-of-justice cliches. Define colour tokens (light and dark), a type scale, spacing and shadcn/ui variants. Build a /styleguide page showing every component, form state, table, empty state and error state. Check WCAG 2.2 AA contrast. Then update the casebridge-ui skill with the final tokens and rules.
```

**P2.2 Public site and admin content.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Build M2 from docs/SPEC.md: Home, About, Practice areas, Lawyers (filter by practice area and city), Legal updates, Contact (saves an enquiry), Disclaimer and Privacy, with SEO meta and schema.org LegalService JSON-LD. Add Admin CRUD for practice areas, lawyer profiles and articles (draft/published). Follow legal-content-rules for every word of copy. Seed 3 practice areas, 4 fake lawyers and 3 articles.
Then use the webapp-testing skill to screenshot every public page at 390px and 1280px wide, and fix any layout problems you see.
```

### Phase 3: Consultation booking (M3)

**P3.1 Plan booking.** Model: `/model opus` · Effort: `high` · Mode: plan mode

```text
ultrathink. Plan M3 from docs/SPEC.md: the availability model, slot generation in Asia/Karachi time stored as UTC, the 10-minute hold, the partial unique index that makes double-booking impossible, expiry of unconfirmed holds, reschedule and cancel through signed links, .ics attachments, and the 24-hour reminder job. Include a test that sends 20 parallel hold requests for the same slot and expects exactly 1 success.
```

**P3.2 Build booking.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Implement the approved M3 plan test-first. Then build the booking wizard: (1) practice area or lawyer, (2) date and open slot, (3) contact details and issue summary, (4) confirm, with a visible countdown for the 10-minute hold and a friendly "slot just taken" message. Add the lawyer's availability settings page. Run the parallel-booking test and the webapp-testing skill on the full flow.
```

### Phase 4: Intake and conflict check (M4)

**P4. Intake.** Model: `/model sonnet` · Effort: `high` · Mode: normal

```text
Implement M4 from docs/SPEC.md: an intake form created from a consultation or enquiry; a conflict check that searches clients and opposing parties with normalised, fuzzy name matching (treat Muhammad, Mohammad and Mohd as the same; ignore case, dots and extra spaces); results that show why each hit matched; the Lawyer's No conflict / Conflict found decision; and Open case, which creates the case and sends the portal invite. Tests for exact, fuzzy and no-match cases, and for blocking Open case before a decision.
```

### Phase 5: Cases, hearings and alerts (M5, M6)

**P5.1 Plan.** Model: `/model opus` · Effort: `high` · Mode: plan mode

```text
Plan M5 and M6 together from docs/SPEC.md: cases, caseEvents, documents (versions and visibility), hearings with date history, the notify() flow when a hearing is created or changed, and the access rules (lawyers see assigned cases, clients see only client-visible data). Show the service functions and exactly where audit logs are written.
```

**P5.2 Cases and documents.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Implement the approved plan for M5: case list with filters and search, case detail with tabs (overview, timeline, documents, notes, tasks), document upload with type and size limits, versioning, and downloads through short-lived signed links after an access check. Internal notes must never be returned by any /portal route; add a test for that.
```

**P5.3 Hearing calendar.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Implement M6: day, week and month calendar views filtered by lawyer or court; a reschedule dialog that requires a reason and keeps history; an email to the client within one minute of any date change; a day-before reminder job for lawyer and client; and a timeline event for every change. Test the alert flow end to end with Mailpit.
```

### Phase 6: Client portal (M7)

**P6. Portal.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Build M7 mobile-first with the frontend-design plugin and casebridge-ui skill: My cases; a case page led by a Next hearing card; the document checklist with upload progress and rejection reasons; secure messages with attachments; shared documents; consultation history. Then use the webapp-testing skill at 390px wide to log in as a fake client and complete a 3-item checklist, and fix anything awkward.
```

### Phase 7: Tasks, notifications, admin and dashboards (M8 to M11)

**P7. Finish the must-haves.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Implement M8 to M11 from docs/SPEC.md: tasks with My tasks and overdue highlighting; one notify() service with editable email templates, 3 retries and a delivery log, plus an in-app notification bell; the admin panel for users, settings and email templates; an audit log viewer with filters; and a dashboard for each role. Then check every "Done when" line in section 3 and report which pass.
```

### Phase 8: Quality and security

**P8.1 End-to-end tests.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Write Playwright end-to-end tests for 5 journeys: a visitor books a consultation; staff run intake and open a case; staff change a hearing date and the client gets the email; a client completes a document checklist; an admin publishes an article. Add them to CI.
```

**P8.2 Security review.** Model: `/model opus` · Effort: `high` · Mode: normal

```text
Review the whole server against the OWASP Top 10 and section 6 of docs/SPEC.md. Try to break authorization on every route (IDOR between clients and between lawyers), NoSQL injection, file-upload limits, rate limits, cookie flags, secrets handling and error leakage. List findings with severity and evidence, then fix every high and medium finding with a test that proves the fix.
```

**P8.3 Accessibility and speed.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Run Lighthouse on Home, Lawyers, the booking wizard, the staff dashboard and the client case page. Fix issues until accessibility is 90+ and mobile performance is 80+, without changing the design system.
```

### Phase 9: Good-to-haves (only after phase 8 passes)

**P9.1 Plan the AI service.** Model: `/model opus` · Effort: `high` · Mode: plan mode

```text
Plan the Python FastAPI AI service for G2 and G3 in docs/SPEC.md. The LLM provider and model come from environment variables. Chat uses tool calling with get_open_slots, hold_slot and create_booking, which call internal Express endpoints with a service token; the service never touches MongoDB. Include guardrails: a system prompt plus a check that returns a fixed reply for any request for legal advice; conversation logging; rate limits; and pytest tests with a mocked LLM.
```

**P9.2 Chatbot and drafting.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Implement the approved AI plan: the FastAPI service, the Express proxy routes, a React chat widget on the public site with an "Ask a person" button, and template-based drafting that saves drafts as "needs lawyer review". Test that the bot never offers a slot the API didn't return and always declines legal-advice questions.
```

**P9.3 Payments.** Model: `/model sonnet` · Effort: `high` · Mode: normal

```text
Implement G1 with the Safepay sandbox: checkout from the booking wizard and from invoices, webhook signature verification, slot release when payment expires, refunds, and a "demo payment" setting that simulates success so the demo works without sandbox keys. Keep all payment code in one module.
```

**P9.4 Urdu.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Add G5: i18next with English and Urdu, a language switch, right-to-left layout for Urdu, and bilingual email templates. Move every hard-coded UI string into translation files.
```

### Phase 10: Deploy and demo

**P10.1 Deploy.** Model: `/model sonnet` · Effort: `medium` · Mode: normal

```text
Prepare production deployment: Dockerfiles for server and ai-service, the client on Vercel, server and ai-service on Render (or Railway), MongoDB Atlas, production CORS and cookie settings, and a DEPLOY.md with every environment variable. Walk me through each step and tell me what to click.
```

**P10.2 Demo data.** Model: `/model haiku` · Effort: `low` · Mode: normal

```text
Write a seed script with realistic fake data for a Lahore firm: 5 lawyers, 20 clients, 15 cases across family, property and corporate law, hearings over the next 6 weeks, and a few checklists and messages. Use made-up names only. Add a DEMO.md with a 5-minute demo script.
```

## 10. Testing, deployment and demo checklist

The project is ready to present when every box below is ticked.

### Testing

- [ ] Unit and API tests pass for client, server and ai-service in CI
- [ ] Server test coverage is 70% or higher
- [ ] The 20-parallel-bookings test gives exactly 1 booking
- [ ] A Client gets 403 on every staff route and on other clients' cases
- [ ] The 5 Playwright journeys from P8.1 pass
- [ ] All high and medium security findings from P8.2 are fixed
- [ ] Lighthouse: accessibility 90+, mobile performance 80+

### Deployment

- [ ] Client on Vercel; server and ai-service on Render or Railway; database on MongoDB Atlas
- [ ] All secrets set as environment variables, none in Git
- [ ] HTTPS everywhere; production CORS allows only the client's domain
- [ ] Both /health endpoints answer in production
- [ ] Demo data seeded; no real client data anywhere

### Demo (5 minutes)

- [ ] A visitor books a consultation (and pays in demo mode, if G1 is built)
- [ ] Staff run intake, the conflict check flags a match, a lawyer clears it and opens the case
- [ ] Staff postpone a hearing and the client's email arrives
- [ ] The client completes a document checklist on a phone
- [ ] Optional: the chatbot books a slot and declines a legal-advice question

## Sources

- [Claude Code: model configuration](https://code.claude.com/docs/en/model-config.md) (aliases, opusplan, effort levels)
- [Claude Code: skills](https://code.claude.com/docs/en/skills) (skill locations, the verify skill)
- [Official Claude Code plugins list](https://designrevision.com/blog/official-claude-code-plugins.md) (install commands)
- [Context7 plugin](https://claude.com/marketplace/plugins/context7)
- [MongoDB with Claude](https://www.mongodb.com/docs/claude/) (MongoDB plugin and MCP server)
- [anthropics/skills README](https://raw.githubusercontent.com/anthropics/skills/dbd4588f9e1033efb41dad4bef2f7947c8993d44/README.md) (example-skills install)
- [webapp-testing skill](https://tessl.io/registry/skills/github/anthropics/skills/webapp-testing)
- [feature-dev plugin](https://gitcode.com/2301_77165880/claude-code/tree/main/plugins)
- [Safepay webhooks](https://safepay-docs.netlify.app/developers/webhooks/overview)
- [Rule 135 summary](https://fakherewaqalat.blogspot.com/2023/11/advocates-rules-under-pakistan-legal.html)
