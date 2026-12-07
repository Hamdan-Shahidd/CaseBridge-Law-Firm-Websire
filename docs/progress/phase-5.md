# Phase 5 handoff: cases, timeline, documents (M5)

Status on 2026-11-28, branch `s13-cases`, uncommitted. Nothing is pushed.

## Built

- **Server:** case list, filters, search, detail, changes, assignment, deactivation; timeline and notes; documents with versions, visibility and 60-second download links; `lib/storage` (local and S3); two `/portal` case routes.
- **Team pages:** `/app/cases` and `/app/cases/:id` with Overview, Timeline, Documents, Notes and a placeholder Tasks tab.
- **Decisions:** "M5 notes" in `docs/PLAN.md`.

## Checked

- Server tests for access on every case route, the portal never returning notes, uploads, versions and links.
- A script drove the local app in headless Chrome: a Lawyer's list and a refused case, a note, a timeline entry, uploads with a new version, sharing, a browser download, then the client through the portal API, with an expired and a changed link refused. Pages were checked at 390 px and 1280 px.

## Not checked or not built

- The S3 driver has never talked to a real Backblaze B2 bucket. Only the signed link is unit-tested.
- Files are not scanned for viruses.
- The client portal has no case screens yet (M7); only the API.
- A Staff or Admin could not be driven in the browser run; their controls are covered by client tests.
- Windows server-test crash: unchanged (see `phase-4.md`). `--pool=forks` lets a run finish; rerun until every file reports.

## Next step

Slice 16: hearings, `notifier.queue` and `flush`, `lib/calendar.ts` (spec prompt P5.3, in the approved M5 and M6 plan).
