# Lighthouse (spec P8.3)

On 2026-11-29, branch `s13-cases`. Lighthouse 13.6.0 with its mobile defaults (simulated slow 4G, CPU 4× slower), headless Chrome, against a production build served by `vite preview` on the same computer, with made-up data. Three runs per page; the middle performance score is shown. Targets: accessibility 90+, mobile performance 80+.

| Page | Performance | Accessibility | Layout shift | Largest paint |
| --- | --- | --- | --- | --- |
| Home `/` | 85 → **98** | 100 | 0.194 → 0.000 | 0.9 s |
| Lawyers `/lawyers` | 100 → **100** | 100 | 0.034 | 0.9 s |
| Booking: choose a lawyer `/book` | 99 → **99** | 100 | 0.007 | 0.9 s |
| Booking: choose a time | 94 → **97** | 100 | 0.081 | 0.9 s |
| Staff dashboard `/app` | 85 → **90** | 100 | 0.133 → 0.000 | 3.5 s |
| Client case page | **63** → **89** | 100 | 0.976 → 0.014 | 3.8 s → 3.7 s |

The later booking steps (details, details with errors, review, booked) have no address of their own. Their accessibility, checked as snapshots, is 100.

## Left as it is

- **Calendar day buttons:** "label does not match the accessible name" (not counted in the score). The button shows "1" but is named "Tuesday, December 1st, 2026", which voice control may not match to "1".
- **Unused JavaScript:** about 70 kB of the first download is not used on every page.

## What these numbers leave out

- The server is on the same computer. Real hosting adds distance, and a sleeping free server takes 30–60 s to wake.
- Urdu pages load a 200 kB font and were not measured.
- Run again against the deployed site.
