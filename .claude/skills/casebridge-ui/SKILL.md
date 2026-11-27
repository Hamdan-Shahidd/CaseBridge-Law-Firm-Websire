---
name: casebridge-ui
description: UI conventions for the CaseBridge React client - colour tokens, type and spacing, shadcn/ui components, form patterns, loading, empty and error states, accessibility, translations and Urdu right-to-left layout. Use whenever creating or changing a page, component, form, table, style or user-facing string in client/, even a small visual tweak.
---

# CaseBridge UI conventions

The live reference is `/styleguide` (development builds, or `VITE_SHOW_STYLEGUIDE=true`): every token, component and state, in light, dark and right to left. Check new UI against it.

## Look

Calm, plain and easy to read on a cheap phone, for a Pakistani law firm. Indus indigo on marble white; borders rather than shadows; no scales, gavels, columns, gold or warm cream. The one flourish is `<StampBand />` (a stamp-paper guilloche) under the site header; add no other decoration.

## Colour

Tokens live in `client/src/index.css` (`:root` and `.dark`); every final value, light and dark, is listed in [tokens.md](tokens.md). Use their classes only; no hex values or Tailwind palette classes (`bg-slate-100`).

- `background` (marble) for the page; `card` (white) for cards, the header and dialogs.
- `foreground` (ink) for text; `muted-foreground` for supporting text.
- `primary` (Indus indigo, `#283680`) for actions and links; `secondary`, `accent`, `muted` are indigo tints.
- `success`, `warning`, `info`, `destructive`: status text, each on its `-muted` fill.
- `border` for dividers, `input` for field borders, `ring` for focus.

A new colour means a token in both `:root` and `.dark`, registered in `@theme`, plus its pairings in `src/styles/contrast.ts`. The contrast test fails the build below WCAG 2.2 AA (4.5:1 text, 3:1 field borders and focus ring).

## Type and spacing

One family, Atkinson Hyperlegible Next (it keeps I/l/1 and O/0 apart in case and CNIC numbers). Urdu uses Gulzar (Nastaliq) automatically, with 1.6x line height, for a page or any element with `lang="ur"`.

| Use                          | Class             | Size / line      |
| ---------------------------- | ----------------- | ---------------- |
| Public page hero only        | `type-display`    | 48/56 (36 phone) |
| Page title, one `h1`         | `type-title`      | 36/44 (28 phone) |
| Section (`h2`)               | `type-heading`    | 24/32            |
| Group in a section (`h3`)    | `type-subheading` | 21/28            |
| Summary sentence             | `type-lead`       | 18/28            |
| Running text, fields         | `type-body`       | 16/24            |
| Supporting text, table cells | `type-small`      | 14/20            |
| Timestamps, fine print       | `type-caption`    | 12/16            |

Add `type-figures` where numbers line up. Sentence case everywhere; no all-caps labels. Text columns stay within `max-w-prose`.

Spacing is the 4px grid: `gap-2`–`gap-4` inside a component, `gap-6` between groups, `gap-10`–`gap-14` between page sections. Pages sit in `RootLayout`'s `max-w-5xl` column with `px-4 sm:px-6`. Radii grow with size: badges `rounded-sm`, controls `rounded-lg`, cards and dialogs `rounded-xl`.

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
- `Badge` and `Alert`: `success`, `warning`, `info`, `destructive`, plus `secondary`/`outline` for neutral states. Users: Active `success`, Invited `info`, Deactivated `outline`.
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
