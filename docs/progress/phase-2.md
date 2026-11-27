# Phase 2 handoff: design system and public website

Status on 2026-11-27, branch `s5-design-system`. Phase 2 in `docs/SPEC.md` section 9 has two prompts: **P2.1 Design system** (done) and **P2.2 Public site and admin content** (not started). In `docs/PLAN.md` terms, slice 5 is done and slices 6, 7 and 8 are left.

## Branches

```text
main ── 34c21fe Scaffold (Phase 0)
          └─ m1-accounts ── 0a08882 Accounts, login and roles (M1)
                              └─ s5-design-system ── "WIP: phase 2" (this handoff)
```

Nothing is merged into `main` and nothing is pushed: the repository has no remote yet.

## Done (P2.1, slice 5)

- **Design tokens** for light and dark in `client/src/index.css`, with every value listed in `.claude/skills/casebridge-ui/tokens.md`.
- **Type:** Atkinson Hyperlegible Next for Latin text, Gulzar (Nastaliq) for Urdu, and a type scale as `type-*` classes.
- **Spacing and radius rules**, and new shadcn variants: status colours for buttons, badges and alerts, and corrected heights.
- **11 more shadcn components**, so every component in the `casebridge-ui` table is installed.
- **`/styleguide`**, showing every token, component, form state, table, dialog, and loading, empty and error state. Light/dark and right-to-left switches. Development builds only.
- **WCAG 2.2 AA contrast**, enforced by a test that reads the tokens from `index.css` and checks 23 pairings in both themes (46 checks).
- **Right-to-left fixes** found while building the styleguide (see Problems below).
- **Docs:** the `casebridge-ui` skill rewritten with the final rules; `docs/PLAN.md` has "Slice 5 notes"; `CLAUDE.md` mentions `/styleguide`.
- **Users page** now uses the new variants: Active is a green badge, Invited is turquoise, and the row Deactivate button uses soft red.

Checks at handoff: lint, type-check, build and the 4 AI-service tests pass. Tests: 134 server and 82 client, of which 49 are new (47 contrast, 2 styleguide). See the server test crash under Problems.

## Left

### Phase 2 (P2.2, slices 6–8)

- **Slice 6: public pages, read-only.**
  - Practice areas, the lawyer directory (filter by practice area and city) and lawyer profiles.
  - Legal updates (articles).
  - About, Contact, Disclaimer and Privacy pages.
  - SEO meta tags and schema.org `LegalService` JSON-LD.
  - Seed data: 3 practice areas, 4 made-up lawyers, 3 articles.
- **Slice 7:** Admin CRUD for practice areas, lawyer profiles and articles, with draft and published states.
- **Slice 8:** the contact form saving an enquiry, and a staff inbox to read them.
- **Phase 2 check from the spec:** an Admin can add a practice area or article without touching code, and Lighthouse accessibility scores 90+. Lighthouse can only be run once those pages exist.

### Smaller follow-ups

- **Server test crash on Windows.** The fix is unknown; see Problems.
- **Wider use of the new styles.** The M1 pages still use some raw text sizes (`text-3xl`, `text-xl`). Move them to the `type-*` classes when you next touch them.
- **Toasts.** The Users page shows success as an inline alert; it could use `toast.success()` now that the `Toaster` is mounted.
- **Urdu text review.** The styleguide's Urdu sample needs checking by a person who reads Urdu before any Urdu product copy is written.

## Decisions

### Look

- **Brief:** calm and trustworthy for a Pakistani law firm, without scales-of-justice clichés.
- **Palette:** taken from local material culture rather than corporate navy. Indus indigo comes from ajrak cloth and Multani blue pottery, on a cool marble white with ink text. Status colours: stamp-paper green, amber, madder red, and Multani turquoise for info.
- **Ruled out:** warm cream and gold.
- **One flourish:** `StampBand` (`client/src/components/brand/StampBand.tsx`), a guilloche band like the security border on Pakistani stamp paper, placed once under the site header. Nothing else is decorated; borders are used instead of shadows.

### Tokens

All values, light and dark, are in `.claude/skills/casebridge-ui/tokens.md`.

| Token | Light | Dark |
| --- | --- | --- |
| `primary` (Indus indigo) | `#283680` | `#a9b8ff` |
| `background` / `card` | `#f5f6f9` / `#ffffff` | `#0e1324` / `#151b31` |
| `foreground` / `muted-foreground` | `#141a2e` / `#4f5770` | `#e9ecf5` / `#a9b1c9` |
| `success` / `warning` / `info` / `destructive` | `#1e6a46` / `#8a4a00` / `#0e5f70` / `#b3261e` | `#7ed6a5` / `#f4bf6b` / `#7fd1e0` / `#ff8a80` |

- **Each status colour** has a `-muted` fill. Badges and alerts use strong text on that fill, with a border at 30%.
- **Field borders (`input`) and the focus ring (`ring`)** are dark enough for 3:1. The ring is drawn at 50%, so it had to be a very deep indigo (`#161d4c`).
- **Type:** Atkinson Hyperlegible Next was chosen because it keeps I/l/1 and O/0 apart in case numbers, CNIC numbers and dates. Gulzar only downloads its Arabic-script subset, and only when Urdu text appears (204 KB woff2).
- **Scale:** after Bringhurst: 48, 36, 24, 21, 18, 16, 14, 12 px, with `type-display` through `type-caption`. Urdu text gets a 1.6× line height through `--leading-factor`.
- **Shape:** radius base 8 px. Badges 4 px (square "stamps", not pills), controls 8 px, cards and dialogs 11 px. Button heights 28/32/36/44 px; fields 36 px.

### Components

- **Generated files edited** (each change marked `CaseBridge:`):
  - `button.tsx`: heights; solid `destructive` plus a new `destructive-soft`.
  - `badge.tsx`, `alert.tsx`: `success`, `warning`, `info` variants.
  - `input.tsx`, `native-select.tsx`, `select.tsx`: 36 px height.
  - `tabs.tsx`: inactive tab colour, for contrast.
  - `sonner.tsx`: `next-themes` removed.
- **Button rule:** solid `destructive` only for the final "yes" in an `alert-dialog`; `destructive-soft` for row actions that start something risky.
- **Badges for user status:** Active `success`, Invited `info`, Deactivated `outline`.
- **Added:** textarea, select, checkbox, radio-group, calendar (brings react-day-picker and date-fns), tabs, sheet, dropdown-menu, skeleton, empty, sonner.
- **Toasts:** the `Toaster` is in `RootLayout`. `next-themes` was uninstalled: toast colours come from the tokens.
- **Right to left:**
  - `Direction.Provider` in `Providers.tsx` follows `<html dir>` through `useDocumentDirection()`.
  - `FormField` makes email, phone, password and URL inputs `dir="ltr"`.
  - Latin data inside right-to-left text goes in `<bdi>`.
- **`/styleguide`:** a developer reference, in development builds or with `VITE_SHOW_STYLEGUIDE=true`. Because it never ships to users, its sample text is plain English outside i18next. That is the one documented exception.
- **Accessibility:** a "Skip to content" link in `RootLayout`, and reduced motion respected globally in `index.css`.

## Files changed

New:

- `client/src/components/brand/StampBand.tsx`
- `client/src/components/ui/{calendar,checkbox,dropdown-menu,empty,radio-group,select,sheet,skeleton,sonner,tabs,textarea}.tsx`
- `client/src/features/styleguide/pages/StyleguidePage.tsx`, `tokens.ts`, `__tests__/styleguide.test.tsx`
- `client/src/styles/contrast.ts`, `client/src/styles/__tests__/contrast.test.ts`
- `client/src/lib/document-direction.ts`
- `.claude/skills/casebridge-ui/tokens.md`
- `docs/progress/phase-2.md` (this file)

Changed:

- **Design system:** `client/src/index.css` (tokens, fonts, type scale), `client/src/components/ui/{alert,badge,button,input,native-select}.tsx`
- **App shell:**
  - `client/src/app/RootLayout.tsx`: stamp band, skip link, toaster.
  - `client/src/app/Providers.tsx`: direction provider.
  - `client/src/app/routes.ts`: `/styleguide`.
- **Forms and pages:** `client/src/components/form/FormField.tsx` (left-to-right inputs), `client/src/features/users/pages/UsersPage.tsx` (variants)
- **Tests:** `client/src/test/setup.ts` (5 s wait), `client/vitest.config.ts` (loads `index.css` for the contrast test)
- **Config:** `client/src/i18n/locales/en.json` (skip-link text), `client/src/vite-env.d.ts` and `client/.env.example` (`VITE_SHOW_STYLEGUIDE`)
- **Dependencies:** `client/package.json`, `package-lock.json`. Added the two fonts, sonner, react-day-picker and date-fns; removed Geist and next-themes.
- **Docs:** `.claude/skills/casebridge-ui/SKILL.md`, `docs/PLAN.md`, `CLAUDE.md`

## Problems and why

| What happened | Why | Outcome |
| --- | --- | --- |
| The contrast test failed on inactive tabs | shadcn draws them at 60% text opacity, too faint on the grey tab bar | Fixed: `text-muted-foreground` in `tabs.tsx` |
| The radio dot sat off-centre right-to-left | Radix reads direction from its own provider, which defaulted to left-to-right while the CSS `rtl:` classes followed the page | Fixed: `Direction.Provider` in `Providers.tsx` |
| The email field showed `@ayesha`, dates "Dec 2026 12" in right-to-left | Latin text gets reordered inside a right-to-left page | Fixed: left-to-right inputs in `FormField`; `<bdi>` for data |
| The contrast test read an empty stylesheet | Vitest skips CSS files, even with `?raw` | Fixed: `css.include` for `index.css` in `vitest.config.ts` |
| Lint rejected setting state inside an effect (styleguide theme switch) | React's `set-state-in-effect` rule | Fixed: the switch updates the page in its click handler |
| Client tests failed at random: a page "not found" within 1 s | Lazily loaded pages can take over a second to load on a busy machine | Fixed: Testing Library's wait raised to 5 s in `setup.ts` |
| Server tests crash at random before any test runs (Windows error `0xC0000409`) | Vitest's worker startup on this Windows machine (Node 24); not this phase's code. The in-memory MongoDB started cleanly 6 times out of 6 on its own | **Not fixed.** About 1 run in 5 crashes with default workers; re-running passes. A test with `--maxWorkers=2` passed 3 of 3 before it was stopped, so it is unproven. CI runs on Linux. |
| A misleading phone placeholder in the styleguide | It looked like a typed value | Removed |

## P2.2: public site and admin content (branch `s6-public-site`)

This replaces the "Left" section above for slices 6–8.

### Built

- **Server:** modules `practice-areas`, `lawyers`, `articles`, `enquiries`; `npm run seed:content`.
- **Public pages:** Home, About, Practice areas and one page each, Lawyers (filters by area and city) and profiles, Legal updates and articles, Contact, Disclaimer, Privacy.
- **Team pages:** `/app/enquiries`, `/app/articles`, `/app/admin/practice-areas`, `/app/admin/lawyers`.
- **Decisions:** "Slices 6–8 notes" in `docs/PLAN.md`.

### Checked

- 14 public addresses in headless Chrome at 390 px and 1280 px from seed data: no horizontal scrolling, console errors, unnamed controls or low-contrast text, and no skipped heading levels.
- Fixed from those screenshots: the phone header wrapped onto two rows; "Sign in" came before the site links; list pages skipped from `h1` to `h3`; some links were under 24 px tall.

### Not checked

- **Lighthouse** (accessibility 90+, mobile performance 80+): not installed, so not run. M2 is not "done" until it passes.
- **The team pages in a real browser:** covered by component and API tests only.
- The `webapp-testing` skill named in the prompt was not available; screenshots used a one-off script outside the repository.

## Exact next step

1. Run Lighthouse against a production build (`npm run build`, then `npm run preview -w @casebridge/client` with the API running).
2. Sign in as an Admin and try adding a practice area and an article.
3. Commit, then start slice 9 (availability and the slot picker).
