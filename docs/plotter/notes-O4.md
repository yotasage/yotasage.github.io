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
