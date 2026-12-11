# Notes from step U6b-2a: contrast in Light, Dark and High Contrast

The first half of U6b-2 ([milestones.md](milestones.md)): every text pair at 4.5:1 and every focus ring and limit mark at
3:1 in the three themes, axe's colour-contrast rule a check. Built on notes-U6b-1.md §5.

## 1. What failed (axe over 199 scans, and the new ring check)

axe found 15 distinct colour pairs in 147 scans. Grouped by cause:

| Pair (before) | Where | Theme | Cause |
|---|---|---|---|
| #ffffff on #daeaf5 1.2:1, #081221 on #112631 1.2:1, #000000 on #242000 1.3:1 | the chosen starter (`.presetOn`, FftSetup) | all | `--pl-accent-ink` (the ink *on* an accent fill) used on the accent's tint |
| #ffffff on #38bdf8 2.1:1, on #ffe600 1.3:1, on #0284c7 4.1:1 | `.btnPrimary` (Fft), `.inUseTag` (FftCoherent) | all | the fixed `--pl-on-accent` white on every theme's accent |
| #0284c7 on #ffffff 4.1:1, on #e3f1f9 3.6:1 | view tabs, Shape, the strip's units | Light | the page's accent is a 4.1:1 colour on white |
| #059669 on #f5f7fb 3.5:1, #d97706 on #f5f7fb 3.0:1 | the coherence badge (`.subBtn`, FftPanels) | Light | the site's good and warn colours |
| #dc2626 on #f2e0e4 3.8:1 | the error card (FftSetup) | Light | bad on its own tint |
| #0284c7 on #e1f0f8 3.5:1 | the footer's Cite button (every page) | Light | the accent on its tint |

The ring check found two stops under 3:1 in Light and Dark (High Contrast passed): the Datasets drop zone (its rule set
`outline: none`, leaving the site's soft halo, 1.5:1 / 2.2:1) and the setups' name field (`.input:focus` drew a 45 % tint
of the accent, 1.8:1 / 2.6:1).

## 2. The fixes (CSS only; no JS)

- **Light, inside the shell** (FftShell.module.css): the accent and the three state colours move towards the ink, hue
  kept, as `withContrast` does, the smallest step that keeps 4.5:1 on the well's hover (#e4eaf4, the darkest panel
  text sits on) and on the colour's own tint: accent #0284c7 → #056ba3 (77 %; 4.09 → 5.78:1 on white, 3.55 → 5.01:1 on
  its tint), good #059669 → #07785a (76 %; 3.76 → 5.50:1), warn #d97706 → #9a5911 (69 %; 3.19 → 5.49:1), bad #dc2626 →
  #bf2427 (86 %; 3.81 → 4.74:1 on its tint over the page). Written as `color-mix(in srgb, var(--fft-x) N%,
  var(--pl-ink))` on `.shell > *`, the shell keeping the site's values as `--fft-accent`, `--fft-good`, `--fft-warn`,
  `--fft-bad` (a custom property cannot name itself, and `--ds-*` and raw colours are banned in studio CSS by
  check-tokens.mjs). StudioTokens is untouched, so the plotter and the INL & DNL analyser keep theirs. The focus ring
  keeps the site's accent (#0284c7, 3:1 is its bar: 4.1:1 on white).
- **Text on the accent fill** (`.btnPrimary`, `.inUseTag`): `--pl-accent-ink`, the theme's own ink on the accent:
  white on #056ba3 5.8:1 (Light), #081221 on #38bdf8 8.8:1 (Dark), black on #ffe600 16.6:1 (High Contrast).
- **The chosen starter** (`.presetOn`): the ink on the tint, the accent border marking it (Light 14.5:1, Dark 15:1,
  HC 16.4:1). `.chipBtn` had the same mix-up (not in a scanned state): now the accent.
- **Rings**: `.drop:focus-visible` draws `2px solid var(--pl-focus)` (offset 1px); `.input:focus, .select:focus` draw
  the full focus colour. Worst ring after: see §4.
- **Site-wide, the footer's Cite button** (SiteFooter.module.css, one colour): `color-mix(in srgb, var(--ds-accent) 75%,
  var(--ds-ink))`: Light #0284c7 → #0569a0 on #e1f0f8, 3.51 → 5.10:1; Dark lighter (#69ccf9, 7.3 → 8.6:1); HC paler
  yellow (12.9 → 13.5:1). Other tools' accents are not checked: BL311.

High Contrast's text was already white or yellow on black; nothing of the FFT's own failed there besides the two
accent-ink mix-ups above.

## 3. The harness (area `a11y`)

- `ui-contrast.mjs` (new): the colour helpers in the page (`installColour`: colours read through a canvas, so
  `color-mix()` reads as `rgb()`), `ringMeasure` at every stop of the walk (the ring's colour laid over the background
  it is drawn on: the parent's outside the box, the element's own for an inset or inside ring; transitions finished
  first), `limitMarks`, the limit states and `contrastByPair`.
- axe's colour-contrast NOTE is now three checks, one per theme (NB in Light's), 0 violations in every scan; every
  failing pair goes to `out/a11y-contrast.json`, so a failure names all of them.
- New rows per theme: every focus ring ≥ 3:1 at every stop of the walk (133 stops), and every limit mark (a tile's
  inset stripe, its border when that is the stripe's colour, the ✓/✗ symbol) ≥ 3:1 against the tile and around it.
- Two new axe states, `limits` (SNR ≥ 0 dB passes, SFDR ≥ 999 dB fails) and `strip-collapsed` (the same, collapsed to
  its tab); `meter` now opens with those limits, so the meter's verdicts are scanned. 219 scans (was 199).

## 4. Counts

- `npm run check`: 461 PASS, 0 FAIL, 1 XFAIL (E2), unchanged.
- `npm run ui`: 346 PASS, 0 FAIL, 9 NOTE (was 335 PASS; +3 contrast, +3 ring, +3 limit-mark rows, +2 axe states; the
  colour-contrast NOTE gone). axe: 219 scans, 0 could not be made; colour contrast 0 in Light (87 scans, NB included),
  Dark (66) and High Contrast (66).
- Worst focus ring: Light 3.33:1 (the chosen dataset's name, #0284c7 on its tint #daeaf5), Dark 7.31:1, High
  Contrast 12.93:1 (133 stops each).
- Worst limit mark: Light 4.78:1 (pass #07785a on its tint, the meter at 390), Dark 5.21:1, High Contrast 6.61:1.
- `npm run perf -- --budget=B-JS`: 250.8 kB (≤ 251.5 kB), unchanged: CSS only. check-tokens.mjs passes.

## 5. For U6b-2b and later

- Hover states are not scanned by axe; the Light colours were chosen to hold on the well's hover (#e4eaf4).
- The plot canvas's palettes are the plotter's (`lib/plotter/contrast.ts` tests them); nothing on the canvas was flagged.
- BL311: the footer's Cite colour and accent text on the other tools' pages, never scanned.
