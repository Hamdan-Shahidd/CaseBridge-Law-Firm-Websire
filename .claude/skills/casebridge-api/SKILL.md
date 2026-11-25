---
name: casebridge-api
description: API conventions for the CaseBridge Express server - route layout, Zod validation, the data/error response shape, role and record access checks, pagination, audit logging and API tests. Use whenever adding or changing a route, controller, service, Mongoose model, middleware or API test in server/, or an API schema in shared/, even for a small endpoint.
---

# CaseBridge API conventions

The endpoint list is in `docs/SPEC.md` section 5. Feature routes live under `/api/v1`.

Parts marked **(slice N)** are not built yet. The slice that first needs one builds it as described here; see `docs/PLAN.md`.

## Where code goes

```text
server/src/modules/<module>/
  routes.ts       middleware chain and URL paths only
  controller.ts   read validated input, call the service, send the response
  service.ts      business rules, record access checks, database calls
  model.ts        Mongoose model
  schema.ts       schemas only the server needs
  __tests__/
```

Schemas and types the client also needs go in `shared/src/` and are exported from `shared/src/index.ts`. `modules/health/routes.ts` is the smallest example: a factory that takes its dependencies and returns a `Router`. Mount new routers in `app.ts`.

## Middleware order

`rate limit (if needed) → requireAuth → requireRole → validate → controller`

Authentication comes before validation so strangers learn nothing about the expected input. `requireAuth` and `requireRole` are **(slice 1)**. Login and booking get their own stricter `createRateLimiter`.

## Validation

Every route uses `validate()` for the params, query and body it reads.

```ts
router.post('/', validate({ body: createTaskSchema }), createTask);

// controller
const { body } = res.locals.validated as { body: CreateTask };
```

Never read `req.body` or `req.query` after validation: the parsed, stripped values are in `res.locals.validated`. This is what stops extra fields such as `role` reaching the database.

## Responses and errors

```ts
res.status(201).json({ data: toTaskDto(task) } satisfies ApiSuccessBody<TaskDto>);

throw new AppError(409, 'SLOT_TAKEN', 'That slot was just taken');
```

- Throw `AppError`; the central handler formats it. Express 5 passes async errors on, so no `try/catch` just to forward them.
- An `AppError` message reaches the user, so it must not contain internal detail.
- Codes: `VALIDATION_ERROR` 400, `UNAUTHENTICATED` 401, `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` or a specific code 409, `RATE_LIMITED` 429.
- Never send a Mongoose document. Map it to a DTO that lists each field, so `passwordHash`, internal notes and future fields cannot leak.

## Access control

Roles are `client`, `lawyer`, `staff`, `admin` (`ROLES` in shared). A visitor has no user.

Check twice: the role on the route, then the record in the service. A role check alone lets one client read another's case.

| Role         | Cases they can reach                     |
| ------------ | ---------------------------------------- |
| admin, staff | all                                      |
| lawyer       | `lawyerIds` includes them                |
| client       | `clientIds` includes their client record |

- Put the scope into the query itself, so list endpoints cannot return rows outside it.
- A logged-in user reaching a record or route they may not use gets 403, as the spec's checks require.
- Documents, hearings, messages and tasks inherit the access of their case.
- `/portal` routes return client-safe DTOs only: no internal notes, and only `visibility=client` documents.
- The permission matrix lives in `shared/`, and a test fails when a route is missing from it **(slice 1)**.
- `/internal/*` routes accept only the AI service's token, never a user session **(slice 26)**.

## Lists and pagination

Every list is paginated: `?page=1&limit=20`, with `limit` capped at 100.

```json
{ "data": { "items": [], "page": 1, "limit": 20, "total": 0 } }
```

Put the query schema in `shared/` once and reuse it. Index every filter and sort field.

## Audit log (slice 2)

Every view, create, change or deactivation of a case, document or user writes to `auditLogs`: `userId`, `action`, `entity`, `entityId`, `ip`, `at`. Call the `audit()` helper from the service after the access check succeeds. The collection is append-only. Downloading a document counts as a view.

## Data

- `timestamps: true` on every schema. Deactivate (`isActive`, status); never delete users or cases.
- Store UTC. Convert to Asia/Karachi only for display and for working out slots.
- `sanitizeFilter` is on: wrap your own operators, as in `{ dueDate: mongoose.trusted({ $lte: end }) }`.
- Rules that must never break, such as one booking per slot, belong in a database index or a transaction, not only in an `if`.

## Side effects and logging

- Email and notifications go through `notify()` **(slice 3)**, never the mail library directly.
- Log with `req.log`. Never log passwords, tokens, cookies, request bodies, query strings or case facts.
- New environment variables go in `config/env.ts` and `.env.example` together.

## Tests

Vitest and Supertest, using `createTestApp` from `server/src/test/helpers.ts`. Database tests use `mongodb-memory-server` in replica-set mode **(slice 1)**.

For each route, cover: success, invalid input (400), no session (401), wrong role (403), another user's record (403), the audit entry, and that the response holds no private fields.
