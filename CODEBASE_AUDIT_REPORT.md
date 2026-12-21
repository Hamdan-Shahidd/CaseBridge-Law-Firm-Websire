# CaseBridge — Codebase Audit Report

- **Date:** 2026-12-19
- **Scope:** whole repository (`server/`, `client/`, `shared/`, `ai-service/`, `e2e/`, CI, Docker Compose, docs), working tree on `main` including 14 uncommitted files (chat/AI-service changes).
- **Method:** read-only static review of the code paths below, plus the repository's own checks. **No production code was changed.** No secrets are reproduced here; `.env` files exist locally, are git-ignored, and were not opened beyond confirming that.
- **Reviewer's honesty note:** Findings are marked **Confirmed** (traced in code, and where stated, reproduced), **Risk** (needs a decision or more investigation) or **Improvement**. Nothing is reported as a vulnerability unless the code path was read. Limits of this audit are in section 11.

---

## 1. Executive Summary

**Verdict: not ready to take real client data and real money yet. It is a strong pilot/staging candidate.**

The application code is better than most at this stage. Access control is centralised and tested (route table with a per-role matrix test, `loadCase` used by every case-scoped record, portal DTOs picked field by field). Sessions use rotating refresh tokens with reuse detection and server-side revocation. Input is validated with Zod on every route, `sanitizeFilter` is on, uploads are type-checked from file bytes, errors never leak stacks, and the money and booking paths use atomic updates and partial unique indexes. I found **no CRITICAL vulnerability and no authentication or authorization bypass**.

What stands between this code and production is mostly **operational and configuration risk**, not exploitable code:

| Area              | Headline                                                                                                                                                                                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Payments          | "Demo payments" can be switched on in a production build and then marks real invoices and bookings paid with no money moving (SEC-02). The Safepay integration has never touched a real sandbox (INF-02). A refund can stick forever in `refund_pending` (BUG-01).                   |
| Data protection   | Password-reset, invite and booking links are stored in plain text in the email outbox and kept forever (SEC-01). "Clients can download their data" (a stated spec rule) is not built (INC-01).                                                                                       |
| Deployment        | There is no deployment configuration or runbook (`docs/DEPLOY.md` is referenced but does not exist), `STORAGE_DRIVER=local` only warns in production, `TRUST_PROXY` defaults to 0 and nothing enforces the right value, rate limits live in process memory (INF-01, INF-03, SEC-03). |
| Verification gaps | The S3/B2 driver, Safepay and a real Gemini model have never been run (INF-02). The server suite passes, but only one file at a time here (section 10).                                                                                                                              |

**Counts:** 0 CRITICAL, 2 HIGH (both readiness, not exploits), 13 MEDIUM, 21 LOW, 13 INFORMATIONAL. Three of the MEDIUM entries (DB-01, DB-04, and INC-02 listed under Incomplete) cross-refer to findings counted elsewhere (SEC-01, INF-04, INF-02).

**What I ran:** lint (pass), type-check across all workspaces and e2e (pass), `npm audit` (0 production vulnerabilities; 3 dev-only), AI service ruff/pyright/pytest (pass, 207 tests). Client tests: 271 pass and 4 time out under full-suite load, then pass when re-run alone (TEST-02). Server tests: all 57 files pass (1,536 tests), but only when run one file at a time (TEST-01).

---

## 2. Application Architecture Overview

**Purpose:** website, booking, case management and client portal for Pakistani law firms.

```
Browser (React 19 SPA, www.<domain>)
   │  cookies (httpOnly, SameSite=Lax; refresh cookie Strict, path /api/v1/auth)
   ▼
Express 5 API (api.<domain>)  ──►  MongoDB (Mongoose 9, replica set for transactions)
   │   │   │                     └►  S3-compatible store (B2) | local disk in dev
   │   │   └──►  SMTP (outbox in MongoDB, retried every minute)
   │   └──────►  Safepay (checkout, webhook, refunds)
   ▼
AI service (FastAPI, bearer token both ways) ──► Gemini (or a fake provider)
   └─ calls back to Express /internal/* (chat tools: slots, hold, confirm)
```

- **`shared/`**: Zod schemas, enums and the `PERMISSIONS` table used by both sides.
- **`server/`**: 29 modules under `server/src/modules/`. Every route is declared as data in a route table (`http/routes.ts`) with an explicit `public` or `permission` access; the mount order is rate limit → `requireAuth` → `requirePermission` → validate → controller. Record-level rules live in services (`cases/access.ts: loadCase`, `caseScope`).
- **Auth:** 15-minute HS256 JWT in an httpOnly cookie, DB-checked on every request (role, `isActive`, `sessionVersion`), plus an opaque 7-day-idle refresh token (SHA-256 hashed, family-based rotation, reuse detection, 30-day family cap). bcrypt (cost 12). Account lock after 5 failures for 15 minutes. CSRF defence is a trusted-`Origin` check on all non-safe `/api` requests plus SameSite cookies.
- **Roles:** admin, staff, lawyer, client. Lawyers see only assigned cases; clients only their own cases and `visibility=client` documents; internal notes never reach `/portal`.
- **Data:** about 30 Mongoose models. Uploaded files are stored under `cases/<caseId>/<random>` and served through 60-second signed links (S3 presigned, or HMAC-signed `/files` URLs locally).
- **Background work:** `node-cron` in-process: reminders and hold clean-up every 5 min, email retries every minute; optional `POST /internal/jobs/run` for an outside scheduler (needed because the free host sleeps).
- **Payments:** Safepay (hosted checkout, signed webhook, refunds) plus an admin-switchable "demo" provider. Money is whole paisa.
- **Footprint:** 719 tracked files; about 212 server and 301 client source files; 57 server test files (1,536 test cases, 679 of them the generated route-by-role matrix), 36 client test files (275 tests), 207 AI service tests, 8 Playwright specs.
- **CI** (`.github/workflows/ci.yml`): lint, typecheck, tests, build, e2e, and ruff/pyright/pytest for the AI service. No security scanning (see DEP-02).

**Modules inspected:** auth, users, cases (access, notes, timeline), documents (upload, versions, downloads), messages, portal, billing and invoices, payments (service, webhook, settings, Safepay client), bookings (hold, confirm, accounts), availability, chat (service, routes, `/internal`), drafts, notify (outbox, worker), jobs, audit, storage (local and S3), config/env, middleware (auth, origin, rate limit, validation, errors, service token), enquiries, health, AI service (auth, config, Gemini gate), client API layer, route guards, rendering paths. Modules read lightly or only through their tests: hearings, tasks, checklists, intakes (conflict matching), reports, dashboard, articles/FAQs/practice areas/lawyer profiles, settings.

---

## 3. Security Audit Findings

No CRITICAL or HIGH security vulnerability was confirmed. Prior review `docs/progress/security-review.md` (2026-11-29) was checked and its "held" claims were consistent with the code I read; its open items are repeated below where still true.

### SEC-01 — Sign-in links and manage links are stored in plain text, forever

- **Severity:** MEDIUM · **Category:** Data security / A02 · **Type:** Confirmed
- **Location:** `server/src/modules/notify/notifier.ts:125-150` (`store`), `server/src/modules/notify/model.ts:21` (`text`), indexes at `model.ts:~34-37` (no TTL).
- **Problem:** Link tokens are hashed in their own collections (`auth/tokens.ts`), which is good. But the rendered email body, including `…/reset-password#token=<raw token>`, `…/accept-invite#token=<raw token>` and booking manage links, is saved in `notifications.text` and never removed. `NOT_IN_BELL` hides these two from the in-app list but they stay in the collection. Attachments (invoice PDFs, base64) are stored there too.
- **Why it matters / impact:** Anyone who can read the database (a backup, a leaked connection string, a support person) can read live reset and invite tokens during their validity (30 minutes, 7 days) and take over an account. Afterwards the collection still holds the full text of every client email, privileged case content included, with no retention limit.
- **Evidence:** `store()` builds `rendered.text` from `data.link` and saves it; the only indexes on `notifications` are `{deliveryStatus,nextAttemptAt}`, `{userId,createdAt}`, `{userId,inApp,readAt,createdAt}` and `{createdAt}` (none with `expireAfterSeconds`). `grep expireAfterSeconds` finds TTLs only on link tokens, sessions, expired bookings and chat sessions.
- **Fix:** After a successful send (and a short retry window), blank `text`/`attachments` for link-bearing templates (`invite`, `password-reset`, booking manage), or add a TTL/retention job for sent notifications. Keep the metadata row for the delivery log.
- **Verify:** Test: send a reset, run the outbox, assert `notifications.text` no longer contains the token. Add a retention test for old `sent` rows.

### SEC-02 — "Demo payments" can run in production and mark real invoices paid

- **Severity:** MEDIUM · **Category:** Business logic / Payments · **Type:** Confirmed (by code; not exercised)
- **Location:** `server/src/modules/payments/settings.ts:27-30` (`modeOf`), `payments/service.ts:393-404` (`demo`), `payments/service.ts:176-193` (`settle` → `apply` → `invoices.markPaid`), `payments/routes.ts:~140-150` (admin save).
- **Problem:** The demo switch is a database setting any Admin can turn on. `modeOf` returns `'demo'` regardless of `NODE_ENV`, and the demo "success" button settles the payment exactly as a real one would. For an invoice, `payInvoice` (portal client) starts a demo payment and `POST /api/v1/public/payments/:id/demo` with `outcome: success` then marks the invoice **paid**. For a booking, a visitor confirms a fee-bearing consultation for free.
- **Why it matters / impact:** One mis-click or a stale setting after launch lets a client "pay" invoices without paying, and the books show it as received. The key needed is the one issued to that client, so it is not an outside attack, but it is a financial integrity hole.
- **Evidence:** No `NODE_ENV` check in `modeOf`, `savePaymentSettings` or `demo`; the winning rule in `modeOf` is "The demo switch wins".
- **Fix:** Refuse `demoMode: true` (save and use) when `NODE_ENV === 'production'` unless an explicit env flag such as `ALLOW_DEMO_PAYMENTS=true` is set; show a banner while it is on; never let demo payments settle an invoice (`kind: 'invoice'`).
- **Verify:** Test: with `NODE_ENV=production`, `PUT /admin/payment-settings {demoMode:true}` returns 4xx and `modeOf` ignores a stored true.

### SEC-03 — Rate limiting is in-memory, per instance, and depends on an unenforced proxy setting

- **Severity:** MEDIUM · **Category:** Authentication / DoS · **Type:** Confirmed (config); impact conditional
- **Location:** `server/src/middleware/rate-limit.ts:6-14`, `server/src/config/env.ts:39`, `server/src/app.ts:78`.
- **Problem:** `express-rate-limit` uses its default memory store, so counts reset on every restart or free-host wake-up and are not shared between instances. `TRUST_PROXY` defaults to 0 and nothing checks it in production. Behind Render's proxy, `req.ip` is then the proxy's address, so **all visitors share one login allowance (10 per 15 min)** and every audit-log IP is the proxy. If set too high, the client can spoof `X-Forwarded-For` and evade limits. (Known item #4 in the earlier review, still open.)
- **Impact:** Either legitimate users locked out together, or limits bypassable; in both cases brute-force protection depends on the account lock alone.
- **Fix:** In production require an explicit `TRUST_PROXY` (fail startup if unset); document the correct hop count; use a shared store (MongoDB-backed or Redis) if more than one instance will run.
- **Verify:** Test that `loadEnv` throws in production without `TRUST_PROXY`; manual check on the host that `req.ip` is the caller's address.

### SEC-04 — No Content-Security-Policy or other headers for the web app; no hosting configuration

- **Severity:** MEDIUM · **Category:** Infrastructure · **Type:** Risk (open item #9 of the earlier review)
- **Location:** repository root: no `vercel.json`, `render.yaml`, `Dockerfile` or headers file; `client/index.html`.
- **Problem:** `helmet()` covers only API responses. The SPA, which renders client names, case titles and messages, ships without CSP, `frame-ancestors`, `Referrer-Policy` or `Permissions-Policy` unless the host is configured by hand, and nothing in the repo does that.
- **Impact:** No defence in depth if an XSS ever lands (none found: `grep` for `dangerouslySetInnerHTML`, `innerHTML`, `eval` in `client/src` returns nothing), and clickjacking of the sign-in page is possible.
- **Fix:** Add the host's header config to the repo (CSP with `default-src 'self'`, `connect-src` the API origin, `frame-ancestors 'none'`).
- **Verify:** Scan the deployed site with a headers checker; run e2e journeys against the CSP build.

### SEC-05 — No multi-factor authentication for privileged accounts

- **Severity:** MEDIUM · **Category:** Authentication · **Type:** Improvement
- **Location:** `server/src/modules/auth/*` (no second factor anywhere).
- **Problem:** Admin, Staff and Lawyer accounts read privileged case files, issue refunds and manage users with a password only. The lock-out and rate limits slow guessing but not credential stuffing or phishing.
- **Fix:** TOTP for Admin and Lawyer at least, with recovery codes; free to implement.
- **Verify:** Tests for enrol, challenge, recovery and for an Admin without MFA being forced to enrol.

### SEC-06 — No change-password, session list, or "sign out everywhere" for a signed-in user

- **Severity:** LOW · **Category:** Session management · **Type:** Confirmed
- **Location:** `server/src/modules/auth/routes.ts:25-71` (routes: login, refresh, logout, me, language, forgot, reset, accept-invite).
- **Problem:** A user who suspects compromise must go through the email reset flow. Reset does revoke all sessions (`service.ts: resetPassword`), so the safety net exists; the convenience and the visibility do not.
- **Fix:** `POST /auth/change-password` (current + new, bumps `sessionVersion`), `GET/DELETE /auth/sessions`.
- **Verify:** Tests that the old access token and refresh tokens stop working after a change.

### SEC-07 — Access token still works for up to 15 minutes after sign-out

- **Severity:** LOW · **Category:** Session management · **Type:** Confirmed, accepted by design
- **Location:** `server/src/middleware/auth.ts:34-42`, `modules/auth/controller.ts` (`logout`).
- **Problem:** Logout revokes the refresh family and clears cookies; `sessionVersion` is not bumped, so a copied access cookie stays valid until expiry.
- **Fix:** Optional: bump `sessionVersion` on logout for privileged roles, or keep the token life at 15 minutes (current).

### SEC-08 — Every Lawyer can read every enquiry and every intake that is not yet a case

- **Severity:** LOW · **Category:** Access control · **Type:** Confirmed (open item #5 of the earlier review)
- **Location:** `shared/src/permissions.ts:30-37` (`enquiries.read`, `intakes.manage` include `lawyer`).
- **Problem:** Lawyers unassigned to an intake can read its facts. The earlier note says the conflict check needs it; that justifies seeing names, not facts.
- **Fix:** Show lawyers conflict-check hits without the facts text until assigned, or confirm in writing that the firm accepts this.

### SEC-09 — Public forms can send email to arbitrary addresses; no CAPTCHA or email verification

- **Severity:** LOW · **Category:** Abuse / DoS · **Type:** Confirmed
- **Location:** `server/src/modules/bookings/accounts.ts` (account creation sends an invite to the typed address), `chat/routes.ts` (ask-person), `enquiries/routes.ts`; limits `server/src/config/env.ts:42-51`.
- **Problem:** Booking with "create an account" sends an invite email to any address typed, from the firm's domain. Per-IP limits (30 booking changes per 15 min) bound it but do not stop a botnet. A visitor can also book a consultation under someone else's email.
- **Fix:** Double opt-in (confirm the email before creating the account or sending anything beyond the confirmation), or a free CAPTCHA (Cloudflare Turnstile).

### SEC-10 — Forgot-password does measurably more work for real accounts

- **Severity:** LOW · **Category:** User enumeration · **Type:** Confirmed (known item #6)
- **Location:** `server/src/modules/auth/service.ts:requestPasswordReset` (returns early when no active account).
- **Fix:** Do the DB and queue work off the request path, or add a randomised delay. Rate limit (5/hour/IP) already caps abuse.

### SEC-11 — Anyone who knows an email can lock that account for 15 minutes

- **Severity:** LOW · **Category:** Authentication · **Type:** Confirmed, accepted (lock-out is a spec requirement)
- **Location:** `server/src/modules/auth/service.ts:36-37, 55-100`.
- **Fix:** Optional: make the lock per account-and-IP, or require a CAPTCHA after repeated failures instead of a hard lock.

### SEC-12 — `/files`, `/internal/*` and `/health` sit outside the rate limiter

- **Severity:** INFORMATIONAL · **Category:** DoS · **Type:** Confirmed
- **Location:** `server/src/app.ts:99-115` (mounted before the `/api` limiter).
- **Assessment:** `/files` needs a valid HMAC token and `/internal/*` a 32+ character bearer secret compared in constant time, so guessing is not feasible; but unauthenticated traffic there is unmetered. `/files` is the local driver only.

### SEC-13 — Client data going to a third-party model needs a documented decision

- **Severity:** INFORMATIONAL · **Category:** Privacy · **Type:** Risk requiring a decision
- **Location:** `ai-service/app/config.py` (`llm_allow_case_data`, default off), `ai-service/app/llm/gemini.py`, `server/src/modules/drafts/service.ts:~120-140`.
- **Assessment:** Good: drafting is gated off by default, and chat receives only public firm facts. Before enabling it: free-tier model terms often allow provider use of inputs; confirm that and the firm's confidentiality duties first. Chat transcripts from visitors do go to Gemini and are retained by the firm for `CHAT_RETENTION_DAYS`.

### SEC-14 — Audit log is append-only only at the application layer

- **Severity:** INFORMATIONAL · **Category:** Logging · **Type:** Confirmed
- **Location:** `server/src/modules/audit/model.ts:28-47`.
- **Assessment:** Mongoose hooks block updates and deletes through the model; the raw driver or a DB admin bypasses them. Fine for the threat model here; use a separate DB user with insert-only rights on `auditLogs` if the firm needs stronger tamper evidence.

### SEC-15 — No log redaction rules

- **Severity:** INFORMATIONAL · **Category:** Logging · **Type:** Confirmed
- **Location:** `server/src/config/logger.ts`.
- **Assessment:** Request logs are already reduced to id, method, path and status (`app.ts:80-94`) and email-failure logs avoid addresses. But `req.log.error({ err })` (`middleware/errors.ts`) logs whole error objects, which for Mongoose validation errors can include field values. Add `redact` paths and scrub `err` for known PII keys.

### SEC-16 — Object-store settings are untested

- **Severity:** INFORMATIONAL · **Category:** Storage · **Type:** Risk
- **Location:** `server/src/lib/storage/s3.ts`.
- **Assessment:** Key naming, short presigned URLs and `attachment` disposition are right. Server-side encryption is not requested explicitly, and bucket privacy cannot be verified from code. Confirm the B2 bucket is private and encrypted before the first upload (see INF-02).

**What I specifically tried to break and could not:** token algorithm confusion (algorithm pinned to HS256, issuer and audience checked), NoSQL operator injection (`sanitizeFilter` on, every own operator wrapped in `mongoose.trusted`), IDOR on cases, documents, messages, invoices, hearings, time entries, notes, drafts (each loads the parent through `loadCase`), client access to internal documents (`downloadLink` refuses non-`client` visibility and non-current versions), uploaded-file type spoofing (bytes sniffed with `file-type`, extension must agree), path traversal in the local store (strict key regex), header injection through file names (`attachment()`), webhook forgery (HMAC over raw bytes, constant-time compare), refresh-token replay (reuse revokes the family), mass assignment (Zod strips unknown keys; handlers use parsed values), CSRF (Origin check plus SameSite).

---

## 4. Incomplete and Broken Functionality

I found **no TODO/FIXME/HACK markers, mock responses or hard-coded placeholder data in production paths** (`git grep` over `server/src`, `client/src`, `shared/src`, `ai-service/app`). The gaps below are documented or inferred from the spec and code.

### INC-01 — "Clients can download their data" is not built

- **Severity:** MEDIUM · **Type:** Confirmed gap · **Location:** `docs/SPEC.md:269` (privacy rule), `docs/PLAN.md:230,373`, `docs/progress/security-review.md`.
- **Impact:** A stated spec requirement, and the natural answer to a data-subject request. There is also no erasure/retention policy for enquiries, bookings, notifications (SEC-01) or audit logs.
- **Fix:** A portal export (JSON/ZIP of the client's own cases, shared documents, invoices, messages) and a written retention policy.
- **Verify:** Test that the export contains only what `/portal` already shows.

### INC-02 — Integrations that exist only as code and stand-ins

- Safepay was never run against a sandbox (`payments/safepay.ts:1-8` says so; `docs/PLAN.md:384`); the S3 driver never against a real bucket (`docs/PLAN.md:192`); Gemini never against a real model. See INF-02.

### INC-03 — Billing limits (documented)

- **Severity:** LOW · Partial payments, tax lines, and editing a draft invoice are not built (`docs/PLAN.md:398`). Void-and-recreate is the workaround.

### INC-04 — Missing account features

- **Severity:** LOW · No change-password, MFA, session list (SEC-05, SEC-06).

### INC-05 — UI walkthrough not done

- **Severity:** INFORMATIONAL · I did **not** click through every button, form and state in a browser. Client behaviour was judged from 275 component tests and from the e2e specs' existence, not from running them. The API-to-UI cross-check I attempted by script was too crude to trust (components build URLs from fragments) and I discarded it.

---

## 5. Bugs and Functional Issues

### BUG-01 — A refund can get stuck in `refund_pending` for ever

- **Severity:** MEDIUM · **Category:** Payments · **Type:** Confirmed by code reading; not reproduced
- **Location:** `server/src/modules/payments/service.ts:125-151`.
- **Problem:** `refund()` first claims the payment by moving it to `refund_pending` (only `paid`/`refund_failed` can be claimed again). If `gateway.refund` throws anything other than `GatewayError` (a network `TypeError`, a bug), the code re-throws and the payment stays `refund_pending`. A crash between the claim and the call does the same. Nothing retries or releases it, and the office cannot refund it again.
- **Impact:** Money owed back to a client with no way to complete it in the app.
- **Fix:** Catch every error in the gateway call and set `refund_failed`; add a sweeper that returns `refund_pending` rows older than N minutes to `refund_failed`.
- **Verify:** Unit test with a gateway stub that throws `TypeError`; assert final status `refund_failed` and `canRefund` true.

### BUG-02 — A signed "succeeded" notice with no amount skips the amount check

- **Severity:** LOW · **Location:** `server/src/modules/payments/webhook.ts:42-45`.
- **Problem:** `short` is true only if `amount` is present and differs. A notice lacking `amount` settles the payment. Safepay signs the notice, so this needs the gateway to omit it, but the check silently turns off.
- **Fix:** Treat a missing amount or currency as "check with the gateway" (call `gateway.state(tracker)`) before settling.

### BUG-03 — Last-Admin check can be raced

- **Severity:** LOW · **Location:** `server/src/modules/users/service.ts:68-80, 180-190`.
- **Problem:** `assertAnotherAdmin` counts other admins then the change is saved as a separate step. Two admins demoting/deactivating each other at the same moment can both pass, leaving no active Admin.
- **Fix:** Do the check and change in one transaction, or one conditional update.

### BUG-04 — A reset link is used up before the password is saved

- **Severity:** LOW · **Location:** `server/src/modules/auth/service.ts` (`resetPassword`: `consume()` then `setPassword`/`save`).
- **Problem:** If hashing or the save fails after the token is consumed, the user holds a dead link and must ask for another. Rare; safe direction (fails closed).

### BUG-05 — Audit entries are written after the change and can be lost

- **Severity:** LOW · **Location:** e.g. `server/src/modules/documents/service.ts:~215-225, 245-250`, `messages/service.ts:~110-118`.
- **Problem:** Many writes commit, then `record(...)` runs. If the audit insert fails, the caller sees a 500 though the change stands, and no audit row exists. Reads fail closed (the audit comes first or the read errors), writes do not.
- **Fix:** Write audit rows inside the same transaction for state changes.

### BUG-06 — Documentation drift

- **Severity:** INFORMATIONAL · `CLAUDE.md` says "9 Playwright journeys"; `e2e/journeys/` holds 8 spec files. `docs/PLAN.md:40` lists `docs/DEPLOY.md`, which does not exist.

(Client test failures are TEST-02.)

---

## 6. Code Quality and Architecture Issues

The architecture is consistent and should be preserved: modules with routes/controller/service/model, access in one place, DTOs separated from models, route table as data, tests beside code. Lint (ESLint + Prettier) and TypeScript pass with zero errors; pyright reports 0 errors.

### CQ-01 — Reports and dashboards read whole collections into memory

- **Severity:** LOW · **Location:** `server/src/modules/reports/service.ts:32, 44, 57-80, 123-150`.
- **Impact:** Fine for one firm's volumes, grows linearly. Use aggregation pipelines or date-bounded queries when case counts reach the tens of thousands.

### CQ-02 — N+1 queries on the portal case list

- **Severity:** LOW · **Location:** `server/src/modules/portal/service.ts:56-66` (per case: `upcomingHearings` plus `activity`, which runs two more queries). Bounded by the page limit of 100, so at most about 300 queries per request.
- **Fix:** Batch with `$in` and group in memory.

### CQ-03 — Firm facts are rebuilt on every chat message

- **Severity:** LOW · **Location:** `server/src/modules/chat/service.ts:~60-125` (`firmFacts`: settings, FAQs, areas, profiles, users = 5 queries). Cache for a minute.

### CQ-04 — Duplicate lookup in payment status

- **Severity:** LOW · **Location:** `server/src/modules/payments/service.ts:388-391` calls `owned()` twice per poll; the return page polls.

### CQ-05 — Process-level error handling absent

- **Severity:** INFORMATIONAL · **Location:** `server/src/index.ts`. No `unhandledRejection`/`uncaughtException` handler, so a stray rejection in a timer kills the process without a log line from the app logger.

### CQ-06 — Background workers run in every instance

- **Severity:** INFORMATIONAL · **Location:** `server/src/index.ts:48-52`, `jobs/worker.ts`, `notify/worker.ts`. Outbox delivery claims atomically, so email is safe; reminder jobs were not checked for multi-instance idempotency. Keep to one instance or confirm each job claims its work.

### CQ-07 — Uploads buffered in memory

- **Severity:** INFORMATIONAL · **Location:** `server/src/modules/documents/files.ts:16-21`. Up to 10 MB per file times concurrent requests (and several files per message). Bounded by rate limits; watch on a 512 MB free host.

Not run: dead-code and unused-dependency detection (no `depcheck`/`knip` pass); I did not want to add tooling.

---

## 7. Database and Data Integrity Findings

**Strengths (confirmed in code):** partial unique index prevents double booking (`bookings/model.ts:59-62`); one current version per document and unique `(groupId, version)` (`documents/model.ts:24-28`); one active fee agreement; unique invoice number; one case per intake; one client per user; unique email; TTLs on tokens, sessions, expired holds and chat sessions; atomic `findOneAndUpdate` claims for login locking, refresh rotation, payment settlement and outbox delivery; multi-document transactions for document and message writes with storage clean-up on failure; money as integer paisa; UTC storage.

### DB-01 — Outbox has no retention (see SEC-01)

- **Severity:** MEDIUM. Add a TTL on `sent` notifications.

### DB-02 — Only eight models build their indexes before the server listens

- **Severity:** LOW · **Location:** `server/src/index.ts:25-37`.
- **Problem:** `init()` is awaited for consultations, clients, cases, intakes, documents, document requests, messages, tasks. Others with integrity-critical unique indexes (users' email, invoice number, payments, sessions) rely on Mongoose auto-index running in the background. On a first deploy there is a short window where duplicates are possible.
- **Fix:** Add those models to the `init()` list.

### DB-03 — Audit log grows without bound

- **Severity:** LOW. By design append-only; plan archival or a documented retention period.

### DB-04 — Backups and restore are undocumented and untested

- **Severity:** MEDIUM (see INF-04).

### DB-05 — Transactions need a replica set

- **Severity:** INFORMATIONAL. Compose uses `mongodb-atlas-local` (a single-node replica set) and Atlas provides one, so this holds; a plain `mongod` would fail every document upload.

---

## 8. Performance and Scalability Findings

No measured performance data exists; the 500 ms target in the spec is unmeasured (stated in `docs/progress/security-review.md`). From code and build output:

- **Client bundle (`client/dist`, last build on disk, gzip not measured):** largest chunks 541 KB (`stage-*.js`), 408 KB (`DraftPage-*.js`), 388 KB (`index-*.js`, the entry), 263 KB (`CalendarPage-*.js`). Routes are lazy-loaded, which helps; the 388 KB entry is the one to inspect (`vite build` with a visualizer). Lighthouse results are in `docs/progress/lighthouse.md`. The `dist` may be stale relative to HEAD.
- **Pagination:** all list endpoints take `page`/`limit` capped at 100 (`shared/src/common.ts:47-55`). Deep `skip` pagination on large collections will slow; acceptable now.
- **Denial of service:** body limit 100 KB JSON, uploads 10 MB, per-IP limits on public routes, a firm-wide daily chat cap (300) that **one actor with several IPs can exhaust to switch the chat off for everyone** (`chat/service.ts: withinDailyLimit`). Free-host cold starts of 30-60 s hurt the first request of the day.
- **Queries:** CQ-01 to CQ-04. Indexes for the main filters exist (case scope by `lawyerIds`/`clientIds`, hearing dates, task due dates).

---

## 9. Dependency and Infrastructure Risks

### DEP-01 — `npm audit`

- **Severity:** INFORMATIONAL.
- `npm audit --omit=dev`: **0 vulnerabilities**. Full `npm audit`: 3 "critical" advisories on `mongodb` 7.5.0, reached only through the **dev** dependency `mongodb-memory-server@11.4.0` (test database). Production resolves `mongodb@7.9.1` through Mongoose 9.13.1, which is outside the affected range. Do not run `npm audit fix --force` (it proposes a breaking major bump of the test tool); upgrade `mongodb-memory-server` when a compatible release lands.
- Python: `pip-audit` was not run.

### DEP-02 — CI has no security scanning

- **Severity:** LOW · **Location:** `.github/workflows/ci.yml`.
- No `npm audit`, dependency review, Dependabot, CodeQL, secret scanning or `pip-audit` step; only `workflows/` exists in `.github/`. Add Dependabot (free) and `npm audit --omit=dev --audit-level=high` to CI.

### INF-01 — No deployment configuration or runbook

- **Severity:** HIGH (readiness) · **Type:** Confirmed.
- **Evidence:** no `Dockerfile`, `render.yaml`, `vercel.json` or `docs/DEPLOY.md` (referenced at `docs/PLAN.md:40`; absent from `docs/`). SPA rewrites, headers (SEC-04), env var list for production, the pinger/scheduler set-up and the order of first-run steps are not captured anywhere reproducible.
- **Fix:** Write `DEPLOY.md` and commit host config; do a full staging deploy from it.

### INF-02 — The money, file and AI integrations have never run against the real thing

- **Severity:** HIGH (readiness) · **Type:** Confirmed (self-documented).
- Safepay: `payments/safepay.ts:1-8` says request/response shapes and the bytes a webhook signature covers are unverified; `verifySignature` already accepts two forms because of that. S3/B2: `docs/PLAN.md:192`. Gemini: `docs/PLAN.md:384`.
- **Fix:** Run the sandbox payment, refund and webhook flow; upload and download a file against the real bucket; one real model chat. Record results in `docs/progress/`.

### INF-03 — Production defaults to local disk storage and only warns

- **Severity:** MEDIUM · **Location:** `server/src/index.ts:44-46`, `server/src/config/env.ts:80`.
- **Impact:** On an ephemeral host, every uploaded client document is lost at the next redeploy while the database still lists it.
- **Fix:** In production, refuse to start unless `STORAGE_DRIVER=s3`.

### INF-04 — Backups and restore

- **Severity:** MEDIUM. `docs/progress/security-review.md` says backups "depend on the Atlas plan". To my knowledge the free shared tier does not include cloud backups; verify. A law firm needs a scheduled `mongodump`, a copy of the bucket, and one rehearsed restore.

### INF-05 — Reminders depend on the process being awake

- **Severity:** MEDIUM. Hearing and consultation reminders run from in-process cron; a free host sleeps. The external trigger (`POST /internal/jobs/run`, secret header) exists but is unconfigured by default (`JOBS_SECRET` empty). Missing a hearing reminder is the worst failure for a law firm. Set the scheduler up and alert on a missed run.

### INF-06 — No monitoring or alerting

- **Severity:** LOW. Only `/health` (which checks the database). No error tracking, no alert when email delivery enters `failed`, payment `refund_failed`, or jobs stop.

### INF-07 — Local infrastructure is sound

- **Severity:** INFORMATIONAL. `docker-compose.yml` binds MongoDB, Mailpit to `127.0.0.1`, pins image tags, and is development-only. `.gitignore` excludes `.env*` (except examples), `.storage/`, test output; `git ls-files` shows only the three `.env.example` files tracked, and a pattern search for common key formats found nothing.

---

## 10. Testing and Coverage Gaps

### What exists

- **Server:** 57 files, 1,536 cases (679 in the route-by-role matrix). Notably: `http/__tests__/route-access.test.ts` (every route as every role), `security.test.ts` (forged tokens, injection, upload attacks), `cases/__tests__/access.test.ts` (unassigned lawyer, other clients), auth, session rotation, reset, invite, payments, webhook, bookings, chat, drafts.
- **Client:** 36 files, 275 tests (Vitest + Testing Library + MSW).
- **AI service:** 207 pytest tests, including guardrails.
- **E2E:** 8 Playwright specs (article, booking, chat, checklist, drafting, hearing, intake, payments).

### Results from this session

| Check                                                     | Result                                                                                                          |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `npm run lint` (ESLint + Prettier)                        | **Pass**                                                                                                        |
| `npm run typecheck` (shared, server, client, e2e)         | **Pass**                                                                                                        |
| `npm audit --omit=dev`                                    | **0 vulnerabilities**                                                                                           |
| `npm audit` (all)                                         | 3 critical, dev-only (DEP-01)                                                                                   |
| AI service `ruff check`, `ruff format --check`, `pyright` | **Pass** (0 errors)                                                                                             |
| AI service `pytest`                                       | **207 passed** (includes the 14 uncommitted changes in the working tree)                                        |
| Client `vitest`                                           | Full run: 271 passed, 4 failed on a 5 s timeout. Those 4 files alone: 40 of 40 pass (TEST-02)                   |
| Server `vitest`                                           | **57 of 57 files pass, 1,536 tests**, run one file at a time because the full run crashes at start-up (TEST-01) |
| Playwright e2e                                            | **Not run** (needs the full stack, Chrome, uv); CI runs it on Linux                                             |
| `npm run build`                                           | **Not run** (a `dist/` exists from an earlier build)                                                            |

### TEST-01 — The server suite could not be run as one command here

- **Severity:** MEDIUM (tooling) · **Type:** Confirmed, environment.
- `npm test -w @casebridge/server -- --no-file-parallelism` exited at start-up with `0xC0000409` (npm code 3221226505) twice, before executing a test, and so did a two-file run. This is the failure documented in `CLAUDE.md`. Single files passed, so I ran all 57 one at a time with up to three retries. 56 passed first time (857 tests). `route-access.test.ts` exited 127 in my loop (a shell artefact, not a test result) and passed when run directly (679 tests). The machine was **on battery** during all runs, which can distort timings. CI on Linux is unaffected. Nothing was skipped or disabled.

### TEST-02 — Four client tests time out when the whole suite runs on a loaded machine

- **Severity:** LOW · **Type:** Confirmed flake, cause inferred · **Location:** `client/src/features/booking/__tests__/booking-pages.test.tsx`, `booking-wizard.test.tsx`, `intakes/__tests__/intakes.test.tsx`, `payments/__tests__/payments.test.tsx`.
- Each failed at about 5 s (Vitest's default timeout) with the page still empty ("Unable to find role=button and name 09:00", `<body><div/></body>`). Run alone afterwards, the same four files pass (40 of 40), so this is a timing flake, not a logic failure. They are the slow lazy-loaded route flows. The client Vitest config sets no `testTimeout` (the server's sets 20 s), so these will also be the first to flake on a slow CI runner.
- **Fix:** set `testTimeout` (for example 15 s) and a longer `asyncUtilTimeout` in `client/vitest.config.ts`.

### Gaps (recommended tests)

1. **Refund robustness** (BUG-01): gateway throws a non-`GatewayError`; process dies mid-refund.
2. **Production-mode guards** (SEC-02, SEC-03, INF-03): `loadEnv` in production without `TRUST_PROXY`, with `STORAGE_DRIVER=local`; demo mode refused.
3. **Outbox scrubbing/retention** (SEC-01).
4. **Webhook** with a missing `amount`, a repeated `token`, and a refund notice for a part-refunded payment.
5. **Concurrency:** two simultaneous last-Admin demotions (BUG-03); two simultaneous `settle` calls on one payment (the code is written for it; no race test seen).
6. **Multi-instance job idempotency** for reminders (CQ-06).
7. **S3 driver contract test** against MinIO in CI (free), so INF-02 is not purely manual.
8. **No coverage measurement** is configured in any workspace (`package.json` and Vitest configs have none); add `--coverage` with a modest threshold on `server/src/modules/{auth,cases,payments,documents}`.
9. **Load/DoS:** no load test; a short k6/autocannon run against login, chat and upload would size the free host.
10. **Accessibility/Urdu RTL:** covered by component tests and Lighthouse notes; no automated RTL visual test.
11. Python dependency audit and SAST (DEP-02).

---

## 11. Production Readiness Assessment

| Dimension                    | Assessment                                                                                                                          |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Authentication and sessions  | Strong. Missing MFA and change-password.                                                                                            |
| Authorization                | Strong and well tested. One policy question (SEC-08).                                                                               |
| Input handling and injection | Strong. No injection path found.                                                                                                    |
| Data protection              | Needs work: outbox plaintext links (SEC-01), no export/retention (INC-01), model-provider decision (SEC-13).                        |
| Payments                     | Not ready: unverified gateway, demo-mode guard, stuck-refund bug.                                                                   |
| Documents and files          | Good code; storage untested against a real bucket; unsafe default in production.                                                    |
| Reliability                  | Reminders and email depend on an awake process and an external trigger; no monitoring; backups unverified.                          |
| Maintainability              | Good: consistent modules, strict types, lint clean, documentation of decisions.                                                     |
| Test suite                   | Broad and meaningful (access matrix, security attacks). Not fully verified in this session; no coverage numbers; no scanning in CI. |
| Deployment                   | Not defined.                                                                                                                        |

**Overall:** safe to demo and to pilot with fake data; **do not onboard a real firm's clients until the P0 gate below is closed.** The code is not the blocker; running it for real is.

**Limits of this audit:** I did not run the Playwright suite, a production build, the app in a browser, a load test, `pip-audit`, or any penetration test against a running server. I did not exhaustively read hearings, tasks, checklists, intake conflict matching, reports, the article/FAQ/profile admin modules or the React components; their access checks were assessed from the shared record-access pattern and the route-access/record-access tests, not line by line. Python tool and prompt-injection behaviour of the chatbot was reviewed only via its guardrail tests passing.

---

## 12. Recommended Remediation Roadmap

Priority names follow your definitions. There is **no exploitable P0 vulnerability**; the P0 list is the set of pre-launch gates that would otherwise expose money or data.

### P0 — Critical (gate before real data or real money)

| #   | Item                                                                         | Complexity | Risk reduction                                      | Depends on  | Order |
| --- | ---------------------------------------------------------------------------- | ---------- | --------------------------------------------------- | ----------- | ----- |
| 1   | SEC-02 Refuse demo payments in production; never settle invoices in demo     | S          | High (financial integrity)                          | none        | 1     |
| 2   | INF-03 Refuse to start in production without S3 storage                      | S          | High (data loss)                                    | none        | 2     |
| 3   | SEC-03 Require `TRUST_PROXY` in production; verify client IP on the host     | S          | High (brute-force defence, audit IPs)               | host chosen | 3     |
| 4   | SEC-01 Scrub or expire link-bearing outbox rows                              | S-M        | High (account takeover from DB read)                | none        | 4     |
| 5   | INF-02 Run Safepay sandbox, B2 and (if used) Gemini for real; record results | M          | High (unknown unknowns on the money and file paths) | accounts    | 5     |
| 6   | INF-01 Write `DEPLOY.md` + host config; stage a full deploy                  | M          | High                                                | 1-3         | 6     |

### P1 — High

| #   | Item                                                                                                 | Complexity | Risk reduction                   | Depends on |
| --- | ---------------------------------------------------------------------------------------------------- | ---------- | -------------------------------- | ---------- |
| 7   | BUG-01 Stuck refund + sweeper                                                                        | S          | High                             | none       |
| 8   | INF-04 Backups and one rehearsed restore                                                             | M          | High                             | host       |
| 9   | INF-05 External scheduler for reminders + missed-run alert                                           | S-M        | High                             | deploy     |
| 10  | SEC-04 CSP and headers for the SPA                                                                   | S          | Medium-High                      | deploy     |
| 11  | TEST-01/02 Establish a green full run (CI or plugged-in Linux/WSL) and explain the 4 client failures | S          | Medium (confidence)              | none       |
| 12  | INC-01 Client data export + retention policy                                                         | M          | Medium-High (spec rule, privacy) | 4          |

### P2 — Medium

| #   | Item                                                                         | Complexity   | Risk reduction | Depends on |
| --- | ---------------------------------------------------------------------------- | ------------ | -------------- | ---------- |
| 13  | SEC-05 TOTP MFA for Admin/Lawyer                                             | M            | Medium-High    | none       |
| 14  | SEC-06 Change-password, session list                                         | S-M          | Medium         | none       |
| 15  | SEC-09 Email verification or Turnstile on public forms                       | M            | Medium         | none       |
| 16  | DEP-02 Dependabot, `npm audit` and `pip-audit` in CI                         | S            | Medium         | none       |
| 17  | BUG-02, BUG-03, BUG-05 webhook amount, last-admin race, audit in transaction | S-M          | Medium         | none       |
| 18  | DB-02 `init()` all integrity-critical models                                 | S            | Medium         | none       |
| 19  | SEC-13 Written decision on sending client data to a model provider           | S (decision) | Medium         | firm       |
| 20  | INF-06 Error tracking and alerts (free tier)                                 | S-M          | Medium         | deploy     |
| 21  | Shared rate-limit store if more than one instance                            | M            | Medium         | SEC-03     |

### P3 — Low

| #   | Item                                                           | Complexity |
| --- | -------------------------------------------------------------- | ---------- |
| 22  | SEC-07, SEC-08, SEC-10, SEC-11 (accepted-risk items: revisit)  | S each     |
| 23  | CQ-01 to CQ-04 query batching and caching                      | S-M        |
| 24  | BUG-04, BUG-06 small fixes and doc drift                       | S          |
| 25  | SEC-14, SEC-15 insert-only audit DB user, log redaction        | S          |
| 26  | Add test coverage reporting and the tests listed in section 10 | M          |
| 27  | Bundle review of the 388 KB entry and 540 KB `stage` chunk     | S-M        |
| 28  | CQ-05 process-level handlers; CQ-06 job idempotency review     | S          |

**Recommended order:** items 1-4 (a day or two, all small and independent), then 5-6 together (the first staging deploy will surface most unknowns), then P1, then P2 in the order listed. Re-run this audit's checks after each phase.
