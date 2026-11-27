# CaseBridge design tokens (final, phase 2)

Copied from `client/src/index.css` on 2026-11-27. If they ever differ, `index.css` is right: update this file to match.

Use the classes (`bg-primary`, `text-muted-foreground`, `border-input`…), never these hex values in components. Every text and border pairing is checked against WCAG 2.2 AA by `client/src/styles/__tests__/contrast.test.ts`.

## Colour

| Token                    | Light     | Dark      | Use                                         |
| ------------------------ | --------- | --------- | ------------------------------------------- |
| `background`             | `#f5f6f9` | `#0e1324` | Page (marble white / indigo night)          |
| `foreground`             | `#141a2e` | `#e9ecf5` | Body text (ink)                             |
| `card`                   | `#ffffff` | `#151b31` | Cards, header, footer                       |
| `card-foreground`        | `#141a2e` | `#e9ecf5` | Text on cards                               |
| `popover`                | `#ffffff` | `#151b31` | Dialogs, menus, toasts                      |
| `popover-foreground`     | `#141a2e` | `#e9ecf5` | Text in them                                |
| `primary`                | `#283680` | `#a9b8ff` | Indus indigo: main buttons, links           |
| `primary-foreground`     | `#ffffff` | `#0e1534` | Text on primary                             |
| `secondary`              | `#e4e8f6` | `#232b4d` | Quiet buttons, pressed toggles              |
| `secondary-foreground`   | `#1f2a66` | `#dce2ff` | Text on secondary                           |
| `muted`                  | `#ebedf3` | `#1c2340` | Panels, tab bar, skeletons                  |
| `muted-foreground`       | `#4f5770` | `#a9b1c9` | Supporting text, inactive tabs              |
| `accent`                 | `#eceff9` | `#212949` | Hovered menu items                          |
| `accent-foreground`      | `#1c255a` | `#e3e8ff` | Text on accent                              |
| `destructive`            | `#b3261e` | `#ff8a80` | Madder red: errors, solid "yes, deactivate" |
| `destructive-foreground` | `#ffffff` | `#2a0806` | Text on solid destructive                   |
| `destructive-muted`      | `#fbe9e7` | `#2e1210` | Error alert and badge fill                  |
| `success`                | `#1e6a46` | `#7ed6a5` | Stamp-paper green: success text             |
| `success-muted`          | `#e2f1e9` | `#11281d` | Success alert and badge fill                |
| `warning`                | `#8a4a00` | `#f4bf6b` | Amber: warning text                         |
| `warning-muted`          | `#fbeed6` | `#2b1f0b` | Warning alert and badge fill                |
| `info`                   | `#0e5f70` | `#7fd1e0` | Multani turquoise: info text                |
| `info-muted`             | `#ddeff3` | `#0d2730` | Info alert and badge fill                   |
| `stamp`                  | `#283680` | `#a9b8ff` | The `StampBand` guilloche                   |
| `border`                 | `#d8dce6` | `#2a3256` | Dividers (decorative)                       |
| `input`                  | `#7e859c` | `#6e7799` | Field borders (3:1 required)                |
| `ring`                   | `#161d4c` | `#c9d2ff` | Focus ring, drawn at 50% (3:1 required)     |

`chart-1` to `chart-5` follow primary, info, success, warning and destructive; the `sidebar-*` tokens mirror card, primary and accent.

## Type

- Latin: `'Atkinson Hyperlegible Next Variable'` (`@fontsource-variable/atkinson-hyperlegible-next`).
- Urdu: `'Gulzar'` Nastaliq (`@fontsource/gulzar/arabic-400.css`, Arabic-script subset only). Used first under `:lang(ur)`, where `--leading-factor` is 1.6.
- Scale (size / line height, px): display 48/56 (36/44 phone), title 36/44 (28/36 phone), heading 24/32, subheading 21/28, lead 18/28, body 16/24, small 14/20, caption 12/16. Classes `type-*`; `type-figures` for tabular numbers.

## Shape and space

- `--radius: 0.5rem`. `rounded-sm` 4px (badges), `rounded-md` 6px, `rounded-lg` 8px (buttons, fields), `rounded-xl` 11px (cards, dialogs).
- Heights: button xs 28, sm 32, default 36, lg 44 (main action on phones); fields 36.
- 4px spacing grid; page column `max-w-5xl` with `px-4 sm:px-6`; text in `max-w-prose`.
