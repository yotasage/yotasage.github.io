# Plotter U4: notes

## U4a: tick and label rules, pixel-aligned lines, canvas fonts, the moved frame in X and Y, F52

Run: Claude (Opus), on the workstation (Windows 11, AMD Ryzen 9 7950X, Edge 158 headless for the harness), branch
`plotter`, 2026-12-06. U4 is split: U4a (this, the engine: `lib/plotter/`, unit tests and the harness) and U4b (the
page: readout badges and measurement chips (D18), minimap scrim and handles (F20), motion (§8), the floating bar over
the minimap).

### Tick rules (`lib/plotter/ticks.ts`, design.md §7, D17)

One module for every axis. The layout (`buildDomain`) hands each axis its length in CSS px, its direction, the tick
font size (`tickFontPx(figure.fontSize)`, the renderer's) and whether its label can carry the SI prefix; the canvas,
the SVG and PDF exports and the overlay all read the result from `AxisDomain`, so they agree.

- **Linear:** steps of 1, 2, 2.5 and 5 × 10^k, the finest at least 80 px (X) or 40 px (Y) apart whose labels keep
  apart: on X the gap between two labels' edges is at least max(6 px, 0.8 em), on Y labels are at least 1.5 em apart.
  A step whose labels collide is replaced by the next one (labels are thinned that way, never drawn over each other);
  if even two ticks do not fit, only the first is kept.
- **SI prefix:** with the `si` (and `si-ascii`) format the values are divided by one engineering power for the whole
  axis (`engExponent` of the larger end, f to T). The prefix goes in the axis label when the label ends in a unit in
  brackets that takes one (`canCarryPrefix`: V, A, W, Ω, s, Hz, F, H, …; not dB, %, °C or units already prefixed):
  "Time [s]" → "Time [µs]", "V(out) (V)" → "V(out) (mV)". The bracket style of the label is kept (the presets and the
  automatic labels use `[unit]`). Otherwise (no unit, a hidden label, dB) every tick label carries the letter ("2.5µ").
  `plain` has no prefix; `sci` keeps the earlier per-value form.
- **Decimals:** every label of an axis has the same number of decimals, the fewest that write the step exactly
  (`decimalsFor`: 0.5 → 1, 0.25 → 2, 2.5 → 1); one fewer would misstate or merge ticks (unit-tested).
- **Minor ticks:** 4 between majors for a step of 2, else 5; 2 or none when they would be closer than 4 px. They are
  between majors only (the majors are no longer repeated in `minorTicks`). The canvas draws them as 2.5 px marks on X
  and both Y axes (majors 4.5 px) and, as before, as the minor grid when it is on.
- **Log:** majors at decades, every 1, 2, 3, 5, 10, … decades as room allows; minors 2–9 per decade when 9 and 10 are
  at least 3 px apart, else 2 and 5; labelled minors (`TickMark.minor`; 2–9, or 2, 3, 5, or 2, 5, or 5) when all labels
  still fit; less than about a decade gets nice linear values placed on the log scale. Labelled minors get no major
  grid line (canvas, SVG, PDF). Log axes keep the SI letter on each label.
- **Timestamps:** `timeTicks(lo, hi, origin)` (or `timeOrigin` in the options) for an axis whose value 0 is the epoch
  second `origin`: steps of 1 µs … 0.5 s (dividing a second), 1, 2, 5, 10, 15, 30 s, 1, 2, 5, 10, 15, 30 min, 1, 2, 3,
  6, 12 h, 1, 2, 7, 14, 28, 91, 182, 364 days, aligned in local time (or UTC with `utc`); labels "HH:MM",
  "HH:MM:SS" or "HH:MM:SS.fff", dates "YYYY-MM-DD" for day steps, and the date before the time on the first tick and
  wherever the day changes. The offset of the time zone is taken at the axis start (a daylight-saving change inside
  the view shifts the later ticks by the hour). **Not wired yet:** no reader keeps the time origin today (the CSV
  mapper turns timestamps into seconds from the start), so the layout never passes one; X4 (timestamps, F44) is the
  step that keeps it and sets `timeOrigin` on the X axis.

The code exports (Python, pgfplots) plot in base units, so they read the plain labels the layout keeps
(`xLabelRaw`, `yLeftLabelRaw`, `yRightLabelRaw`, present only when the prefix changed the label); so does editing a
label on the canvas. The SVG and PDF exports draw the layout's ticks and labels, so they show the new axes; they do
not draw the minor tick marks (only the minor grid, as before).

### Lines and fonts

- `render/ctx.ts`: `dprOf(ctx)`, `deviceWidth(css, dpr)` and `snapLine(v, dpr, width)`. The base renderer rounds the
  grid (0.85 px), minor grid (0.6 px), spine (1.1 px) and tick widths to whole device pixels (1 px at DPR 1; 2, 1, 2,
  2 device px at DPR 2) and places each line so its edges fall on device pixels; the old `crisp` (x.5 in CSS px)
  blurred the 1-device-px minor grid at DPR 2. Unit test at DPR 1, 1.5, 2, 3.
- Fonts: F51 was already fixed in P3b1 (the self-hosted "Inter Variable" and "JetBrains Mono Variable" first). Tick
  labels were already in `MONO_FONT`; U4a moves the canvas readouts left on the overlay (marker callouts, the span
  ΔX tag) to `MONO_FONT` too. JetBrains Mono's digits are tabular by design, so the canvas needs no
  `font-variant-numeric` (which Canvas 2D does not offer).

### The moved last frame in X and Y (for U4b and later)

`render/present.ts`: `movedFrames(frame, from, to)` takes a frame's layout (or its snapshot) and the views it was
asked for and is to show (`ViewLimits`, the shape of `FigureView`) and returns, per subplot, the affine move
`{ sx, sy, tx, ty }` (CSS px) or `null` (stays as drawn), plus `moved` and the target X and Y domains. Each axis moves
only when its limit changed between the two views, so an axis the layout set by itself (automatic Y, the home
limits) stays as drawn; log axes move in log10; the mini-FFT lane never moves; a lane whose left and right Y would
need different moves waits for its frame. `sameViewLimits(a, b)` compares two views.

**The page uses it now** (a small change): `usePlotHost.ts` keeps the whole view each frame was asked for
(`fromView`, was `fromX`), moves the last frame whenever the view differs and `movedFrames` finds a lane to move
(log X and Y no longer wait), and the presenter gets `{ from, to }`; `pointerHover.ts` `presentMoved` draws each
lane with `setTransform(sx, 0, 0, sy, tx·k, ty·k)` and gives the overlay's layout the moved X and Y domains. Unit test
against `mapValueToPx` on 2000 random linear/log X/Y cases, plus the rules above.

### F52: the pyramid

`new PyramidBuilder(values)` filled every level with ±Infinity (0.3 × the values, 6–9 ms for 20M samples). The fill
is gone: `advance` writes every bucket it completes and the queries read only buckets inside `built`. Measured
(Node 26, 20M samples): the constructor 0.2–1.2 ms (an allocation). A 2^19-sample `advance` then takes 0.8 ms
(64-bit) to 1.1 ms (32-bit) once the code is warm, but the first one in a fresh worker took 6–12 ms (cold JIT), so
`advanceUntil(end, deadline)` now advances in pieces of 2^15 until `end` or the deadline: the core's build uses a
2 ms budget per step (`PYRAMID_STEP_MS`) and the streaming load one 2 ms budget for all channels per update (each
channel at least one piece). Worst step in the unit test: 2.2 ms (64- and 32-bit). Left: `rebase` (a streaming read
whose arrays grow) still copies what is built in one step.

### Checks

- `npm test`: 426 pass (`lib/plotter/ticks.test.ts` new: 9 tests; `render/golden.json` rewritten for the new ticks,
  minor marks and device-pixel lines; the snapshot copies `exp` and the raw labels).
- Harness `npm run check`: 159 PASS, 0 FAIL, 7 NOTE (180 checks, 22 s).
- `npm run perf --only B-PAN,B-PAN-W,B-HOVER,B-LONG,B-OPEN-RAW` (3 runs, median): B-OPEN-RAW 242 ms (≤ 2 s), B-PAN
  work p95 2.1 ms (≤ 8), B-HOVER p95 1.7 ms (≤ 4), B-PAN-W p95 2.5 ms (≤ 8), B-LONG 0 long tasks: 5 PASS.
- `npm run ui` areas legend, export, load, inspector, status, shell, undo (the ones that look at the plot and its
  axes): 92 PASS, 0 FAIL.
- `npm run shots U4a`: 99 of 99; example at 1440 dark and light looked at: "Time [µs]" with 0–20, "Voltage [V]"
  0.0–5.0 in steps of 0.5, minor marks on both axes, no overlap.
- `npm run verify`: passes (typecheck, 426 unit tests, check:repo, static export of 68 routes).

## U4b: value badges, measurement chips, the minimap (F20), motion, the floating bar

Run: Claude (Opus), on the workstation (Windows 11, Edge headless for the harness, WebKit for the new areas), branch
`plotter`, 2026-12-06.

### Readouts (D18)

- `lib/plotter/render/badges.ts`: `layoutBadges` puts the crosshair's X on the X axis under the lowest time lane and,
  once the core's hover answer is there, each visible analog trace's value at that X on its own Y axis (left or right)
  in the trace's colour; A and B get their X badges in the cursor colours and their samples (the `cursors` query, now
  asked in every snap mode) on the sampled trace's axis. Badges on one axis are spread apart (`spreadAlong`: as little
  movement as the others allow, inside the plot's extent), so none overlap; text in JetBrains Mono 10.5 px, white or
  dark by the colour (`inkOn`). Histogram, X-Y and Eye show the pointer's own Y; digital lanes only the X.
- The Hover HUD (the strip at the canvas's top left) is gone: the badges are its one home. `pointerHover.ts` keeps the
  reply's samples in `hoverSamplesRef` and redraws the overlay; `renderPlotOverlayCanvas` returns the badges and the
  stage writes them to the overlay canvas's `data-badges` for the harness.
- The status line keeps ΔX, ΔY, ΔY/ΔX and 1/ΔX; `plotter-status-a|b` are gone (one home: the badges).

### Measurement chips

`MeasureChips.tsx` (lazy) sits at the bottom left of the lowest time lane's plot area: the active analog trace's
amplitude (top − base, a new tile in the Measurements tab too), frequency, rise and fall time and duty cycle, the
non-empty ones. They come from the same sliced `measurements` job as the dock, with the same range: the range scope
moved from AnalysisPanel to the page (`ui.rangeScope`) and `useAnalysisRange` (settled 120 ms after the view or the
cursors rest) is shared, so both read one cache entry and show the same numbers. A click opens the dock on
Measurements and rings the tile (`data-meas`, `data-flash`). One chip group (the active trace) only: one job per
visible trace on 10M-sample data would keep the core busy for little gain; left for later if wanted.

### Minimap (F20)

`--pl-minimap-shade` and the new `--pl-minimap-window` use `light-dark()`: on light themes as before (1.60:1), on
dark ones the scrim darkens (black 62 %) and the view's wash lightens (white 17 %), since darkening alone cannot pass
1.5:1 on a #1c1c21 well. Measured in Dark: **1.99:1** (composited from the computed colours). Handles 8 × 20 px with a
two-line grip; dragging unchanged.

### The floating bar

It measures itself (`ResizeObserver`) and is clamped inside the time lanes' plot area, above a 30 px row kept for the
chips (`reserveBottom`), whether placed or dragged: it can no longer reach the X axis, the chips or the minimap under
the canvas. The old size guesses (420 px for a marker's bar) are gone with U2b's smaller bar.

### Motion (D19, design.md §8)

- **View jumps** (Fit, zoom-box release, bookmark jumps, zoom back/forward) call `plotHost.animateNext()`; the state
  changes at once (undo, zoom history and autosave as before) and the host animates the picture: it keeps the frame on
  screen, holds back the new view's frame when it arrives, and for 150 ms (`--pl-dur`, read from the stage) presents
  the frame that shows more (the new one when zooming out, so no empty margins) moved with `movedFrames` to the domains
  between the two (`render/viewAnim.ts`, linear or log10, ease-out), then the new frame as drawn. No core frame per
  tick: a moved frame costs a `drawImage` per lane. Measured: about 10 animation frames, 180–200 ms from the click
  (the new frame's 20–40 ms wait, then 150 ms).
- A pointer press or wheel on the stage, or any other view change, ends it at once (the new frame shown next frame);
  measured 75 ms after the click with the wheel 40 ms in (the harness's own latency). Not when the data changed with
  the view (a file opened and fitted), not on the local host (its one canvas is drawn over by the next frame); it gives
  up after 1 s without the new frame. `whenIdle` waits for it.
- `prefers-reduced-motion: reduce` sets `--pl-dur-fast`, `--pl-dur` and `--pl-dur-slow` to 0 on `.plotterRoot`, which
  also turns the view animation off (no animation frames, measured).
- The open dock comes in over `--pl-dur-slow` (the side panels already did); toasts: at most two, 150 ms in, 3 s,
  150 ms out. Tooltips are the browsers' own `title` tooltips, whose delay the browser sets; nothing to animate there.

### Strings

Added (English and Norwegian): `plotter.scope.amplitude`, `plotter.chips.tip`, `plotter.chips.label`.

### Checks

- `npm test`: 430 pass (`lib/plotter/render/badges.test.ts` new, 4 tests: spreading 500 random sets, `inkOn`, the
  badges' values, axes, colours and no overlap, the animation's domains and the moved frame against `mapValueToPx`).
  U4a's pyramid step-time test failed twice under the parallel test files (3.1 and 3.4 ms against 3): it now takes the
  best of up to three builds, as a slow builder is slow every time.
- `npm run perf --only B-JS,B-START,B-PAN,B-PAN-W,B-HOVER,B-LONG`: all PASS. B-JS 246.8 kB gzip (240.3 at U3b; U4a's
  tick rules were not measured in between; this step's own code in the first load is about 2–3 kB, the chips and the
  job hook are a lazy chunk), B-START drawn 540 ms, B-PAN p95 2.2 ms, B-PAN-W p95 2.7 ms, B-HOVER p95 1.4 ms (the
  badges included), B-LONG no long task.
- New areas `readouts` and `readoutsnb` (`ui-readouts.mjs`). `status` checks that only the deltas are left.
- `npm run ui` (Edge 158, worker host): **258 PASS, 0 FAIL, 1 XFAIL (F44), 0 XPASS, 9 NOTE** (U3b: 249 PASS).
  `PLOTTER_BROWSER=webkit UI_ONLY=readouts,readoutsnb,status`: all PASS, the motion check a NOTE (local host). The
  hover check asks the core at the point the page received (WebKit rounds the mouse to whole pixels).
- `npm run shots U4b`: 99 of 99; the example at 1440 dark and light looked at: A and B's X badges on the time axis and
  their values on the voltage axis, the Amplitude and Rise chips at the plot's bottom left, nothing overlapping.
- Harness `npm run check`: 159 PASS, 0 FAIL (a first run right after the servers stopped had the eye slice at
  11.5 ms against 10, in worker code this step did not touch; the rerun passed). `npm run verify`: passes.
