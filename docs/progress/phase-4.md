# Phase 4 handoff: intake and conflict check (M4)

Status on 2026-11-27, branch `s9-booking`. M3 (booking) and M4 are both uncommitted on this branch, at the owner's choice. Nothing is pushed.

## Built

- **Server:** modules `intakes` (with `matching/`), `clients` and `cases`; consultations gained `clientId`.
- **Team pages:** `/app/intakes`, a new-intake form filled from a consultation or enquiry, and the intake record with the check, the Lawyer's decision and Open case. "Start intake" buttons in the inbox and consultations.
- **Decisions:** "M4 notes" and the conflict-check design in `docs/PLAN.md`.

## Checked

- Name matching: exact, fuzzy, Urdu, cross-script and no-match cases.
- Open case is refused before a check, before a decision and after "Conflict found"; it opens once under simultaneous requests.
- A script drove the local app in headless Chrome: an existing client, a second intake naming them as opposing party, the warning, the block, the Lawyer's clearance, both invites and a client accepting one.

## Not checked or not built

- The matching lists were chosen by judgement. A lawyer who reads Urdu should try real-looking names and add missed spellings to `matching/words.ts`.
- Clients who existed before this system are not in it until entered; the check cannot find them.
- Walk-in clients need an enquiry or consultation first.
- No case list or case page yet (M5).

## Known issue: tests on Windows

- The server tests sometimes crash with exit `0xC0000409` and no message. The cause is unknown.
- **Limiting workers does not help.** Five runs each, taken in turn on battery: `--maxWorkers=4` crashed 5 times, the default 0 times (it crashed once in another run).
- `lib/time.ts` now imports `date-fns/format` instead of `date-fns`, which loaded about 300 files in each test file. This is faster; it is not shown to reduce crashes.
- On battery the development laptop ran about 6 times slower, and tests failed on their time limits. Check mains power first.
- **On mains power (same day):** client tests 140 of 140 and every other check passed. The server tests crashed in 21 of 29 runs; the other 8 passed all 502.
- **The import change is not the cause:** swapped between runs, the old import crashed 8 of 10 times and the new one 7 of 10.
- Crashed runs leave their database folders (`mongo-mem-*`) in the Windows temp folder: 41 folders, 8.4 GB, after two days.
- **Reusing workers does not help** (2026-11-28, mains power, 8 runs each, taken in turn): `--no-isolate` crashed 4 times, the default 5.
- **The crash is inside the test workers, not the main process:** with `--pool=forks` (6 runs) only a worker died each time, and the run carried on. 3 runs passed all 502; in the other 3 the dead workers were running `login.test.ts`, `invite.test.ts` or `route-access.test.ts`. It was slower (60 to 112 s), so the setting was not changed.
- The comment in `server/vitest.config.ts` and the note in `CLAUDE.md` saying worker threads are stable no longer hold.
- Not yet tried: reproducing it in a plain Node script (to tell this machine from the project's code), another Node version, or a Windows crash dump to name the crashing module.

## Next step

Slice 13: the case list with filters and access scoping (spec prompt P5).
