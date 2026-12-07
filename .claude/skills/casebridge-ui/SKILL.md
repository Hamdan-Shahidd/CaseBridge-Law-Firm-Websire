---
name: casebridge-ui
description: UI conventions for the CaseBridge React client - colour tokens, type and spacing, shadcn/ui components, form patterns, loading, empty and error states, accessibility, translations and Urdu right-to-left layout. Use whenever creating or changing a page, component, form, table, style or user-facing string in client/, even a small visual tweak.
---

# CaseBridge UI conventions

The live reference is `/styleguide` (development builds, or `VITE_SHOW_STYLEGUIDE=true`): every token, component and state, in light, dark and right to left. Check new UI against it.

## Look

An editorial look for a Pakistani law firm, still easy to read on a cheap phone: navy, gold and cream; Fraunces headings over Inter; light sections alternate with full-width dark ones; borders rather than shadows. The type and the bridge motifs come from the CaseBridge Brand Guidelines v1.0; the colours were changed on 2026-12-05 (see `docs/PLAN.md`).

The brand's signature pieces live in `client/src/components/brand/`. Reuse them rather than adding new decoration:

- `Emblem`: the shield and bridge. `draw` strokes it in.
- `BridgeLine`: the deck and piers under section heads and page headers. It draws when its `useReveal` parent shows, or at once inside `.draw-now`.
- `Seal`: the turning ring of words in the home hero.
- `lattice` (utility): the faint 14px grid on dark bands.
- The hero photograph is `client/public/images/hero-islamabad.webp`; its sky is continued by `.hero-dawn` in `index.css`. The story of a matter is `features/public/components/home/Journey.tsx` with its three.js stage in `home/story/stage.ts`: load three.js only by dynamic import, and keep a plain fallback for reduced motion and missing WebGL.
- `ReachingBridge`: two halves of a Mughal-arched bridge reaching for each other (footer).
- `ThemeToggle`: light and dark. The choice is stored by `src/lib/theme.ts` and applied before first paint by a script in `index.html`; until someone chooses, the device decides.

Public page parts are in `features/public/components/`: `PublicHeader` (the dark band that opens every inner public page, in place of `PageHeader`), `SectionHead`, `SiteFooter` and the `home/` sections. Signed-in pages keep `PageHeader`.

## Colour

Tokens live in `client/src/index.css` (`:root` and `.dark`); every final value, light and dark, is listed in [tokens.md](tokens.md). Use their classes only; no hex values or Tailwind palette classes (`bg-slate-100`).

- `background` (White, `#e8e7e6`) for the page; `card` for cards and dialogs.
- `foreground` (ink) for text; `muted-foreground` (warm grey on light, sand on dark) for supporting text and labels.
- `primary` (navy `#14284b`; gold `#d2ae68` on dark) for the one main action and links; `secondary` and `muted` are cream, `accent` a pale blue. `Button variant="gold"` (`bg-metal`, `text-metal-foreground`) for a call to action over pictures, as in the hero.
- `success`, `warning`, `info`, `destructive`: green, amber, blue and red status text, each on its `-muted` fill, always with words beside the colour.
- `signal` (Signal Rust): the only accent, and only for a moved hearing, an overdue item or a deadline. Use `<Badge variant="signal">` or `text-signal`; nothing else may be rust.
- `metal` for bridge lines and emblem strokes; `border` for dividers, `input` for field borders, `ring` for focus.
- Add `dark` to a section to give it the dark tokens (the header, hero and footer do); add `ink` as well for Ink Black.

A new colour means a token in both `:root` and `.dark`, registered in `@theme`, plus its pairings in `src/styles/contrast.ts`. The contrast test fails the build below WCAG 2.2 AA (4.5:1 text, 3:1 field borders and focus ring).

## Type and spacing

Fraunces speaks (headings), Inter works (everything tapped, typed or read in a flow). Under `lang="ur"` the body switches to Noto Naskh Arabic and display headings to Noto Nastaliq Urdu, with taller lines. No other family.

| Use                          | Class             | Font     |
| ---------------------------- | ----------------- | -------- |
| Home hero only               | `type-display`    | Fraunces |
| Page title, one `h1`         | `type-title`      | Fraunces |
| Section (`h2`)               | `type-heading`    | Fraunces |
| Group or list item (`h3`)    | `type-subheading` | Fraunces |
| Summary sentence             | `type-lead`       | Inter    |
| Running text, fields         | `type-body`       | Inter    |
| Supporting text, table cells | `type-small`      | Inter    |
| Timestamps, fine print       | `type-caption`    | Inter    |
| Kickers and section labels   | `type-label`      | Inter    |
| The firm name                | `type-wordmark`   | Fraunces |
| An Urdu word beside a title  | `type-nastaliq`   | Nastaliq |

Sizes are in [tokens.md](tokens.md). Add `type-figures` where numbers line up. Sentence case for headings, buttons and text; caps only through `type-label` and `type-wordmark`. Italic Fraunces is for numerals and the tagline. Text columns stay within `max-w-prose`.

Spacing is the 4px grid: `gap-2`–`gap-4` inside a component, `gap-6` between groups, `gap-10`–`gap-14` between page sections. Public pages sit in a `max-w-6xl` column (the home page is full-bleed), signed-in pages in `max-w-5xl`, both with `px-4 sm:px-6`. Corners are nearly square (`--radius` 0.2rem).

## Motion

Purposeful and quiet: things rise, fade and draw; nothing bounces or loops for attention except the slow marquee and the hero seal. Helpers are in `client/src/lib/motion.ts`:

- `useReveal()`: spread on a section; it switches `data-reveal` from `hidden` to `shown` the first time it scrolls into view. Children with `data-stagger` (and a `--i` index) rise in turn; `data-draw` children draw.
- `animate-rise` and `animate-line-in` with `--i` and `--delay` for things that move on load. Wait `introDelay()` before the first motion on a page, so it does not play under the intro screen.
- `useScrolled()` for the header that tightens.
- The intro screen is static HTML in `client/index.html`; `finishIntro()` lifts it. It plays once a visit and never with reduced motion.

Every new animation needs a `prefers-reduced-motion` rule in `index.css` that shows its end state. Content is never hidden from someone who cannot see the motion.

Whole-card links: make the title the `<Link>`, with `after:absolute after:inset-0` and `relative` on the card, so the card is clickable but the link's name is only the title.

## Components

Use the shadcn component for the job instead of building your own:

| Need                                    | Component                                            |
| --------------------------------------- | ---------------------------------------------------- |
| Actions                                 | `button`                                             |
| Grouped content                         | `card`                                               |
| Form layout, labels and errors          | `field`                                              |
| Text entry                              | `input`, `textarea`                                  |
| Choosing a value                        | `native-select` on mobile-heavy forms, else `select` |
| Yes/no, one of a few                    | `checkbox`, `radio-group`                            |
| Dates                                   | `calendar`                                           |
| Lists of cases, tasks, logs             | `table`                                              |
| Sections of one record                  | `tabs`                                               |
| Status labels                           | `badge` (with text, never colour alone)              |
| Short task over the page                | `dialog`; `sheet` for side panels and mobile menus   |
| Confirming a deactivation or other risk | `alert-dialog`                                       |
| Row actions                             | `dropdown-menu`                                      |
| Loading                                 | `skeleton`; `spinner` inside a busy button           |
| Nothing to show                         | `empty`                                              |
| Error or notice in the page             | `alert`                                              |
| Brief "saved" message                   | `sonner`                                             |

All of these are installed. Check `client/src/components/ui/`, then preview and add what is missing from `client/`:

```bash
npx shadcn add <name> --dry-run
npx shadcn add <name>
```

The dry run lists new packages and files it would overwrite. Keep an existing component unless you mean to replace it. `components.json` has `rtl: true`, so added components use direction-safe classes. Compose and restyle through props and `className`. CaseBridge has edited some generated files (each change is marked `CaseBridge:`): keep those edits if you re-add a component.

Variants:

- `Button`: `default` for the one main action; `secondary`, `outline`, `ghost`, `link`; `destructive-soft` for a risky row action; solid `destructive` only for the final "yes" in an `alert-dialog`. Sizes are 28–44px; use `size="lg"` (44px) for the main action on phones.
- `Badge` and `Alert`: `success`, `warning`, `info`, `destructive`, plus `secondary`/`outline` for neutral states. `Badge` also has `signal`, for overdue items and moved hearings only. Users: Active `success`, Invited `info`, Deactivated `outline`.
- Toasts: `toast.success('…')` from `sonner`; the `<Toaster />` is in `RootLayout`.

Feature code goes in `client/src/features/<module>/{api,components,pages}`. Routes are in `app/routes.ts`; load each area's pages with the route `lazy` property so the first page stays small.

## Signed-in user and guards

- `useAuth()` (`features/auth/auth-context.ts`) gives `{ status: 'loading' | 'error' | 'anonymous' | 'authenticated', user }`.
- Protect an area with a guard route: `ClientArea`, `TeamArea` or `AdminArea` (`features/auth/components/RequireRole.tsx`), or `<RequireRole roles={...} />`. Visitors go to `/login?next=…`; other roles see the 403 page. This only shapes the UI: the API checks again.
- `homePathFor(role)` gives each role's landing page: `/portal` for clients, `/app` for the firm.
- Sign out with `useSignOut()`: it ends the server session, then does a full page load of `/login`. Don't replace it with in-app navigation (see the M1 notes in `docs/PLAN.md`).
- Files that export hooks or helpers must not also export components (hot reload breaks); put them in a `.ts` file.

## Data

- Fetch with TanStack Query through a hook in the feature's `api/` folder, as in `features/public/api/content.ts`.
- Call the API with `apiGet`, `apiPost` and `apiPatch` from `lib/api.ts` and a schema from `@casebridge/shared`. An expired session is renewed and the request retried automatically.
- After a change, invalidate the affected queries.

## Forms

- React Hook Form with `zodResolver` and the shared schema, so the browser and API agree.
- Every input has a visible label. A placeholder is not a label.
- Use `FormField` (`components/form/FormField.tsx`) for text inputs: it links the label, description and error and sets `aria-invalid`. Schema messages are translation keys; `useErrorText()` turns them into text.
- Disable the submit button while sending, and keep what the user typed if it fails.
- Show API errors with `ApiErrorAlert`, or beside the field with `applyApiFieldErrors()` (`components/form/errors.ts`). Add new API error codes to `errors.ts` and `en.json`.
- In `<form onSubmit>`, wrap the handler as `(event) => void onSubmit(event)`.
- Name fields take `dir="auto"` so Urdu and Roman names both display correctly.

## Shared pieces for pages

- `QueryState` (`components/data/`) draws the loading, error, empty and content states of a query; `Pagination` sits beside it.
- `PageHeader` (`components/content/`) is the page's `h1` and summary; `Prose` renders staff-written plain text.
- Every page calls `usePageMeta` (`lib/seo.ts`), with `noIndex` for signed-in and not-found pages.
- `TextareaField` is the multi-line partner of `FormField`. Dates go through `lib/dates.ts`.
- Firm facts come from `config/firm.ts`; never type them into a page.

## Every data view has four states

1. Loading: a skeleton or a short status text.
2. Empty: say what would appear here and offer the next action.
3. Error: plain words and a "Try again" button.
4. Content. Long lists are paginated.

## Accessibility (WCAG 2.2 AA)

- Keyboard for everything, with the visible focus ring; `RootLayout` has a "Skip to content" link.
- Contrast is enforced by `src/styles/__tests__/contrast.test.ts`; never lower it with opacity on text.
- Real `button`, `a`, `table` and headings, in order. Announce changes with `role="status"`/`"alert"`.
- Never show meaning by colour alone. Design for a 390px phone first; the portal is mostly used on phones.

## Words and languages

- No literal strings in components. Add a key to `i18n/locales/en.json` and use `t()`; a missing key is a type error.
- Add every new key to `i18n/locales/ur.json` too: a test fails if the keys or `{{placeholders}}` differ. The switch is `LanguageToggle`; change language only through `setLanguage()` in `i18n/language.ts`.
- Do not build sentences from pieces; use interpolation, because Urdu word order differs.
- Public copy also follows the `legal-content-rules` skill. The "not legal advice" disclaimer stays on every page.
- Show dates and times in Asia/Karachi.

## Right to left

| Use                      | Not                       |
| ------------------------ | ------------------------- |
| `ms-*`, `me-*`           | `ml-*`, `mr-*`            |
| `ps-*`, `pe-*`           | `pl-*`, `pr-*`            |
| `start-*`, `end-*`       | `left-*`, `right-*`       |
| `text-start`, `text-end` | `text-left`, `text-right` |
| `border-s`, `border-e`   | `border-l`, `border-r`    |

Mirror directional icons such as arrows with `rtl:rotate-180`.

- Radix parts (menus, radios, selects) take direction from `<Direction.Provider>` in `Providers.tsx`, which follows `<html dir>`. Never set `dir` on a component to fix layout.
- Latin data inside Urdu text (case numbers, CNIC, dates, emails) goes in `<bdi>`. `FormField` makes email, phone and password inputs `dir="ltr"` itself.
- `/styleguide` has a right-to-left switch for checking layout.

## Tests

Vitest and React Testing Library. Query by role and visible text. Mock the API with `server.use()` from `src/test/server.ts`; an unmocked request fails the test. Cover the error state as well as success.
