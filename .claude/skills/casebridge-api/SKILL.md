---
name: casebridge-api
description: API conventions for the CaseBridge Express server - route table, Zod validation, the data/error response shape, permission and record access checks, the Origin rule, pagination, audit logging, email and API tests. Use whenever adding or changing a route, controller, service, Mongoose model, middleware or API test in server/, or an API schema in shared/, even for a small endpoint.
---

# CaseBridge API conventions

The endpoint list is in `docs/SPEC.md` section 5. Feature routes live under `/api/v1`. `modules/users/` is the full worked example.

## Where code goes

```text
server/src/modules/<module>/
  routes.ts       the module's route table: paths, access and middleware
  controller.ts   read validated input, call the service, send the response
  service.ts      business rules, record access checks, database calls, audit
  model.ts        Mongoose model (register it in server/src/models.ts)
  dto.ts          maps a stored record to the shape sent out
  __tests__/
```

Schemas and types the client also needs go in `shared/src/` and are exported from `shared/src/index.ts`. Validation messages are translation keys from `VALIDATION` in `shared/src/common.ts`.

## Routes are data

Declare routes with `route()` from `server/src/http/routes.ts`, return them from a `<module>Routes(deps)` factory, and add that to the list in `app.ts`. Every route must say who may call it:

```ts
route('get', '/api/v1/cases', { permission: 'cases.read' }, validate({ query: q }), list);
route('post', '/api/v1/auth/login', { public: true, rateLimit: loginLimit }, validate(...), login);
```

`mountRoutes()` builds the chain: rate limit → `requireAuth` → `requirePermission` → your handlers. Authentication comes before validation so strangers learn nothing about the expected input.

`http/__tests__/route-access.test.ts` reads the same table and calls every route as a visitor and as each role. A new route is covered automatically. A new public route also has to be added to that test's list, which makes it a deliberate choice.

## Permissions

`PERMISSIONS` in `shared/src/permissions.ts` maps each permission to roles. Reuse an existing permission when it fits. Adding or changing one means updating the matrix test's expected table and `docs/M1-PLAN.md`'s scope column.

## Validation

Every route uses `validate()` for the params, query and body it reads. Read the result with `validated()` from `http/request-info.ts`:

```ts
const body = validated<CreateUserRequest>(res.locals, 'body');
```

Never read `req.body` or `req.query` after validation: the parsed, stripped values are in `res.locals.validated`. This is what stops extra fields such as `role` reaching the database. Use `idParamsSchema` for `:id`.

## Responses and errors

```ts
res.status(201).json({ data: { user: toUserDto(user) } } satisfies ApiSuccessBody<{ user: User }>);

throw new AppError(409, 'SLOT_TAKEN', 'That slot was just taken.');
```

- Throw `AppError`; the central handler formats it. Express 5 passes async errors on, so no `try/catch` just to forward them.
- An `AppError` message reaches the user, so it must not contain internal detail. The client shows its own translated text for known codes (`client/src/components/form/errors.ts`), so add new codes there too.
- Codes: `VALIDATION_ERROR` 400, `UNAUTHENTICATED` / `TOKEN_EXPIRED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, a specific code for 409, `RATE_LIMITED` 429.
- Never send a Mongoose document. Map it to a DTO that lists each field, so `passwordHash`, internal notes and future fields cannot leak.

## Access control

`requireAuth` loads the user from the database on every request; `currentUser(res)` returns `{ id, role, name, email, language }`. Roles come from the database, not the token.

Check twice: the permission on the route, then the record in the service. A role check alone lets one client read another's case.

| Role         | Cases they can reach                     |
| ------------ | ---------------------------------------- |
| admin, staff | all                                      |
| lawyer       | `lawyerIds` includes them                |
| client       | `clientIds` includes their client record |

- Put the scope into the query itself, so list endpoints cannot return rows outside it.
- A logged-in user reaching a record or route they may not use gets 403, as the spec's checks require.
- Documents, hearings, messages and tasks inherit the access of their case.
- `/portal` routes return client-safe DTOs only: no internal notes, and only `visibility=client` documents. A client also sees the checklist items asked of them, with the names of the files they sent, and the case’s message thread (`/cases/:id/messages`, shared with the firm).
- A role change, deactivation or password reset increments `sessionVersion` and calls `revokeAllSessions()`.
- `/internal/*` routes accept only the AI service's token, never a user session (`middleware/service-token.ts`).

For anything belonging to a case, call `loadCase(id, actor, { write })` and filter lists with `caseScope(actor)` from `modules/cases/access.ts`; do not write the rules again. Add each new `:id` route to `cases/__tests__/access.test.ts`, which fails until it is listed.

## Files

Documents go through `lib/storage` (local disk, or S3 for Backblaze B2), only from the documents service and only after the access check. Never send a storage key to a client: give out `signedDownload` links, and write the audit entry before returning one. Uploads run `receiveFile` before `validate`, and `inspect` decides the type from the file's bytes.

## Origin rule

POST, PUT, PATCH and DELETE under `/api` must carry an `Origin` from `CORS_ORIGINS` (`middleware/origin.ts`), which blocks cross-site request forgery. Server-to-server routes (payment webhooks, `/internal`) must be mounted before that middleware, with their own signature or token check.

## Bookings, jobs and secrets

- Anything that takes an appointment time writes first and handles the duplicate key (`isDuplicateKey` → 409 `SLOT_TAKEN`). Never replace the unique index with a lookup.
- Times go through `lib/time.ts`: stored UTC, entered and shown in Asia/Karachi.
- Work due by the clock belongs in `jobs/run-due-jobs.ts`. Claim each item with an atomic update before acting, so overlapping runs cannot repeat it.
- Routes for machines (`/internal/*`) are mounted in `app.ts` before the `/api` middleware, outside the route table, and check their own secret with `timingSafeEqual`.
- Attach files to email through `notify({ attachments })`; they are stored with the outbox entry.
- Secrets in email links go after the `#`, are sent back in a request body, and only their hash is stored.

## Intakes and cases

- A case is opened only through `intakes/open-case.ts`, which requires a Lawyer's "No conflict" and re-runs the check. Do not create cases another way without the same gate.
- New kinds of party (for example witnesses) must be added to the candidates in `intakes/conflicts.ts`.
- Writes that must happen together use `mongoose.connection.transaction`, passing the session to every query; send email only after it commits.

## Lists and pagination

Every list is paginated with `paginationQuerySchema` from shared: `?page=1&limit=20`, limit lowered to 100.

```json
{ "data": { "items": [], "page": 1, "limit": 20, "total": 0 } }
```

Index every filter and sort field. Escape user text before using it in `$regex`.

## Audit log

Every view, create, change or deactivation of a case, document or user calls `audit()` (`modules/audit/service.ts`) after the access check succeeds: `action` (`entity.verb`), `entity`, `userId` (the actor), `entityId`, `ip`, and `meta` with field names, never values. The collection is append-only. Downloading a document counts as a view.

## Data

- `timestamps: true` on every schema. Deactivate (`isActive`, status); never delete users or cases.
- Store UTC. Convert to Asia/Karachi only for display and for working out slots.
- `sanitizeFilter` is on. Wrap each operator object, not the list around them: `{ $or: [{ a: mongoose.trusted({ $lte: x }) }] }`. Wrapping the `$or` array does not cover what is inside, and the query silently matches nothing.
- Rules that must never break, such as one booking per slot, belong in a database index or an atomic update, not only in an `if`.

## Side effects and logging

- Email goes through `notifier.notify({ to, userId, templateKey, data, language })`, never nodemailer directly. Add a template to `DEFAULT_TEMPLATES` in `modules/notify/templates.ts` and follow the `legal-content-rules` skill. Pass `link` (a path in the app) so the in-app bell can open the right page. A new template also needs its name in `templates.names` in `en.json`, and any word it cannot do without in `modules/notify/template-rules.ts`.
- An email that reports a change which must not be lost or sent by mistake is queued inside that change's transaction with `notifier.queue(input, session)`, then `notifier.flush(ids)` after the commit. See `modules/hearings/service.ts`.
- Log with `req.log`. Never log passwords, tokens, cookies, email addresses, request bodies, query strings or case facts.
- New environment variables go in `config/env.ts` and `.env.example` together.

## Tests

Helpers are in `server/src/test/`:

- `useTestDatabase()` at the top of a file gives it its own database on the in-memory replica set.
- `createTestContext()` gives `{ app, mailer, notifier, routes }`. Await `notifier.idle()` before checking `mailer.sent`.
- `createUser({ role })`, `signInAs(app, role)` and `browser(app)` (keeps cookies, sends the trusted Origin).
- `useFakeClock()` moves `Date` for expiry tests; call `vi.useRealTimers()` in `afterEach`.

For each route, cover: success, invalid input (400), another user's record (403), the audit entry, and that the response holds no private fields. The matrix test already covers no session (401) and wrong role (403).
