# CaseBridge design tokens

Copied from `client/src/index.css` on 2026-12-05. If they ever differ, `index.css` is right: update this file to match.

Use the classes (`bg-primary`, `text-muted-foreground`, `border-input`…), never these hex values in components. Every text and border pairing is checked against WCAG 2.2 AA by `client/src/styles/__tests__/contrast.test.ts`.

## Colour

The palette i## Colour

Navy, gold and cream (2026-12-05). Two rules:

- Status colours always come with words: never show meaning by colour alone.
- Signal Rust is for hearing-date changes and deadlines only.

| Token                    | Light                  | Dark (`.dark`)         | Use                                           |
| ------------------------ | ---------------------- | ---------------------- | --------------------------------------------- |
| `background`             | `#f6f2ea`              | `#0b1322`              | Page: cream / navy-black                      |
| `foreground`             | `#16213a`              | `#ede6d8`              | Body text                                     |
| `card`, `popover`        | `#fdfbf6`              | `#111c30`              | Cards, dialogs, menus                         |
| `primary`                | `#14284b`              | `#d2ae68`              | Navy / gold: the main action, links           |
| `primary-foreground`     | `#fbf8f1`              | `#0b1322`              | Text on primary                               |
| `secondary`              | `#ece5d6`              | `#1c2940`              | Cream: quiet buttons                          |
| `muted`                  | `#efe9dd`              | `#111c30`              | Panels, tab bar, skeletons                    |
| `muted-foreground`       | `#575345`              | `#b2a78f`              | Supporting text, labels                       |
| `accent`                 | `#e7ecf4`              | `#1c2940`              | Hovered menu items (pale blue)                |
| `destructive` / `-muted` | `#9a2f22` on `#f6e4df` | `#f0a495` on `#3b1d18` | Errors, solid "yes, deactivate"               |
| `success` / `-muted`     | `#1f5a3c` on `#e2eee5` | `#9fd0b0` on `#16301f` | Done, active                                  |
| `warning` / `-muted`     | `#7a5617` on `#f4ead2` | `#e2bf74` on `#2c2412` | Needs attention                               |
| `info` / `-muted`        | `#23476b` on `#e3ebf3` | `#a9c4e4` on `#172434` | Neutral notice                                |
| `signal` / `-muted`      | `#8f4423` on `#fdfbf6` | `#d0663a` on `#0b1322` | Moved hearings, overdue items, deadlines only |
| `metal`                  | `#8c6a2f`              | `#d2ae68`              | Gold: lines, emblem strokes, gold buttons     |
| `border`                 | `#ddd4c2`              | `#26344d`              | Dividers (decorative)                         |
| `input`                  | `#77705f`              | `#8d97a8`              | Field borders (3:1 required)                  |
| `ring`                   | `#0b1a33`              | `#ede6d8`              | Focus ring, drawn at 50% (3:1 required)       |

- `.ink` (the footer) deepens a `.dark` field: background `#070d18`, card and muted `#0b1322`.
- `.dark` works on any element, not only `<html>`: the journey, office band and footer are dark sections on a light page. The whole app switches with the theme toggle.
- `metal-foreground` (`#fffaf0` light, `#0b1322` dark) is the text on gold buttons.
- The hero drawing's national flag keeps the flag's own colours in both themes.

e: Fraunces speaks, Inter works, Nastaliq honours, Naskh informs. No other family.

- Display and headings: `'Fraunces Variable'` (opsz axis, roman and italic). Weight 380 to 560; display uses `opsz` 144.
- Interface and running text: `'Inter Variable'`.
- Urdu body: `'Noto Naskh Arabic Variable'`. Urdu display: `'Noto Nastaliq Urdu'` (Arabic-script subset only).
- Under `:lang(ur)` the body becomes Naskh with `--leading-factor` 1.3, and display headings Nastaliq with `--display-leading` 1.85.
- The two first fonts (Inter latin, Fraunces latin) are preloaded by the `preloadFonts()` plugin in `client/vite.config.ts`; the build fails if either file name changes.

| Class             | Font     | Size (phone → desktop) | Use                                        |
| ----------------- | -------- | ---------------------- | ------------------------------------------ |
| `type-display`    | Fraunces | 40 → 64 → 76           | Home hero only                             |
| `type-title`      | Fraunces | 34 → 48                | Page title, one `h1`; dark-band headings   |
| `type-heading`    | Fraunces | 26 → 34                | Section `h2`                               |
| `type-subheading` | Fraunces | 18 → 20                | Group or list item `h3`                    |
| `type-lead`       | Inter    | 18                     | Summary sentence                           |
| `type-body`       | Inter    | 16                     | Running text, fields                       |
| `type-small`      | Inter    | 14                     | Supporting text, table cells               |
| `type-caption`    | Inter    | 12.5                   | Timestamps, fine print                     |
| `type-label`      | Inter    | 11.5, caps, +0.2em     | Kickers, section labels, table heads       |
| `type-wordmark`   | Fraunces | caps, +0.14em          | The firm name in the header and footer     |
| `type-nastaliq`   | Nastaliq | line height 2.2        | Urdu display words beside English headings |
| `type-figures`    | —        | —                      | Tabular numbers                            |

## Shape and space

- `--radius: 0.2rem`: engraved, not rounded. Controls about 3px, cards about 4px.
- No shadows on the emblem or cards; borders and fields do the separating.
- 4px spacing grid. Public pages use a `max-w-6xl` column, signed-in pages `max-w-5xl`, both `px-4 sm:px-6`. The home page is full-bleed; `bleed` breaks a band out of the column.

## Motion

- Easing: `--ease-bridge` (`cubic-bezier(0.22, 1, 0.36, 1)`), as `ease-[var(--ease-bridge)]`.
- Keyframes in `index.css`: `cb-rise`, `cb-fade`, `cb-line-in`, `cb-draw` (and `-rtl`), `cb-pier`, `cb-stroke`, `cb-turn`, `cb-marquee`, `cb-progress`.
- Every animation has a `prefers-reduced-motion` override that shows the end state at once.
