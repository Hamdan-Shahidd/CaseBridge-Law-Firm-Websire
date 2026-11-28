# Phase 3 handoff: consultation booking (M3)

Status on 2026-11-27, branch `s9-booking`, built from the commit "Add public website, content admin and enquiries (M2)". Nothing is pushed.

## Built

- **Server:** modules `availability` and `bookings`, `lib/time.ts`, `jobs/`, email attachments and `.ics` files, six email templates.
- **Visitors:** the `/book` wizard (lawyer, date and time, details, confirm) with a 10-minute countdown, and the manage page behind the emailed link.
- **Team:** `/app/availability` and `/app/consultations`; clients see their history in `/portal`.
- **Decisions:** "M3 notes" in `docs/PLAN.md`.

## Checked

- 20 simultaneous holds on one slot give exactly 1 booking, and 20 simultaneous reschedules into one slot give exactly 1 move.
- A script drove the local app in headless Chrome at 390 px and 1280 px: booking, a two-visitor clash, hold expiry, reschedule, the reminder through the job address, cancel, saving working hours and the team list, with the emails and calendar files read from Mailpit.

## Not checked

- The `webapp-testing` skill was not available; the browser script lives outside the repository. Playwright journeys are still due in P8.1.
- Calendar files were read as text, not opened in Gmail, Outlook or a phone calendar.
- Reminders on a sleeping free host: nothing is deployed, and no external scheduler is set up.
- Lighthouse (still due for M2).

## Known issue

- The server tests sometimes crash on Windows before running (exit `0xC0000409`), more often now there are more files. Running them again passes. CI runs on Linux.

## Next step

Slice 12: intake from a consultation or enquiry, the conflict check and the Lawyer's decision (spec prompt P4).
