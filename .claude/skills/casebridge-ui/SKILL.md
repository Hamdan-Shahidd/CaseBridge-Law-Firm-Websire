---
name: casebridge-ui
description: UI conventions for the CaseBridge React client - colour tokens, type and spacing, shadcn/ui components, form patterns, loading, empty and error states, accessibility, translations and Urdu right-to-left layout. Use whenever creating or changing a page, component, form, table, style or user-facing string in client/, even a small visual tweak.
---

# CaseBridge UI conventions

Status: the full design system (palette, type scale, `/styleguide`) comes in slice 5. Until then the tokens are shadcn's neutral defaults. Whoever does slice 5 updates this file with the final values.

## Look

Calm and trustworthy, for a Pakistani law firm. No scales-of-justice, gavel or courthouse-column clichés.

## Colour

Use semantic tokens from `client/src/index.css`: `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-card`, `bg-primary`, `text-primary-foreground`, `border-border`, `text-destructive`.

No hex values or raw palette classes (`bg-slate-100`) in components. Tokens are what keep dark mode and the coming palette working. A new colour means a new token in `:root` and `.dark`.

## Type and spacing

| Use                   | Classes (provisional)           |
| --------------------- | ------------------------------- |
| Page title (one `h1`) | `text-3xl font-semibold`        |
| Section heading       | `text-xl font-semibold`         |
| Body                  | default                         |
| Supporting text       | `text-sm text-muted-foreground` |

Spacing uses Tailwind's scale, mostly with `flex` or `grid` and `gap-*`. Page content sits in `RootLayout`'s centred column with `px-4`.

The Geist font has no Urdu glyphs. Slice 5 picks an Urdu font.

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

Installed so far: alert, alert-dialog, badge, button, card, dialog, field, input, label, native-select, separator, spinner, table. Check `client/src/components/ui/`, then preview and add what is missing from `client/`:

```bash
npx shadcn add <name> --dry-run
npx shadcn add <name>
```

The dry run lists new packages and files it would overwrite. Keep an existing component unless you mean to replace it. `components.json` has `rtl: true`, so added components use direction-safe classes. Compose and restyle through props and `className`; avoid editing generated files without a reason.

Feature code goes in `client/src/features/<module>/{api,components,pages}`. Routes are in `app/routes.ts`; load each area's pages with the route `lazy` property so the first page stays small.

## Signed-in user and guards

- `useAuth()` (`features/auth/auth-context.ts`) gives `{ status: 'loading' | 'error' | 'anonymous' | 'authenticated', user }`.
- Protect an area with a guard route: `ClientArea`, `TeamArea` or `AdminArea` (`features/auth/components/RequireRole.tsx`), or `<RequireRole roles={...} />`. Visitors go to `/login?next=…`; other roles see the 403 page. This only shapes the UI: the API checks again.
- `homePathFor(role)` gives each role's landing page: `/portal` for clients, `/app` for the firm.
- Sign out with `useSignOut()`: it ends the server session, then does a full page load of `/login`. Don't replace it with in-app navigation (see the M1 notes in `docs/PLAN.md`).
- Files that export hooks or helpers must not also export components (hot reload breaks); put them in a `.ts` file.

## Data

- Fetch with TanStack Query through a hook in the feature's `api/` folder, as in `features/health/api/useHealth.ts`.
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

## Every data view has four states

1. Loading: a skeleton or a short status text.
2. Empty: say what would appear here and offer the next action.
3. Error: plain words and a "Try again" button.
4. Content. Long lists are paginated.

## Accessibility (WCAG 2.2 AA)

- Everything works by keyboard, with a visible focus ring. Keep the default focus styles.
- Text contrast at least 4.5:1.
- Use real `button`, `a`, `table` and heading elements, in heading order.
- Announce changing status with `role="status"` or `role="alert"`.
- Never show meaning by colour alone; overdue and rejected items also say so in text.
- Design for a 390px phone first, then wider. The client portal is mostly used on phones.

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

## Tests

Vitest and React Testing Library. Query by role and visible text. Mock the API with `server.use()` from `src/test/server.ts`; an unmocked request fails the test. Cover the error state as well as success.
