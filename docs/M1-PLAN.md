# M1 plan: accounts, login and roles

## Context

M1 is the first product module (PLAN.md slices 1–4). Everything later depends on it: every route needs to know who is calling and what they may do. Spec "Done when": *a Client cannot open any staff page or another client's case, even by typing the URL or calling the API.*

The Phase 0 scaffold is in place: `createApp` with injectable dependencies (`server/src/app.ts`), `validate()`, `AppError` and the central error handler, `createRateLimiter`, `loadEnv`, `ROLES` in `shared/src/roles.ts`, and `apiGet` in `client/src/lib/api.ts`. M1 also needs a thin first version of audit logging (slice 2) and email sending (slice 3), because invites, resets and lock alerts send email.

**Decided with you:**
- Admin is a management role and cannot make Lawyer-only decisions. An owner who practises also gets a Lawyer account.
- A locked account shows the same "email or password is incorrect" message, and the owner gets an email about it.
- Already decided earlier: Staff and Admin see all cases.

## Design

### Data (server/src/modules/…)

**`users`** (`modules/users/model.ts`), with the spec's fields plus:
- `name`, `email` (lowercased, unique), `passwordHash` (null until the invite is accepted), `role`, `phone`, `language` (`en` | `ur`), `isActive`, `failedLogins`, `lockUntil`
- `sessionVersion` (number; incrementing it ends every session), `passwordChangedAt`, `lastLoginAt`, `invitedBy`

**`authSessions`** (`modules/auth/session.model.ts`) holds refresh tokens:
- Fields: `userId`, `familyId`, `tokenHash` (SHA-256, unique), `expiresAt`, `familyExpiresAt`, `usedAt`, `revokedAt`, `ip`, `userAgent` (trimmed)
- A TTL index on `familyExpiresAt` removes old ones.

**`authTokens`** (`modules/auth/token.model.ts`) holds one-time links:
- Fields: `userId`, `purpose` (`invite` | `reset`), `tokenHash` (unique), `expiresAt`, `usedAt`, `createdBy`
- TTL index.

**`auditLogs`** (`modules/audit/`) is append-only: `userId`, `action`, `entity`, `entityId`, `ip`, `at`, `meta`. The model's pre-hooks throw on update or delete.

**`notifications`** and **`emailTemplates`** (`modules/notify/`) are the outbox: `userId`, `type`, `to`, `templateKey`, `data`, `deliveryStatus`, `attempts`, `lastError`, `sentAt`.

PLAN.md §5 said one `authTokens` collection would hold sessions as well. Splitting it is cleaner, so update PLAN.md.

### Tokens and cookies

| | Access token | Refresh token |
| --- | --- | --- |
| Form | JWT HS256 with `sub`, `sv` (sessionVersion), `iss`, `aud`; algorithm pinned on verify | Opaque 32 random bytes; only the hash is stored |
| Lifetime | 15 min | 7 days idle; the family ends 30 days after login |
| Cookie | `cb_at`: httpOnly, SameSite=Lax, Path=/ | `cb_rt`: httpOnly, SameSite=Strict, Path=/api/v1/auth |
| Secure flag | on when `NODE_ENV=production` | same |

The refresh token is opaque rather than a JWT so it can be revoked and rotated.

**Rotation.** `POST /auth/refresh` atomically marks the presented token used (`findOneAndUpdate` where `usedAt` is null) and issues a new one in the same family.
- An already-used token presented within 10 s (two tabs refreshing at once) gets `401 REFRESH_RACE`. The client simply retries, because its cookie now holds the newer token.
- An already-used token presented later counts as theft: the whole family is revoked and the response is `401`.

**`requireAuth`** (`middleware/auth.ts`):
- Verifies `cb_at` and loads the user (one indexed read). It rejects inactive users and a `sv` that doesn't match `sessionVersion`.
- Puts `{ id, role, name, email, language }` on `res.locals.user`, typed by augmenting Express's `Locals`.
- The role is always read from the database, not the token, so deactivation, role changes and password resets take effect immediately.
- An expired token returns `401 TOKEN_EXPIRED`; anything else returns `401 UNAUTHENTICATED`.

**`requireRole(...roles)`** returns 403 FORBIDDEN. **`requirePermission(p)`** = `requireRole(...PERMISSIONS[p])`.

**CSRF.** New `requireTrustedOrigin` middleware: POST, PUT, PATCH and DELETE under `/api/v1` must carry an `Origin` header from `CORS_ORIGINS`, otherwise 403. Together with SameSite this covers login CSRF and attacks from other subdomains. The Safepay webhook and `/internal` don't use cookies, so they will be exempt when they arrive.

### Login and lockout (`modules/auth/service.ts`)

- **Generic failures:** an unknown email, inactive or invited user, wrong password, or locked account all return `401 INVALID_CREDENTIALS` with the same message. For an unknown email, bcrypt still runs against a dummy hash so the response time is the same.
- **Atomic counting:** a failure is one atomic update, using a pipeline so a lock that has already expired resets the count.
  - The 5th failure sets `lockUntil = now + 15 min`, writes an `auth.locked` audit entry and queues an "account locked" email with a reset link.
  - 20 parallel wrong attempts lock the account exactly once.
- **Success:** resets `failedLogins`, sets `lastLoginAt`, creates a session family, sets both cookies and returns `{ data: { user } }`.
- **Passwords:**
  - bcryptjs with cost 12.
  - 10 characters minimum and 72 bytes maximum (bcrypt's limit; Urdu characters take several bytes each). It can't equal the email.
  - This schema goes in `shared/` so the client form uses it too.
- **Rate limits:**

  | Endpoints | Limit per IP |
  | --- | --- |
  | login | 10 per 15 min |
  | forgot-password | 5 per hour |
  | accept-invite and reset-password | 10 per 15 min |

### Invite and reset

- **Invites:**
  - `POST /admin/users` (Admin only) creates a user with no password and an `invite` token valid for 7 days, then emails `APP_URL/accept-invite#token=…`. Putting the token in the `#` part keeps it out of server logs and Referer headers.
  - `POST /admin/users/:id/resend-invite` replaces the old token.
  - The same invite service will later be called by M4 "Open case" and the M3 booking sign-up.
- **`POST /auth/accept-invite {token, password}`:** checks the token (unused, not expired, purpose `invite`), sets the password, marks the token used, then signs the user in.
- **`POST /auth/forgot-password {email}`:** always returns `202` with the same body. For an active user it revokes earlier reset tokens, creates one valid for 30 min, and queues the email.
- **`POST /auth/reset-password {token, password}`:** sets the password, clears the lock, increments `sessionVersion`, revokes all sessions, queues a "password changed" email, then signs the user in.
- **`POST /auth/logout`:** revokes the family and clears both cookies (204). **`GET /auth/me`** returns the user DTO.
- **Admin user management (minimal):**
  - `GET /admin/users` (paginated), `GET /admin/users/:id`
  - `PATCH /admin/users/:id`: change name, phone, language or role. A role change also increments `sessionVersion`.
  - `POST /admin/users/:id/deactivate`: increments `sessionVersion` and revokes sessions.
  - Admins cannot deactivate themselves or remove the last Admin. Every action is audited.

### First Admin

Script `npm run seed:admin -w @casebridge/server -- --email … --name …`:
- Refuses to run if an active Admin already exists.
- Creates the Admin, queues the invite email and prints the accept-invite link.
- No password is ever passed in arguments or environment variables.

### Email v1 (`modules/notify/`)

- `notify({ userId?, to, templateKey, data })` inserts an outbox row and tries to send right away.
- A node-cron job runs every minute, retries failed rows up to 3 attempts and logs each failure.
- Templates (invite, password-reset, password-changed, account-locked; English only for now) are seeded into `emailTemplates` and rendered with Handlebars.
- The mail transport (nodemailer: Mailpit locally, SMTP in production) is passed in, so tests use a fake that records messages.
- Email text follows the `legal-content-rules` skill.

### Permission matrix (`shared/src/permissions.ts`)

`PERMISSIONS: Record<Permission, readonly Role[]>` drives the route checks. The matrix covers every resource in spec §5; M1 only implements the auth and admin.users rows, and later slices reference the existing names. **Scope** is enforced in services and describes what the allowed roles see: `all` = every record; `assigned` = Lawyer's cases (`lawyerIds`); `own` = Client's own (`clientIds`) and only client-visible data; `self` = own account. A visitor has no session.

| Permission | Visitor | Client | Lawyer | Staff | Admin | Scope |
| --- | :-: | :-: | :-: | :-: | :-: | --- |
| auth.public (login, refresh, forgot, reset, accept-invite) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| auth.session (me, logout) | | ✓ | ✓ | ✓ | ✓ | self |
| public.read (practice areas, lawyers, articles, slots) | ✓ | ✓ | ✓ | ✓ | ✓ | published only |
| enquiries.create, bookings.create (hold, confirm) | ✓ | ✓ | ✓ | ✓ | ✓ | — |
| bookings.change (reschedule, cancel) | signed link | signed link | | ✓ | ✓ | link = that booking |
| consultations.read | | ✓ | ✓ | ✓ | ✓ | C own · L own · S/A all |
| consultations.manage | | | ✓ | ✓ | ✓ | L own · S/A all |
| availability.manage | | | ✓ | ✓ | ✓ | L own · S/A all |
| enquiries.read, enquiries.update | | | ✓ read | ✓ | ✓ | all |
| intakes.manage (create, conflict check, open case) | | | ✓ | ✓ | ✓ | all |
| intakes.decide (No conflict / Conflict found) | | | ✓ | | | — |
| cases.read, case timeline | | via portal | ✓ | ✓ | ✓ | L assigned · S/A all |
| cases.create, cases.update | | | ✓ | ✓ | ✓ | L assigned (update) |
| cases.assign (change a case's lawyers) | | | | ✓ | ✓ | all |
| cases.deactivate | | | | | ✓ | all |
| caseNotes.read, caseNotes.write (internal) | | | ✓ | ✓ | ✓ | L assigned · S/A all |
| hearings.read, hearings.write | | via portal (read) | ✓ | ✓ | ✓ | L assigned · S/A all |
| documents.write (upload, visibility) | | | ✓ | ✓ | ✓ | L assigned · S/A all |
| documents.download | | ✓ | ✓ | ✓ | ✓ | C own + visibility=client |
| documentRequests.manage (create, accept, reject) | | | ✓ | ✓ | ✓ | L assigned · S/A all |
| documentRequests.upload (fulfil an item) | | ✓ | | | | own |
| messages.read, messages.send | | ✓ | ✓ | ✓ | ✓ | C own · L assigned · S/A all |
| tasks.read, tasks.write | | | ✓ | ✓ | ✓ | L assigned or theirs · S/A all |
| portal.read | | ✓ | | | | own |
| notifications.read | | ✓ | ✓ | ✓ | ✓ | self |
| articles.write (drafts) | | | ✓ | ✓ | ✓ | — |
| articles.publish | | | | | ✓ | — |
| admin.users, practice areas, lawyer profiles, settings, email templates | | | | | ✓ | — |
| auditLogs.read | | | | | ✓ | — |
| ai.chat (public route) | ✓ | ✓ | ✓ | ✓ | ✓ | own conversation (cookie) |
| chats.read | | | | ✓ | ✓ | — |
| ai.drafts (create, read, edit, share) | | | ✓ | | | assigned |
| ai.drafts.approve | | | ✓ | | | assigned |
| payments.checkout (a client: own invoices; a visitor pays for a booking on a public route) | ✓ | ✓ | | | | own |
| billing.read, billing.write (time, fee agreements, invoices) | | | ✓ | ✓ | ✓ | L assigned · S/A all |
| payments.read, payments.record (money received at the office) | | | | ✓ | ✓ | — |
| payments.refund | | | | | ✓ | — |
| reports.read | | | | ✓ | ✓ | — |
| payments.webhook, /internal/* | Safepay signature / AI service token only | | | | | — |

Four rows are my proposals, not stated in the spec; change them when reviewing: Staff managing availability, Lawyers reading enquiries, who writes articles, and Lawyers only for AI drafts.

### Route table

This is what makes the "no staff route open to Clients" check automatic. Each module declares routes as data in `server/src/http/routes.ts`:

```ts
route('get', '/admin/users', { permission: 'admin.users' }, validate({ query: listUsersQuery }), listUsers)
```

- `mountRoutes()` builds each chain in the order the `casebridge-api` skill sets: rate limit, `requireAuth`, `requirePermission`, validate, controller. `{ public: true }` skips the two auth steps.
- The matrix test loops over this same table, so every future route is covered without extra work.
- The `/health` router stays as it is.

### Client

- **API helpers:** `lib/api.ts` gains `apiPost`, `apiPatch` and `apiDelete`. On `401 TOKEN_EXPIRED` it runs a single shared refresh, then retries once; if the refresh fails, it clears the user and goes to `/login`.
- **Auth state:** `features/auth/` holds `useMe()` (TanStack Query) and an `AuthProvider`.
- **Route guards:** `<RequireRole roles>` sends visitors to `/login?next=…` (only relative paths are accepted) and shows a 403 page to the wrong role.
- **Pages:** `/login`, `/forgot-password`, `/reset-password`, `/accept-invite`.
  - Each reads the token from the `#` part of the URL, then removes it with `history.replaceState`.
  - Each page sets `<meta name="referrer" content="no-referrer">`.
  - Forms use React Hook Form with the shared Zod schemas, following the `casebridge-ui` skill.
- **Landing pages:**
  - Client → `/portal` (placeholder; consultation history arrives later).
  - Lawyer, Staff and Admin → `/app`, whose home shows a per-role placeholder dashboard.
  - Admin also gets `/app/admin/users`: list, invite, resend and deactivate.
- **Components and text:**
  - Add the shadcn `field`, `input`, `label`, `alert`, `table`, `badge`, `dialog`, `alert-dialog` and `sonner` components (dry run first).
  - All new strings go in `en.json`.
- **Bundle size:** split each route area with `lazy` so the 526 kB bundle warning goes away.

### New config and packages

- **Environment variables** (in `env.ts` and `.env.example`):
  - `JWT_ACCESS_SECRET` (at least 32 characters)
  - `APP_URL` (the client's base URL, for email links)
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` (Mailpit defaults locally)
  - `EMAIL_WORKER_ENABLED` (off in tests)
- **Packages** (check the latest versions when installing): jsonwebtoken, bcryptjs, cookie-parser, nodemailer, handlebars, node-cron; for development, mongodb-memory-server and the matching `@types` packages.
- **CI:** cache the MongoDB binary that mongodb-memory-server downloads.

## Tests written first

Test setup: a Vitest `globalSetup` starts `MongoMemoryReplSet`, each test file uses its own database, collections are emptied between tests, and the mail fake records sent messages. Time-based tests fake `Date` only.

**1. Permission matrix and route table** (`server/src/http/__tests__/route-access.test.ts`):
- For every route in the table:
  - With no session it returns 401 (public routes excepted).
  - Each role missing from its permission gets 403, even with an empty body, because the access check runs before validation.
  - Each allowed role gets something other than 401 or 403.
- A Client gets 403 on every route that isn't for Clients (the spec's M1 check).
- A snapshot of `PERMISSIONS`, so any change to the matrix shows up in review.
- Every non-public route declares a permission that exists in the matrix.

**2. requireAuth / requireRole** (`middleware/__tests__/auth.test.ts`):
- No cookie, or a malformed token → 401 UNAUTHENTICATED.
- Expired → 401 TOKEN_EXPIRED.
- Wrong signature, `alg: none` or wrong audience → 401.
- User deactivated after login → 401 on the next request.
- `sessionVersion` incremented → 401.
- Role changed → the new role applies at once.
- Wrong role → 403.

**3. Login and lockout** (`modules/auth/__tests__/login.test.ts`):
- **Success:**
  - Sets both cookies with the correct flags (httpOnly, SameSite, Path, Max-Age; Secure in production).
  - The response contains no `passwordHash`.
- **Failures:**
  - Wrong password, unknown email, invited user and inactive user all give the identical 401 body.
  - The email is matched without regard to case.
  - Login fails with 403 without a trusted Origin header.
- **Lockout:**
  - The 5th failure locks the account; the correct password is then refused with the same message.
  - The lock queues one "account locked" email and writes an `auth.locked` audit entry.
  - Login works again after 15 minutes, and a success resets the counter.
  - 20 parallel wrong attempts produce one lock and one email.
- The rate limiter returns 429 after the limit.

**4. Refresh and logout** (`modules/auth/__tests__/session.test.ts`):
- **Refresh:**
  - Returns a new pair of tokens and marks the old token used.
  - Reusing an old token within 10 s → `REFRESH_RACE`, and the family stays alive.
  - Reusing it after 10 s → the family is revoked and the newer token stops working too.
  - Expired tokens, or families past 30 days, → 401.
- **Logout:** revokes the family, clears both cookies, and a later refresh fails.
- `/auth/me` returns the safe user DTO.

**5. Invite** (`modules/users/__tests__/invite.test.ts`):
- **Creating users:**
  - An Admin creates a Staff user and an invite email reaches the fake mailer with a link using `#token=`.
  - A duplicate email → 409.
  - A non-Admin → 403.
- **Accepting:**
  - Sets the password and signs the user in.
  - A second use fails; so do an expired token, a reset token and a weak password.
- Resending makes the old token invalid.
- Every step writes an audit entry.

**6. Password reset** (`modules/auth/__tests__/reset.test.ts`):
- **Request:**
  - Known and unknown emails get the same `202` body; only the known one gets an email.
  - A new request makes the previous token invalid.
- **Resetting:**
  - Works within 30 minutes and fails after.
  - Clears the lock and ends every old session.
  - Queues a "password changed" email.
- **Limits:** a token works once; an invite token is refused.

**7. Admin users** (`modules/users/__tests__/admin-users.test.ts`):
- The list is paginated and the limit is capped.
- Deactivating ends sessions straight away.
- An Admin cannot deactivate themselves or the last Admin.
- A role change ends existing sessions.

**8. Supporting modules:**
- **Notify:** a failed send is retried 3 times, then marked failed and logged; templates render with escaping.
- **Audit:** an attempt to update or delete an audit entry throws.
- **Seed script:** refuses to run when an Admin already exists.

**9. Client** (Vitest + MSW):
- **Login:** a successful login sends each role to its own landing page; failure shows the error; field errors are linked to their inputs.
- **Guards:** `RequireRole` sends a visitor to `/login` with a safe `next`, and shows 403 to a Client opening `/app`.
- **Expired session:** a 401 TOKEN_EXPIRED triggers one refresh even when three requests are waiting, then retries; a failed refresh goes to `/login`.
- **Link pages:** accept-invite and reset read the token from the `#` part and remove it from the address bar.

## Build order (each step ends green under the `verify` skill)

1. **Slice 1:**
   - Test setup and `PERMISSIONS`.
   - Users model, password helpers, login/logout/refresh/me, `requireAuth`, `requireRole`, `requireTrustedOrigin`, the route table and the matrix test.
   - The seed script, with a link printed instead of emailed until step 3.
   - Client login, guards, placeholder dashboards and the refresh logic.
2. **Slice 2:** `audit()` with the append-only model; add audit calls to login and logout.
3. **Slice 3:** `notify()` with the outbox, templates and retry job; the Mailpit check.
4. **Slice 4:**
   - Invite, accept-invite, forgot/reset and the lock email.
   - Admin users API and page.
   - Update PLAN.md (the `authSessions` and `authTokens` split, and the matrix location), the `casebridge-api` skill (route table, `requirePermission`, Origin rule) and CLAUDE.md where they changed.

## Verification

- Run the `verify` skill: all eight checks, with the new server tests running against the in-memory replica set.
- **Manual run** (with `docker compose up -d` and `npm run dev`):
  1. Run `seed:admin`, then open the link from Mailpit (localhost:8025) and set a password.
  2. As Admin, invite a Staff user and accept that invite in a private window.
  3. Fail the Staff login 5 times: the page shows the generic message, and Mailpit receives the lock email.
  4. Request a reset, follow its link, and check that the old session in the other window is signed out.
  5. In the browser pane, sign in as a Client and open `/app/admin/users` (expect the 403 page); call `GET /api/v1/admin/users` with the Client's cookie (expect 403).
  6. Check cookie flags in the browser's network log; confirm no JWT or token appears in the server logs.

**Out of scope for M1:** blocking access to another client's *case* needs cases, which arrive in M5 and M7. M1 covers it at the role level (Clients get 403 on all staff routes); case-level tests come with those modules.

## Status

Built on branch `m1-accounts`. Changes made while building are listed in `docs/PLAN.md` under "M1 notes".
