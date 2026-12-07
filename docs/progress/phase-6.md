# Phase 6 handoff: hearings and the calendar (M6)

Status on 2026-11-28, branch `s13-cases`. M5 and M6 are both uncommitted on this branch. Nothing is pushed.

## Built

- **Server:** module `hearings` (changes, history, calendar, reminders), `notifier.queue` and `flush`, `lib/calendar.ts`, five email templates, upcoming hearings on the case and in `/portal`.
- **Team pages:** `/app/calendar` with day, week and month views filtered by lawyer and court; a Hearings tab on each case; the reschedule, outcome, edit and cancel forms; the next hearing on the overview.
- **Decisions:** "M6 notes" in `docs/PLAN.md`.

## Checked

- A script drove the local app in headless Chrome with Mailpit: a new hearing, the three views, the court filter, opening an entry from the keyboard, a move refused without a reason and then made, a cancellation, the timeline, and a reminder sent by the running server's five-minute job. Change emails arrived in under a second, once each, without reasons.
- Layout at 390 px and 1280 px, and calendar text contrast in light and dark.

## Not checked or not built

- Delivery time was measured with Mailpit on this computer. A real email provider adds its own delay.
- The calendar files have not been opened in Google Calendar or Outlook.
- Urdu: the calendar has no Urdu locale file; the email templates are English only (G5).
- The lawyer filter was not driven in the browser run (it signed in as a Lawyer); server and client tests cover it.
- The client portal shows no hearings on screen yet (M7); only the API.
- Windows server-test crash: unchanged (see `phase-4.md`).

## Next step

Slice 18 (M7): the client portal screens.
