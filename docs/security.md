# Security review

Reviewed against the OWASP Top 10 (2021) and the non-functional requirements in [specification.md](specification.md) section 6. The attacks tried are kept as tests in `server/src/http/__tests__/security.test.ts`, beside the existing route-access and record-access tests.

## Findings

| # | Severity | OWASP | Finding | Evidence | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | High | A02, A05 | The API accepted the example signing key from `.env.example`. A deployment that kept it would let anyone sign a token for any account, an Admin's included. | The value is public and 49 characters, so it passed the 32-character check. A token signed with the configured key is accepted as an Admin (test "refuses forged, unsigned and foreign tokens"). | **Fixed:** the API refuses to start with it. Test: "refuses to start with the example signing key". |
| 2 | Medium | A01 | Once an intake became a case, any Lawyer could still read it, facts included, and see it listed, though not assigned to the case. | `GET /api/v1/intakes/:id` gave 200 with the facts to an unassigned Lawyer. | **Fixed:** after a case is opened, a Lawyer reads its intake only if on the case. Test: "keeps an opened case's intake…". |
| 3 | Low | A05, A09 | A path that cannot be decoded (`/api/v1/cases/%E0%A4%A`) gave 500 and was logged as a server failure. Nothing leaked. | The "never show how the server is built" test. | **Fixed:** 400. |
| 4 | Low | A04, A05 | `TRUST_PROXY=0` behind a host's proxy makes every caller one address: the login limit (10 in 15 minutes) would then be shared by everyone, and the activity log would record the proxy's address. | `.env.example` says to set 1 on Render. | Open. Set it at deployment. |
| 5 | Low | A01 | Every Lawyer can read every enquiry and every intake not yet a case. | `enquiries.read` and `intakes.manage` include Lawyers. | Open: confirm this is intended (the conflict check needs every name). |
| 6 | Low | A07 | "Forgot password" does slightly more work for an existing account, so timing could hint that an account exists. The answer is the same. | `requestPasswordReset` returns early for unknown emails. | Open. |
| 7 | Low | A07 | After sign-out, a copied access token still works for up to 15 minutes. | The refresh token is revoked and the cookies cleared; the token itself expires on its own. | Open, by design. |
| 8 | Low | A07 | Anyone who knows an email can lock that account for 15 minutes with 5 wrong passwords. | The lockout the spec asks for. | Open, by design. |
| 9 | Low | A05 | The web app sends no Content-Security-Policy. React escapes text, so this limits harm rather than closing a hole. | Set by the static host (Vercel), not the API. | Open. Set at deployment. |
| 10 | Low | A02 | `server/.env.example` holds a made-up password for the local sample accounts (`E2E_PASSWORD`, already committed). | Used only on a developer's own machine; the Playwright run makes its own. | Open. Remove it if nobody uses it. |
| 11 | Info | A05 | Validation messages show the id pattern. | `params.id` errors. | Harmless. |

No High or Medium finding is left open.

## What held

- **Access (A01):** every route as every role (`route-access.test.ts`); every case, document, hearing, checklist, message and task route as an unassigned Lawyer and as another case's client (`access.test.ts`); 29 direct API calls and 21 typed addresses by a client in the browser.
- **Injection (A03):** operators in a login body and in query strings; `__proto__` and unknown fields in a body.
- **Sessions and cookies (A07):** forged, unsigned, foreign-issuer and foreign-audience tokens; changes from another site's origin; `HttpOnly`, `SameSite`, the refresh cookie's path, and `Secure` in production.
- **Uploads:** a program, HTML and SVG named as PDF or PNG; wrong endings; over 10 MB; two files where one is allowed. Downloads are attachments with `nosniff`, a line break in a file name cannot add a header, and a changed link is refused.
- **Errors (A05):** malformed JSON, oversized bodies, broken uploads, unknown routes and ids: no stack, file path or database text, and no `X-Powered-By`.
- **Components (A06):** `npm audit` finds no known vulnerabilities.
- **Logging (A09):** sign-ins, failures, lockouts and every case, document and user access are in the activity log; email failures are logged without the address.
- **SSRF (A10):** the server fetches no address a user gives.

## Spec section 6 gaps (not vulnerabilities)

- "Clients can download their data" is not built.
- The 500 ms target is unmeasured (see [performance.md](performance.md)).
- Daily backups depend on the Atlas plan at deployment.
