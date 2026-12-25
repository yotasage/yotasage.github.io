# Step BL568: the cards and fronts fitted to the screen's height, and the zoom

The owner's answers of 2026-12-18 ([ui-combine-answers.md](ui-combine-answers.md), the "2026-12-18" sections; backlog
row BL568, now in [../backlog/done-2.md](../backlog/done-2.md)). Earlier: [notes-BL567.md](notes-BL567.md). Module map:
[modules-redesign.md](modules-redesign.md) (`lib/bench/view/fit.ts`, `useFit.ts`, `ZoomControl.tsx`).

## What it does

- **Fit, the default.** A card's width is capped (`--bn-card-w` on the grid, set by `useFit` on the element, no React
  state) so the tallest card of the first row ends above the stage's visible bottom (4 px kept). Measured, not
  assumed: in the frame after a trigger the first row is laid out at Fit's columns, each card at its own height
  (`align-items: start`, `offsetHeight`, so a card moved by a drag counts where it stands), at a few widths; a card's
  height is close to a·width + b, so `fitWidth` needs one measurement when the widest card fits (four in a row) and
  three or four when not (a regula falsi that also finds a container query's step). Where the widest card fits,
  no cap at all: the layout is as before. Rows narrower than the stage stand centred (`margin: 0 auto`).
- **The narrowest card** is 280 px (Compact 160 px): under 277 px a card's row of actions is wider than the card and
  its last button moves when Disconnect becomes Connect (BL550; seen in dr13). Where no width from 280 px fits, the
  card stays at 280 px, the nearest to fitting.
- **The zoom** (`BenchSettings.zoom`, tool level, null = Fit; settings saved before it are Fit): 50 to 150 % of the
  fitted width in steps of 5. 50 % takes a fitted card to the readable minimum, 150 % to one and a half stage heights;
  5 % is about 20 px of a card, few enough stops for the arrow keys. With a zoom the columns are as many as fit at the
  zoomed width (fewer when zoomed in, more when out), so 130 % with four cards is two and two. In Settings' Display
  card (`zoom-tool`: the range, the value, Auto with `aria-pressed` while Fit) and behind a small button after Size in
  the Instruments bar (the zoom icon and "Fit" or "130 %"; a Popover with the same row), because Auto belongs where
  the change shows ("no forced modes"); the bar's button is hidden under 760 px, where the cards stand one under the
  other at the screen's width as before.
- **The bench view:** One per row and Two per row get the same fit and zoom (the button in the bench view's bar,
  except in One at a time, which fits the window's height in its stylesheet as before). A front narrower than about
  706 px flows (display over keys) and is twice as tall (871 px at 680 px against 449 px at 760 px), so Fit goes no
  narrower than 720 px; in Two per row on a laptop each front is already under that, and Fit leaves it as before
  (`fitWidth` returns `hi` when the narrowest is the taller). BL592.
- **When it is taken again:** the stage resized (the window, the inspector, the bars); the order; `key`: the count,
  the size, the cards' strips and turns (`useCardPrefsVersion`), the looks and levels, the instruments ever connected
  in the view (`useConnectedEver`, which only grows); the zoom; the page's fonts; and a card's own resize only within
  3 s of a change of `key` (Detailed's figures and a first reading come a moment after). Not a card's own resize later:
  a lost link's words box would otherwise narrow the card and move its buttons (rc5, dr13 failed that way).

## Measured (simulated bench, 1366 × 768, the stage's first row at y 188)

| Card | Height at 260 / 420 / 720 px | Fit with one or two |
| --- | --- | --- |
| Meter, Detailed | 445 / 541 / 721 | one: 394 px |
| Supply, Detailed | 522 / 606 / 786 | with meter 1: 280 px, 716 of 718 (1280 × 720: 40 px over, BL591) |
| Standard (folded) | 312 / 408 / 588 | two: 615 px |
| Front in One per row | 1 171 at 480 (flows), 449 at 760, 544 at 1 080 | 1 034 px |

Four instruments: Standard and Compact as before; Detailed at 1366 × 768 was 10 px over and is capped at 270–280 px;
at 1280 × 720 (two and two) Standard is capped at 536 px and Detailed at 314 px, where they were 588 px and over.

## Checks (Node 22.24.0)

- `npm run typecheck`, `npm run check:repo` (10 of 10), `npm run build:export` (71 routes) pass. Bench and `lib/trend`
  unit tests 386 of 386 (`fit.test.ts` 6 new: the zoom's values, columns, the fit on a linear row, on steps, on a
  narrower-is-taller row, with a capped row; `settings.test.ts` one new: the zoom's default, round trip, Auto, odd
  values). Three timing tests (gzip, live, webserial) failed once while 244 Edge processes left by earlier harness
  runs were loading the laptop, and passed after they were stopped.
- Browser, the export on 3067: new `--fit` 13 of 13 (fit1–fit10, a1, a2, a4); `--c7` 17, `--c7e` 17, `--c7f` 11,
  `--deck` 55, `--sensor` 13, all passing. `check-c7e.mjs`'s dr6 now runs at 1366 × 900 (where Fit leaves the front
  at 1 080 px): at 1 035 px a front's line wraps once logging stops, as it did before on windows under about 1 200 px.
- `--looks`' l8 (BL561): failed under load on this build and on the build before it alike; with the Edge processes
  stopped between runs, three runs each, interleaved: this step 2.29–2.83 % (Standard) and 2.03–2.33 % (Screen),
  the commit before 2.67–4.34 % and 1.96–2.93 %, the same layouts and style recalculations a second. At rest Fit
  writes nothing (fit5: no write of the grid's style in 2 s).
- Screenshots looked at: one and two instruments in Detailed at 1366 × 768, 130 %, the bench view's One per row,
  Settings' Zoom row.

## For the owner

Open the page with one or two instruments in Detailed: the cards should be whole on the laptop's screen. The zoom is
behind the magnifier after Size, and in Settings' Display card; Auto brings Fit back. Left: BL591, BL592.
