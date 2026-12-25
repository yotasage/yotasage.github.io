# Plotter O4: notes

## O4a: the origin bug, align by clock time, Clock time / Seconds from start (2026-12-07)

Run: Claude (Opus 5.5) on the workstation, worktree `wt-o4` from `plotter` at `eff196d`. Scope: items 0, 1 and 2 of
milestones-2.md O4 (the owner's A0.CSV and B0.CSV, HMC8012 logs 12-05 14:59:32 → 12-07 06:10:17 and 12-05 23:18:38 →
12-07 14:13:11). Items 3 (day marks) and 4 (ways out of every automatic choice) are O4b.

### The model (`lib/plotter/clock.ts`)

Three figure fields, validated in `validateFigure.ts` and kept by saves, workspaces and the autosave as every figure
field is:

| Field | Meaning | Absent |
|---|---|---|
| `xTimeOrigin` (X4) | epoch second of X = 0: the earliest origin of the dated datasets | no clock (null) |
| `xTimeAxis` | `'clock'` (dates and times) or `'seconds'` (plain SI seconds from the origin) | Clock time, so a save from before O4 keeps its clock axis |
| `xClockAlign` | the dated datasets placed by their clock time | on (X4 placed them so); a wrong value is repaired to on |

`clockOrigin(figure)` is the one test of "X shows clock time": an origin, the axis on Clock time, and a linear time axis
(not log X, X-Y, histogram, eye or a remapped display range). The layout puts it on `xDomain.timeOrigin` (copied by the
frame snapshot), so the canvas's badges and the exports' A/B badges read it from the layout; page parts without the
layout (context menu, dock) call `clockOrigin(figure)`.

### The origin rule (item 0, the owner's bug)

`clockAfterOpen` (called by `ingestWithDefaults`): a figure that has an origin keeps it (an added dated file gets its
origin − the figure's as offset, negative when earlier). A figure without one (a new workspace, or data added to an
undated plot, the owner's case: the autosave held the logs read before N1d-6) takes the **earliest** origin of all
dated datasets (X4 took the first incoming one, and only when the open replaced). Then:

- no shown dataset is in seconds only → Clock time, aligned (offsets on every dated dataset, earlier ones too);
- a shown dataset has no origin → Seconds from start, not aligned, nothing shifted, and the chip's note says "Some of
  this data has a clock time. Show clock time places the dated files by it; data without one stays in seconds from
  2026-12-05 14:59:32.997." with **Show clock time** (`withClockShown`: Clock time and aligned, one undo entry).

Removing the last dated dataset drops the origin and both fields (`withoutClockIfUndated`, in the same undo entry as
the removal). Traces added later from a dated dataset (Add all, one signal) get its clock offset when aligned. The new
cursors after an open sit on the first dataset's samples including its offset.

### The alignment (item 1)

The existing per-trace `xOffset` (N4's X-offset transform; undoable, in exports and workspaces). `withClockAlign`
adds or takes away only the clock part (origin − the figure's) of each dated dataset's traces, so a deskew typed on a
trace stays; undated data is never shifted. With A0 and B0: B0's traces carry B0 − A0 = 29 946 s, and a sample at
2026-12-06 00:00:00.997 lies at the same X in both.

### The switch and where it lives (item 2)

`components/Plotter/useClockTime.ts` (`c.clock`: `clockState` and `setAxis`, `setAlign`, `showClock`, each one undo
entry labelled "X axis: Clock time", "Align by clock time", "Place files at their own start", "Show clock time"). The
view is not touched, so a switch keeps the same samples in view. Shown while a dataset has an origin:

- **On the plot** (ClockChip.tsx, lazy, `styles/PlotterClock.module.css`): a chip at the lower right of the lowest
  lane's plot area (`plotter-clock` with `data-axis`, `data-align`; `plotter-clock-chip` "Clock time" / "Seconds", ⇄
  when aligned) opens `plotter-clock-menu` (`plotter-clock-axis-clock|seconds`, `plotter-clock-align` with two or more
  dated files); the note `plotter-clock-note` (`plotter-clock-show`, `plotter-clock-dismiss`, closed per origin). The
  measurement chips' row gives it 132 px.
- **Inspector › Axes:** "X axis" (`plotter-figure-xclock`) and "Align by clock time" (`plotter-figure-xalign`).
- **Right-click menu:** the X axis's items (`plotter-ctx-clock-clock|seconds`, `plotter-ctx-clock-align`), first when
  the right-click is on the X axis (`CanvasMenuState.xAxis`), else last; the header and "Copy coordinates" in clock time.
- **Site palette:** "X axis: Clock time", "X axis: Seconds from start", "Align files by clock time" / "Place each file
  at its own start".

With Clock time: ticks by `timeTicks` in every lane layout (the digital layout the logs open in included; the layout's
conditions never excluded it, the owner's "0k to 140k" was the origin bug), the X label without " [s]"; the A, B and
hover badges (`render/badges.ts`), the dock's A and B fields (ClockTimeInput.tsx: typed dates or a time of day, read
by `clockParse.ts`) with "A at" / "B at" tiles, the right-click header and the dataset info's first and last sample
read "2026-12-05 23:18:38.997" (local time); Δ stays in seconds. With Seconds from start: SI seconds, the label gets
" [s]" when it has no unit (so "Time [ks]"). SVG, PDF and PNG draw the layout's ticks and badges, so they follow; the
code exports keep seconds. The overlay canvas carries `data-xticks` (the X tick labels) for the harness.

EN and NB in `lib/ui/i18n/plotterClock.ts` (registered at once with the plotter's words, as plotterWaits.ts).

### Checks

- `lib/plotter/clock.test.ts` (7 tests): the earliest origin whichever log opens first and the midnight sample at the
  same X; adding to an undated figure with the undated data hidden (clock, aligned) and shown (seconds, nothing
  shifted, the note's state; Show clock time), undated data added to a clock figure, an earlier dated file added; the
  last dated dataset removed; the toggle keeping a deskew; validation (seconds round trip, an older save without the
  fields reads Clock time and aligned, wrong values repaired); clock readouts and typed clock times; the layout in the
  digital example: dated ticks with the date again after midnight, the same domain with Seconds, "Time [ks]".
- `scripts/harness/plotter/ui-clock.mjs`, areas `clock` and `clocknb` (18 PASS with `realfiles`, `realfilesnb`).
- `npm run typecheck`, `npm test` (660 tests), `npm run check:repo` pass.
- Full `npm run ui` 538 PASS, 0 FAIL (524 + 14 new); `npm run check` 233 PASS. The frame snapshot copies one more
  optional number (`xDomain.timeOrigin`), so `npm run perf` ran once: 15 PASS, 0 OVER (B-JS 277.3 of 282 kB, +2.2 kB from
  O3's 275.1 with the clock words, ClockChip lazy; B-PHONE p95 14.0 ms; B-MEM 10.49 MB per M samples).

### Left for O4b

Day marks (item 3); the audit of the other automatic choices (item 4: the digital layout the logs open in, Bode lanes,
log axes, the eye's UI, presets). Noticed here: the Inspector's X min / X max and the remap fields stay in seconds from
the origin with Clock time; the chip's note shows again for a new origin after it was closed.

## O4b: day marks, X limits in clock time, ways out of every automatic choice (2026-12-07)

Run: Claude (Opus 5.5) on the workstation, worktree `wt-o4` from `plotter` at `18e1908`. Scope: items 3 and 4 of
milestones-2.md O4 and O4a's leftover (the Inspector's X min / X max in clock time).

### Day marks (item 3; `lib/plotter/dayMarks.ts`)

`localMidnights(lo, hi, origin)` walks local days with `Date` (so a 23 h or 25 h DST day still lands on 00:00; a day
whose midnight does not exist is marked where it starts) and gives none when the view spans more than
`DAY_MARKS_MAX_DAYS` = 60 days (the ticks are dates then) or there is no clock (`xDomain.timeOrigin` is set only while
`clockOrigin(figure)` holds: Clock time on a linear time axis; Seconds from start, log X, X-Y, histogram, eye and a
remapped X have none). `dayMarks(...)` labels them "Sat 2026-12-06" / "lør. 2026-12-06".

- **Where drawn:** `buildFigure` puts `SceneFigure.dayMarks` (empty with `figure.xDayMarks === false`), and
  `toDisplayList` draws them per time lane right after the grid, under the content: a dashed line (`theme.muted`, the
  tick width snapped to device pixels, dash 3/3) in every time lane (the digital lanes too, under their tint), and the
  label on the first time lane at its top, right of the line (left of it near the right edge), left out where marks are
  closer than the label is wide. The canvas and the SVG, PDF and PNG exports read the display list, so they match;
  TikZ and matplotlib keep seconds as O4a's code exports do (no mark).
- **Language:** the scene has no language, so the weekday comes from a module setting, `setDayMarkLang`: the
  controller sets it on the page each render and posts `lang` with the document (`protocol.ts` `doc.lang`, checked in
  `checkRequest.ts`, `usePlotHost` resends the doc when it changes); the worker's core sets it on each doc, so frames
  and exports in the worker use the page's language.
- **The option:** `FigureConfig.xDayMarks` (absent: shown; validated, kept in saves and the autosave) with
  `c.clock.dayMarks` / `setDayMarks` (one undo entry, "Show day marks" / "Hide day marks") in Inspector › Axes
  (`plotter-figure-daymarks`, with Clock time), the clock chip's menu (`plotter-clock-daymarks`) and the palette.
- **For the harness:** the overlay canvas carries `data-daymarks` (the labels by the same rule as the scene).

### X min / X max in clock time (O4a's leftover)

With Clock time the Inspector's X min and X max are `ClockLimitInput` (ClockTimeInput.tsx): they show the home limit
as "2026-12-06 00:00:00.000" (empty: automatic) and take, by `parseClockLimit` (clockParse.ts), a date and time, a bare
time of day ("00:00", "23:30:15.5") on the first day in view (the view's X min, else the home limit's, else the
origin's day), or a signed number of seconds from the origin ("+3600", "-60 s"). A text it cannot read stays in the
field, marked invalid, with "Could not read “…”. Type a date and time such as 2026-12-06 00:00:00, a time such as 00:00,
or seconds such as +3600." (`plotter-figure-xmin-error`), and changes nothing. With Seconds from start, log X or a
remapped X they are the SI fields as before. The remap fields stay in seconds (they remap the axis).

### Ways out of every automatic choice (item 4, ux.md §1.5)

| Choice the plotter makes | Way back where it shows | Menus and palette | Undo | Switched back on its own? | O4b |
|---|---|---|---|---|---|
| Digital lanes for digital channels (the HMC logs' flags, VCD) | **Layout chip** (new, lower right left of the clock chip): Digital lanes / Stacked lanes / One plot, "Show the digital channels" | toolbar plot type; palette "Layout: …", "Hide/Show the digital channels" (new) | one entry each | **was:** adding a file with digital channels put a plot the visitor took out of the lanes back in; now kept (`leftDigital` in defaults.ts) | added |
| Bode lanes (dB + phase), lanes by unit (3+ units), one lane per trace when a stacked plot has one lane (layout.ts) | Layout chip (shown on every stacked time plot): One plot | toolbar Stacked/Overlay; palette "Layout: …" (new) | one | no (adding keeps the layout) | added |
| Log X for frequency data | the X axis's popover (Linear/Log) | palette "X axis: Linear" / "Logarithmic" (new) | one | **was:** adding frequency data turned log X on again; now only on opening or into a plot that shows nothing | added |
| Clock time on X, align by clock time | the clock chip (O4a) | Inspector, X axis right-click, palette | one | no | O4a |
| Day marks | the clock chip's "Day marks" | Inspector › Axes, palette | one | no | added |
| Left and right Y axis for two units | Inspector › Trace › Y axis | — | one | no (new traces only) | was there |
| The eye's measured unit interval (O2c) | the UI chip (opens its field) and the mismatch note's "Use measured period" | Inspector and dock fields | one | no (a typed UI is the visitor's, `uiFrom`) | was there |
| Line width by point density, names by file (F49), 8 traces shown per file | Inspector › Trace; Data panel | — | one | no (new traces only; typed names kept) | was there |
| Plot theme Auto, SI tick labels | toolbar and Inspector | palette "Theme: …" | one | no | was there |
| Title and X label from the file | Inspector, double-click | — | one | **was:** the X label was replaced when data was added, also a typed one; now kept when the plot shows data (BL232, fixed 2026-12-23) | fixed later |
| Example presets | only on a click | palette | — | not automatic | — |

The layout chip (`plotter-layout` with `data-layout`, `data-digital`; `plotter-layout-chip`, `plotter-layout-menu`,
`plotter-layout-digital|stacked|single`, `plotter-layout-digital-shown`) shows on time plots with digital channels or
stacked lanes; `withLaneLayout` leaves the digital lanes for a line plot and keeps any other plot type, the undo
labels say "Layout: One plot" and "Hide the digital channels". Logic in `lib/plotter/laneLayout.ts`, the page's
controls in `useLayoutChoice.ts`, the chip lazy in LayoutChip.tsx (styles shared with the clock chip). Words EN and NB
in `lib/ui/i18n/plotterClock.ts`.

Also fixed on the way: the site's command palette split a typed query on the letter "s" instead of on spaces
(`q.split(/s+/)` in components/UI/CommandPalette.tsx), so a query with an "s" matched commands it should not have and
Enter could run the wrong one ("Layout: Stacked" ran "Layout: Digital lanes"); it now splits on white space.

### Checks

- `lib/plotter/dayMarks.test.ts` (7 tests, Europe/Oslo): two midnights in A0's view with EN and NB labels, a midnight
  at the view's start, none inside one day or without an origin; the 23 h and 25 h DST days at local 00:00; 60 days
  marked, 61 days none; the clock X limits (dates, "00:00" on the first day in view, "23:30:15.5", "+3600", "-60 s",
  unreadable texts); `xDayMarks` validated; the lane layout's ways out and B0 added after One plot staying a line plot;
  log X kept on a linear plot that gets frequency data.
- `scripts/harness/plotter/ui-daymarks.mjs`, areas `daymarks` and `daymarksnb` (10 checks, the owner's A0/B0 included:
  marks at "Sun 2026-12-06" and "Mon 2026-12-07"). The palette is typed with `insertText` after Ctrl+A (it keeps its
  last query, and typed keys could reach the plot's tool keys) and Enter waits until the first entry is the one asked for.
- `npm run typecheck`, `npm test` (667 tests; the O3 share test failed once under load and passes alone),
  `npm run check:repo` pass (usePlotHost.ts trimmed back under 40 kB).
- Harness `npm run check` 233 PASS; `UI_ONLY=daymarks,daymarksnb,clock,clocknb`: clock and clocknb 14 PASS as in O4a; the full `npm run ui` 546 PASS
  with 2 FAIL, both the new palette checks (fixed above, then 14 PASS 0 FAIL on the two areas). The scene changed, so
  `npm run perf` ran once: 15 PASS, 0 OVER (B-JS 279.2 of 282 kB, +1.9 kB: the words, dayMarks.ts, laneLayout.ts;
  the chip lazy; B-PHONE p95 14.3 ms; B-MEM 10.49 MB per M samples).

### Left

BL232 (the X label replaced when data is added). The TikZ and matplotlib exports have no day marks (they keep
seconds). The clock chip's note still shows again for a new origin after it was closed (O4a).

## O4c: housekeeping after O4 (2026-12-07)

Run: Claude (Claude Code, Opus), on the workstation (Windows 11), branch `wt-o4` from `1fd1e27` (O3, O4, N1b-4).

### The O3 share test no longer depends on the clock

`lib/plotter/worker/progress.test.ts` failed under load in O4b's run: its "at least 5 reports" and "between 15 % and
85 % at half the time" were measured with `performance.now()`, so a busy machine changed how many steps a 2 ms slice
held and where half the time fell. The queue now runs on a clock that moves by 1 at every read (`() => tick++`, a
budget of 6 and a reserve of 0.5): every slice runs exactly three steps on any machine, and the work is measured in
the queue's step count (`JobQueue.steps`, each step `setSliceStep(1024)` samples). What it checks is the same: the
shares never go back, at least 5 reports, the share at half the job's *steps* between 15 % and 85 %, and the share
the job reported when it finished (`finishedProgress`) 85 % or more with the last report not past it. Every run gives
the same numbers (e.g. fit gaussian 93 reports over 44 189 steps, 0.52 at half; stats 0.76, the highest). Proof: 10
runs in a row with 32 CPU-busy node processes (one per thread, each stopping itself after 150 s) slowing the file
from 1.8 s to 5–6.5 s: 10 PASS, and all 17 diagnostic lines identical in every run.

### First-load JavaScript (B-JS)

Found as in P5c: builds with `productionBrowserSourceMaps` (the local `next.config.js`, put back after), each source's
bytes in the first-load scripts (those the prerendered `plotter/main.html` names) from the source maps, scaled to the
script's gzip-9 size. Total by that count **279.6 → 262.4 kB** (B-JS from `npm run perf`: see Checks).

| Module (first load) | Before kB | After kB | What moved |
|---|---|---|---|
| `plotterWaits.ts` words (O3a–b) | 2.05 | 1.04 | Norwegian to `plotterWaitsNb.ts`, loaded with the plotter's other Norwegian (`registerI18nNbLoader`) |
| `plotterClock.ts` words (O4a–b) | 1.56 | 0.77 | Norwegian to `plotterClockNb.ts`, the same way |
| `layout.ts` | 3.85 | 0 | the page needs only `mapValueToPx`, `mapPxToValue` and `pickModeTrace`: they moved to `layoutMap.ts` (0.21 kB; `layout.ts` re-exports them) and the page's modules import them there, types with `import type` |
| `ticks.ts` | 2.85 | 0 | only `layout.ts` pulled it in |
| `worker/slicedMeasure.ts` (grew in O3a) | 3.30 | 0 | the eye part split off as `worker/slicedEye.ts`; through `layout.ts` → `eyeFold.ts` neither is in the first load now |
| `worker/eyeFold.ts`, `sliced.ts`, `copies.ts` | 2.46 | 0 | through `layout.ts` |
| `eyePersistence.ts`, `eyeOpening.ts` | 1.70 | 0 | through `eyeFold.ts` |
| `stats.ts`, `miniFft.ts` | 1.59 | 0 | through `layout.ts` (histogram, mini FFT) |
| everything else | 255.3 | 255.4 | a few tenths move with the scripts' compression ratio (`types.ts` −0.2, `pyramid.ts` −0.1, the toolbar +0.1) |

No behaviour changes: nothing is loaded later than before; the page never called `computePlotLayout` (the frames and
exports are laid out in the data core), it only imported the module for the two mapping functions. What stays from
O3–O4 and why: the English wait and clock words, `StatusWait`, `waitWords.ts`, `waits.ts`, `timeLeft.ts` (the status
line shows a wait at once, also during the first file read), `clock.ts`, `dayMarks.ts`, `laneLayout.ts`,
`useClockTime`, `useLayoutChoice` (the canvas, the readouts and the palette use them on the first frame of a clock or
digital file), together about 5.5 kB. The chips were lazy already.

### Checks

- `npm run typecheck`, `npm test` (671 pass, 0 fail), `npm run check:repo` (9 checks) pass.
- Harness `npm run check`: 244 PASS, 0 FAIL (270 checks). Full `PLOTTER_PORT=3046 npm run ui`: 550 PASS, 0 FAIL
  (14 notes), lazy included (none of its first-use modules crept in).
- `npm run perf` (ports 3046/3047): 14 PASS, 1 OVER, 1 NOTE. **B-JS 262.0 kB** (279.2 after O4b; 840.8 kB raw, 14
  scripts instead of 15); B-START 730 ms; B-PHONE p95 15.1 ms (PASS). B-MEM 10.50 MB per M samples is OVER by its
  rounding (10.49 after O4b; all of it in the worker, which this step did not change: the machine's drift of O3d). One
  of B-OPEN-CSV's three runs timed out waiting for the page (another agent shared the machine); the two others 739 and
  905 ms.
