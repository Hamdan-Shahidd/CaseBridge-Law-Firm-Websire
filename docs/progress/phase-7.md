# Phase 7 handoff: client portal (M7)

Status on 2026-11-29, branch `s13-cases`. M5, M6 and M7 are all uncommitted on this branch. Nothing is pushed.

## Built

- **Server:** modules `checklists` and `messages`; `documents.receive` for client uploads; the portal list now gives each case's next hearing, checklist counts and unread messages; three email templates; `MESSAGE_RATE_LIMIT_MAX`.
- **Client portal:** My cases, the case page with the next-hearing card, the checklist with upload progress and rejection reasons, messages with attachments, shared documents, consultation history.
- **Team pages:** Checklist and Messages tabs on each case.
- **Decisions:** "M7 notes" in `docs/PLAN.md`.

## Checked

- A script drove the local app in headless Chrome at 390 px with Mailpit, with a made-up client: invite, sign-in, a three-item checklist (a wrong file, a failed request, progress and cancel, one item sent back and sent again), all three accepted by a lawyer in a second browser, a shared download, messages both ways with an attachment, and a long thread. Layout was also checked at 1280 px.
- Fixed from the screenshots: heading order on both checklists; "Replace the file" looking like a to-do; no word that nothing more was needed; toasts covering the next button; "Dashboard" wrapping the phone header; no case number near the title; a long thread not opening at the latest message; an upload that could sit at 0% for ever.

## Not checked or not built

- No real phone: headless Chrome with a phone-sized screen. The camera and file chooser of Android and iOS were not tried.
- The S3 driver against a real bucket, and a real email provider.
- Downloading a message attachment was covered by server tests, not in the browser run.
- Urdu: strings are English only, email templates too (G5).
- "Clients can download their data" is not built.
- The `webapp-testing` skill named in the prompt was not available; the browser script lives outside the repository.
- Windows server-test crash: unchanged (see `phase-4.md`).

## Next step

Slice 21 (M8): tasks.
