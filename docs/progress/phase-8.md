# Phase 8 handoff: tasks, notifications, admin and dashboards (M8 to M11)

Status on 2026-11-29, branch `s13-cases`. M5 to M11 are all uncommitted on this branch. Nothing is pushed.

## Built

- **Server:** modules `tasks`, `settings` and `dashboard`; the notification bell, delivery log and template editor in `notify`; the activity log viewer in `audit`; the `task-assigned` email.
- **Client:** Tasks page and case tab; the bell; admin pages for firm details, email templates, delivery and activity; a dashboard for each role.
- **Decisions:** "M8–M11 notes" in `docs/PLAN.md`.

## "Done when" lines (spec section 3)

Checked against the local app in headless Chrome with Mailpit, on a separate empty database (`casebridge_e2e`).

| Module | Result |
| --- | --- |
| M1 | Pass |
| M2 | Pass. Lighthouse was run later (see lighthouse.md): accessibility 100. |
| M3 to M11 | Pass |

## Fixed during the check

- Failed emails were retried twice, not three times.
- Only about three tasks fitted a 1280×800 screen; the rows are now compact.
- A link to a case on the intake page was too small to tap.

## Not checked or not built

- The S3 driver against a real bucket, and a real email provider.
- Urdu: strings and email templates are English only (templates can now be given Urdu text).
- "Clients can download their data" is not built.
- Windows server-test crash: unchanged (see `phase-4.md`).

## Playwright journeys (spec P8.1)

Five journeys in `e2e/` pass locally (five runs of each in a row without a failure) and are the `e2e` job in CI. **The CI job has never run:** nothing is pushed. See "End-to-end tests" in `docs/PLAN.md`.

## Next step

The security review (P8.2), then Lighthouse (P8.3).
