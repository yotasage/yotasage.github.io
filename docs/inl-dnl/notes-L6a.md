# Notes from step L6a (page shell and data)

## Built

- The route `/inl-dnl/main` (`pages/inl-dnl/main.tsx`) with its home card (`lib/ui/toolCatalog.ts`, after the plotter,
  accent `#a21caf` / `#e879f9`), icon (`inl`: a staircase, its end-point line and an INL bar), OG image
  (`public/og/inl-dnl.png`, 1200×630, 113 kB, the example paired; written by `npm run ui -- --og` as the sharing plan's
  S2 method: a headless Edge screenshot of the page), words (`lib/ui/i18n/inlPage.ts`, EN/NB), storage group `inl.`,
  page-meta title. The status note at the top says what works, how it is checked and what is still to come.
- The studio shell in `components/Inl/` (module map in [modules.md](modules.md)): title bar, note, toolbar, Logs |
  readout | Inspector, dock, status line with the waits, phone sheets. Open by picker, drop anywhere, Ctrl+V or the
  start area's text box; the example (D15) is the owner-like synth pair with a 300-reading dwell (two files per log)
  built in the browser and read through `client.open`. The Logs panel has the pair (suggested, accept, not a pair,
  swap, unpair), the clock chip (−1/+1 reading, typed h:mm:ss or s, Fitted, Header clocks only), each log (colour,
  rename, join) and its parts with their D5 reason (move to a log, a log of its own, split). Every edit is one undo
  entry with a label (Ctrl+Z / Ctrl+Shift+Z); opening and closing are not.
- A pair is suggested by analysing the first two logs by name as P and N until the visitor accepts or says "Not a
  pair"; the readout shows the differential only once it is accepted (ux.md: accepting makes it the shown result).

## Copied from the plotter, and from where

- Reused as they are: `styles/PlotterTokens.module.css` (root class `plotterRoot`), `components/Plotter/ToolbarMenu.tsx`
  (`MenuItem`, `MenuLabel`, `MenuSeparator`) with `styles/PlotterToolbar.module.css` (`btn`, `on`),
  `components/Plotter/PlotterIcons.tsx`, `shellModeFor` and `sheetAfterSwipe` from `lib/plotter/shellLayout.ts`.
- Copied as patterns: `PlotterShell.tsx` → `InlTool.tsx` (grid, modes, dock, status line; regions inline, no
  controller), `useShellLayout.ts` → `useInlLayout.ts` (`inl.layout.v1`), `PlotterTitleBar.tsx` → `InlTitleBar.tsx`
  (no workspaces), `Fft/FftWait.tsx` and `StatusWait.tsx` → `InlWait.tsx`, `ClockChip.tsx`'s look → `Inl/ClockChip.tsx`,
  `PhoneSheet.tsx` → `SheetHead` in `InlTool.tsx` (swipe by `sheetAfterSwipe`), `Inspector.tsx` (fixed section order) →
  `InlInspector.tsx`, `dockTabs.tsx` → `InlDock.tsx`; CSS from `PlotterShell.module.css` → `styles/InlShell.module.css`
  and `styles/InlPanels.module.css`, on `--pl-*` only. `scripts/harness/plotter/check-tokens.mjs` now checks
  `Inl*.module.css` too (PASS).

## Harness (`npm run ui`, Edge 158 headless, `next build` + `next start -p 3028`)

27 checks pass: start area and note, home link, no request outside the site, no page error; the example opens in
0.41 s to logs A (A0.CSV + A1.CSV) and B (B0.CSV + B1.CSV), each second file "continues", the pair suggested, B's
clock 8 h 02 min 53 s ahead (213 edges, ±0.48 reading); accept, undo, redo, a +1 reading nudge (28 973 043 → 28 974 043
ms) and its undo. The owner's A0.CSV and B0.CSV dropped as files on a fresh page reach logs, clock chip and summary in
**0.39 s** (B-OWNER 1.5 s; the worker is made inside it): B's clock 8 h 02 min 53 s ahead (147 edges, ±0.45 reading);
A: 64 levels, 3 runs, LSB 96.1762 mV, DNL −0.207 ± 0.066 LSB at 31→32, INL −0.106 ± 0.007 at 32; B: 96.1895 mV,
−0.204 ± 0.058, −0.108 ± 0.012 at 32; differential (matched): LSB 192.366 mV, DNL −0.206 ± 0.062, INL +0.104 ± 0.015
at 31, common mode −3.02994 V, all monotonic (test-files.md; the ± are 95 % intervals k·u, with t factors of about 13
from two long runs, D23). A synth `A1.CSV` (3000 readings continuing A0 one second after its end) dropped later joins
log A ("continues") and the results update. At 390×844 neither the start screen, the results nor the Logs sheet
overflows sideways.

## Screenshots seen

- `out/ui-owner.png` (1440 px at 0.69): the owner's pair accepted: the pair card with the clock chip and Swap/Unpair,
  logs A and B with P/N badges, the differential, A and B cards in the canvas, the Inspector's Data on A0.CSV
  (141 046 readings, 706 flagged, Rohde & Schwarz HMC8012), chips on the status line.
- `out/ui-phone.png` (390 px): the readout full width under the note; the Logs sheet over the lower half with the
  suggestion, clock chip, Pair them / Not a pair, and log A's parts.
- `public/og/inl-dnl.png` (1200×630, medium mode: Inspector closed): the paired example's numbers and the Logs panel.

## What L6b needs

- The overview: an `overview` request in the core (Float32Array min/max per pixel over a range, transferred; the
  envelope by `lib/plotter/data/pyramid.ts`), drawn with the plotter's display list writer after the `fontCss` /
  `SceneFont` move to `scene/font.ts`; step bands from `steps`, runs from `levels.runs`, flagged readings; the stage
  region (`data-testid=inl-stage`) holds `ResultReadout` now: put the overview above it.
- Range, exclusions and the flags filter go into `InlSettingsV1.logs[id].selection` (or `defaults`); add them to
  `InlEditState` (or keep settings there) so `commit` makes them undo entries; `settingsFor` builds the settings.
- Fullscreen (design.md) is not built; the toolbar has room at its right end.
- The OG image is the text readout; refresh it with `npm run ui -- --og` once the overview or L8's charts show.
- Leftovers: BL250 (drag a file between logs), BL251 (more than one pair on the page).
