# Plotter N2b: sweeps and corners, the page

Step N2b of [milestones-2.md](milestones-2.md) "N2" (BL221), on N2a's engine ([notes-N2a.md](notes-N2a.md)): a family
of runs on the page. Done 2026-12-07; with it N2 is done.

## What the visitor gets

- **Opening.** An LTspice `.raw` opened together with its `.log` (same base name, any order, one pick) is one unit:
  `rtbFiles.ts` pairs them and the `.log` goes to the reader as the `companion`, so the runs carry the stepped
  parameters' values (`r=4.7k`). A `.raw` alone opens as before with runs named `run 1…n`; the Runs part says so and
  that opening the `.log` with it gives the values. `.log` is in every Open dialog's list.
- **Drawing.** A family (two runs or more, analog, outside Bar and Stem) is drawn run by run: each shown run is a
  path of its own over that run's samples only (`traceRunSeries`: a view of the run with its own pyramid, so the
  per-pixel reduction works within a run, whose X rises even though the record's goes back at each run start). Never a
  line from one run's end to the next run's start, on the canvas, in PNG, SVG and PDF (all drawn from the one display
  list), in the hover emphasis and in the overview minimap, and since BL235 in the Python and TikZ code exports.
- **Colour by parameter.** By default the runs are coloured by the first stepped parameter on viridis (positions on a
  log scale when every value is positive and they span a decade), cut to the part that reads on the canvas
  ([0, 0.82] light, [0.2, 1] dark). Inspector › Trace › Appearance › Runs › Colour by: any stepped parameter, the run
  number, or the trace's own colour (the way back, "No forced modes"). With the legend shown, a colour scale box in
  the lane's upper corner away from the legend names the parameter and lists each shown run's value with its colour
  (past 8 shown runs: a ramp with the lowest, middle and highest value).
- **Show and hide runs.** A box per run (the first 200 listed), Show all, Hide all. The hidden runs are
  `TraceConfig.sweepView.hidden` and go to the jobs as `params.sweep.runs`.
- **Envelope band.** A box turns it on: the page asks the data worker's `sweepEnvelope` over the whole record for the
  shown runs (its wait in the status line with progress and time left, and a busy note under the box); the core keeps
  the answer (`sweepCache.ts`), the page asks for the frame again (`plotHost.redraw()`), and the scene shades where two
  runs or more count, reduced to pixel columns, in the trace's colour at 16 % under the runs.
- **Run table.** In the dock's Measurements tab, for the active family: a row per shown run with its parameter values
  and low, high, amplitude, rise 10–90 %, fall 90–10 %, frequency, overshoot and settling (`sweepTable`, whole runs),
  with its busy note; Copy table writes tab-separated text, full precision, units in the header.
- **Join as family.** When two or more open files (not already families) have the same X unit and analog channels,
  the Data tab shows "Join as family" (and the palette "Join n open files as one family"): the core joins them
  (`joinRuns` message, studioJobs.ts `joinedDataset`), one run per file named by its run label; the family's traces
  take the first file's lanes, colours and widths, the files' own traces are hidden. One undo entry (the joined
  dataset stays in the Data tab, as a sliced digital one does).
- **Undo and the palette.** Each change (a run, Show/Hide all, Colour by, the envelope, Join) is one undo entry with
  its own label. The palette lists Show every run (when some are hidden), Show/Hide the envelope band, Colour the runs
  by each other choice, and Join. The Runs part lives in the Inspector, which the phone layout shows as its sheet.

## Decisions

- The view of a family is part of the trace (`sweepView`), stored with the workspace and the autosave and read back by
  `sweepViewOf` (unknown fields dropped, indices cut to integers); absent means the defaults, so older files are
  unchanged.
- The band is not data in the document: the page runs the job (so the wait is shown) and the core draws from its
  cache, keyed by channel array, runs and transform; exports in the worker reuse it. An export before the job has
  answered has no band.
- The scale box is placed with the legend's visibility and away from it rather than inside the legend box, so the
  legend's layout and hit testing (interaction.ts) stay as they are.
- `core.ts` was 40.5 kB: the join lives in `studioJobs.ts`, the core only adds the dataset (`added`, shared with Slice to
  digital).

## Checks

- Unit tests `lib/plotter/sweepView.test.ts` (3): defaults and colouring, the stored view; each run its own path in the
  display list (X never goes back within a path, one run's level per path, hidden runs left out, the trace colour on
  request); the band only once an envelope is kept.
- Harness `ui-sweep.mjs`, areas `sweep` (8 checks) and `sweepnb` (6, Norwegian), against LTspice's
  `ltspice_step4.raw` + `.log` (fixtures/out/real, made by `npm run real`; SKIP without them):
  - the family opens with the `.log`'s values (`r=1k, r=2k, r=4.7k, r=10k`, read from the `.log` here on its own);
  - runs drawn apart: in the V(out) lane at t = 1 ms, 0 trace pixels where the line from a run's end (4 ms) back to the
    next run's start (0 V) would pass, 14 px on the 10k run's own line just above (the control);
  - envelope: 603 grid points, the core's answer (harness hook `window.__plotter.analyse`) equal to a brute-force min
    and max of the runs computed from the file to 0 (largest difference 0.0e+0), counts equal, the band drawn (about
    111 000 px change), Undo turns it off;
  - run table: 4 rows × 8 measurements equal to `computeWaveformMeasurements` per run (1e-9 relative), Copy table gives
    5 lines of 10 tab-separated fields; hiding run 2 leaves 3 rows, one Undo 4 again;
  - the `.raw` alone: `run 1…4`; Join as family on the four synthetic RC files of fixtures/sweeps.mjs: one family of 4
    runs, the files' traces hidden, one Undo shows them again.
- Fixed on the way: the core's analysis cache key (`keyString`) left out `params.sweep`, so an envelope or run table
  for some runs answered with the cached one for every run.
- `UI_ONLY=sweep,sweepnb,load,legend,export,multi,current`: 68 PASS, 0 FAIL. Full `npm run ui`: 637 PASS, 0 FAIL, 20 NOTE (1199 s). `npm run typecheck`,
  `npm test` (772 pass) and `npm run check:repo` pass. `npm run perf -- --only B-JS`: 274.8 kB gzip (budget 282 kB).
- Left open: BL234 (hover, snap and cursors read the whole record, not the run under the pointer), BL235 (Python and
  TikZ exports drew a family as one series; done, below).

## BL234 (2026-12-23): the pointer reads the run under it

The hover's value, the snap (nearest sample and the selected trace's sample) and the trace hit test read a family run
by run (lib/plotter/worker/queries.ts): each shown run is a trace of its own over the run's samples (`runTraces`, on
`traceRunView`, the views the drawing uses), searched by halving, and the run whose line is nearest the pointer is
the one read; a hidden run is not read, and the hit test no longer finds the stroke from one run's end to the next
run's start, which is not drawn. The cost per pointer move is a search and a short window per shown run (`runWindow`:
about 4096 samples in all): 3 ms on 2000 runs of 2000 samples (queriesRuns.timing.test.ts, budget 8 ms). No change
of the worker's protocol.

**Not done: cursors A and B and the linked cursor rows.** A cursor is stored as an X and a trace; the `cursors`
query has no pointer, so `resolveCursorSample` and `cursorRowsOf` still read the whole record (`traceSampleAt` on an
X that goes back). The design that fixes it: the `hover` reply's snap carries the run it snapped to (`run?: number`),
the page keeps it with the cursor (`CursorState.aRun`, `bRun`, and on an extra cursor; saved, undone and validated
with it, absent on files without it), the `cursors` request sends them, and `resolveCursorSample` and the linked rows
read `runTraces` of that run (the first shown run when the stored one is hidden or absent). That is a change of the
document, the protocol (a version step) and the page's pointer code, so it is a backlog row of its own.

## BL235 (2026-12-24): runs apart in the Python and TikZ exports

scene/sweepCode.ts writes a family as the display list draws it: each shown run a series of its own in its ramp colour,
the envelope band under them (`bandParts`, the drawn band in data units) and the colour scale (`scaleBoxes`). The
matplotlib script slices the runs out of the data file's column. The file's X is the first visible trace's, and a trace
on another X is interpolated onto it, which cannot work on an X that goes back at every run: beside a family such a trace
(and a family beside a trace that comes first) brings its own reduced points in the script (code.ts `ownRows`). The data
file's own column is BL752's, below.

The TikZ has each run reduced to the lane's columns as every series is. pdflatex runs out of memory at about 40 000
points, so a figure's families share 120 runs and 20 000 points: past them runs evenly spaced from the first to the last,
and lines without the points that lie on them. Four families of 200 runs then take half of TeX's memory. Bar and Stem take the record as before (as the drawn figure does), and so do X-Y, the histogram and the fill
between two traces.

## BL752 (2026-12-24): values read at a family's X

The interpolation of the CSV, the TSV, the script's data file and formulas across files (`alignChannelToX`) had one
cursor that only moved forward. At the second run's start it stood at the end of the other record, and went on along
that record's last piece: 25 where the record has 5, in every run but the first. Now (alignRuns.ts):

- **A plain trace on a family's X** has its value at every row, in every run. The same for a record whose X goes back
  without being a family (a sweep up and down). A record as long as the family with the same ends no longer counts as
  having its rows.
- **A family on a family with the same runs** (labels and parameter values, in order) is read run k on run k.
- **Any other family has several values at one X.** The CSV and TSV give it a column per shown run, named by the run
  (`V(out) r=1k`): X stays the first visible trace's, as before, and nothing is lost. At most 200 runs (fewer on an X
  of more than 100 000 samples, at least 4), evenly spaced, and the first column's name says `(200 of 501 runs)`. In the
  script's data file, whose columns the script counts, its column is empty: the script brings the runs' own points.
- **Formulas:** a new formula that reads a family is evaluated on the family's X, whichever file is first
  (`familyBase`); where a family has no single value the formula says so instead of giving numbers. `delay()` moves each
  run on its own.
- **The script's histogram** of a trace that is not on the file's X draws the plot's own counts.

Beyond its ends a record still holds its end values, for runs as for every trace.

Read and found right: the envelope and the run table (per run), the hover (BL234), and the alignment by correlation,
`xcorr` and `tfmag` (they refuse an X that goes back). Not right, and not changed: cursors A and B, their linked rows and
snapped tags (BL234), the Bode margins (the phase is looked up in the whole record), the delay and the measurements of
the whole record, Send to FFT (one record of all runs).
(BL758, below, put right the formulas' functions, the Bode margins and Send to FFT.)

## BL753 (2026-12-24): runs on a log X axis

A run longer than twice the lane's pixels is drawn as each column's lowest and highest value. On a log X axis the columns
of a family were equal in X, so the first decades shared one column and nearly all their detail was gone (a run of 1 to
10 000 lost its peaks at 3 and 10). The runs, the hover path and the envelope band now have columns equal in log10 X, as every
plain trace has. The band's grid past the envelope's lookup budget is still even in X (sweepEnvelope), so there the left
decades stay coarse.

There is more to draw, since the left decades have points now: 200 runs of 10 000 samples go from 351 000 to 601 000
points, 1000 runs of 5000 from 1.13 to 3.0 million. The columns' edges are worked out once per window and the axis's
logarithms once per axis, so the time stayed near what it was. Medians in turn, old / new (the ranges are of the pairs):

| family | display list, Node | whole frame, Edge | PC's load in Edge |
| --- | --- | --- | --- |
| 4 × 250 000 | 11–16 / 16–17 ms | 13.8–19 / 15.2–19.9 ms | 11–29 % |
| 50 × 20 000 | not measured | 155–194 / 157–176 ms | 15–100 % |
| 200 × 10 000 | 54–63 / 50–65 ms | 789–816 / 668–670 ms | about 100 % |
| 1000 × 5000 | 192–207 / 223–254 ms | 5157 / 3210 ms (one pair) | 96–99 % |

The two rows on a loaded PC say only that the new frames are not clearly slower. A linear axis runs the same code as before.

## BL754 (2026-12-24): fills and the X-Y view, run by run

The fill between two traces and the X-Y view took a family as one record: a straight edge or line went from each run's
end to the next one's start. In the picture, the SVG, the PDF, the TikZ and the script now:

- **Fill:** an area per shown run. With a family on one side it is between each run and the other trace; with two families of the same
  runs between run k and run k, where both are shown. In the run's own colour, or the trace's when the family is the
  other side. Two families of different runs have no pairs, so nothing is filled. The Inspector says so under
  "Fill to" (BL759).
- **X-Y:** each shown run a curve of its own, in the trace's colour as before (no ramp and no colour scale). A run hidden
  on either trace is left out. The TikZ thins the curves to the X-Y cap; each keeps its first and last sample.
- The code exports draw at most 120 areas or curves, evenly spaced; the TikZ holds 10 000 points per fill.

Bar and Stem still draw the record as one; a fill between their traces is per run too.

**Frame time with many filled runs** (BL759; `npm run perf -- --only B-PAN-FILL`: two families, 10 000 samples a run,
panned 116 frames without and with the fill in turns; Ryzen 9 7950X with other work running, two rounds):

| runs | worker's frame, no fill, p50 / p95 | filled, p50 / p95 | main thread p95, no fill | filled |
| --- | --- | --- | --- | --- |
| 2 × 20 | 6.3–7.0 / 9.2–9.5 ms | 6.7–7.3 / 12.1–12.8 ms | 6.6–8.4 ms | 5.2–5.9 ms |
| 2 × 200 | 52–71 / 84–94 ms | 81–124 / 120–282 ms | 11.9–16.0 ms | 12.7–18.5 ms |

With 20 runs the fill costs about 5 % of the middle frame and a third of the slow ones; with 200, 56–76 % of the middle
frame. Against B-PAN's 8 ms (p95) every row is over, the unfilled ones too: 40 lines by a little, 400 lines by ten times.
The page itself keeps answering 60 times a second (rAF p95 17–18.5 ms); at 200 runs a new frame comes 6 to 17 times a second.

## BL758 (2026-12-24): calculations stay in their run

**Formulas.** On a family's X a formula's function now gives each run what it gives that run opened alone (`perRun` in
alignRuns.ts; the test compares exactly that). What was found, function by function:

| function | on a family before | now |
| --- | --- | --- |
| `diff` | the samples at a run's end took the next run's first: a slope of the jump back | per run |
| `integ` | the sum went on through the jump and into the next run | starts at 0 in each run |
| `movavg`, `smooth`, `rms`, `savgol` | windows at a run's end reached into the next run | per run, shorter windows (savgol: mirrored) at its ends |
| `envelope` | as `movavg`, and its window was a 40th of the whole record | a 40th of the run |
| `lowpass`, `highpass`, `bandpass` | the filter's memory went on, and **the sample rate was the whole record's**: with N runs the cutoff was N times off, in every run | per run, each run's own rate |
| `detrend` | one straight line through all runs together | each run's own line |
| `unwrap` | a turn counted in one run was added to all after it | per run |
| `delay` | per rising stretch (BL752); runs that follow each other in X were one stretch | per run |
| `norm` | the largest value of the family is 1 | the same: one scale keeps the runs' sizes beside each other |
| the rest | sample by sample | the same |
| `xcorr`, `tfmag`, `tfphase`, `tfcoh` | refuse an X that goes back | the same |

A sweep up and down in one record is no family: its functions run along the record as before.

**Bode margins.** The step from one run's end to the next one's start counted as a crossing, and the phase (or gain) at a
crossing was looked up by a binary search in the whole record, which lands in some other run: the test's family with
margins of 15 dB and 20 dB said 0 dB. Now (bodeRuns.ts) each shown run is measured on its own, run k of the gain with run
k of the phase, or with a plain trace. The smallest margin of the runs is the margin, as with several crossings before,
and the tile, the chip and the other crossings name their run (`15.0 dB at 31.6 Hz (r=2k)`). Families of different runs
have no margin, nor has a pair without a run shown on both, and the block says so in place of "no crossing".

**Send to FFT.** All runs went as one signal over one run's time: with N runs, N times the real sample rate, so every
frequency N times too high, and a jump back in time between the runs; the X range was not used either. A send now takes
**one run** (sendRuns.ts): the first one shown, or the one chosen in the Advanced dialog's new Run list, which is there
for a family only; the choice is kept for that file while the page is open, and Quick uses it. The run stands in Quick's
button, tooltip and menu item before the send, and in the toast and the FFT tool's note after it (`V(out) (r=1k)`).
Several families with the same runs send the same run of each; families of different runs are not sent together, and the
dialog says so. Chosen over a run "under the selection", which the plotter does not have, and over a question at every
Quick send.

## BL765 (2026-12-24): every measurement reads one run

Reproduced first, with records whose answers can be worked out by hand (measuredRun.test.ts: three runs of 1000 samples at
1 kS/s, square and sine waves of 10, 20 and 40 Hz): the measurements said 40 Hz and 98 % duty (10 Hz and 50 % in run 1),
the statistics an integral of 3.495 V·s for 1.498, a fit through `y = x + 1` said `y = 2x + 2` with R² 0.18, the
harmonic table took 43 553 S/s and a fundamental of 864 Hz for 1000 S/s and 10 Hz, and cursor B read 5.25 V for 1.75.

**The run measured** (measuredRun.ts, `sweepView.run`): the first run shown, until another is chosen in "Run measured" at
the top of the dock's Measurements and Statistics, or with the palette's command. If the chosen run is hidden, the first
one shown is measured until it is shown again. The choice is stored with the trace, one undo step. Every result names its
run, so what the tool chose is seen; Send to FFT starts from the same run. A delay or an alignment between two traces of
the same runs takes the same run of both.

| what | on a family before | now |
| --- | --- | --- |
| levels, rise, fall, period, frequency, duty, slew, overshoot, settling, delay | edges of all runs in one row | the run measured |
| mean, RMS, deviation, integral, power, crest factor | integrated through the jumps back in X | the run measured |
| minimum, maximum, count | of all runs | the run's, with those of the shown runs beside them |
| curve fit: panel, curve, script | one curve through all runs | the run measured |
| rate, the table of all traces, edge counter and its estimates | whole record | the run measured |
| jump to an edge or a peak | landed in any run | the marker's own run (the nearest line to it) |
| cursors A and B, the linked rows, their dots in canvas and exports | a binary search in all runs | the run measured |
| harmonics, the FFT inset | N times the sample rate | the run measured |
| eye | all runs folded with one unit interval | the run measured |
| decoders, the digital copy | an X that goes back | the run measured |
| spectrogram, alignment by correlation | refused the record | the run measured |
| Pin peaks | hidden runs too | the shown runs |
| Y ranges and Fit Y, histogram, envelope, run table, Bode margins | over all runs, or run by run | unchanged: right as they were |

A trace without runs is handed on as it is (`measuredTrace` returns the same object), so its numbers are the same.

**Not changed:** the histogram and Fit Y count hidden runs too; the eye is measured again only when Measure is pressed
(all three changed by BL769, below).

## BL766 (2026-12-24): why a send failed, in the page's language

`handoffWhy.ts` gives each of the 13 reasons a code and its values beside the English sentence (`FftHandoffResult.why`).
The plotter words them from `plotter.send.why.<code>`; the FFT tool and every other caller get the same `error` as before.

## BL769 (2026-12-24): what reads the shown runs, and a cursor on another run

Reproduced with records of known answers (shownRuns.test.ts; on the page `ui-sweep-run.mjs` `shownRuns`: runs of 1, 2
and 3 V).

- **Histogram and its table**: count the shown runs (`shownRecord`). The table's mean, deviation and extremes are those of
  the same samples; it had shown the measured run's under a histogram of all. The matplotlib script counts the same rows.
- **Fit Y** takes the shown runs. The automatic Y range is still over every run on purpose: hiding a run does not make
  the plot jump, and showing it again never puts it outside.
- **A cursor that snaps to a run** (snap "closest") reads that run and its readout names it ("(run 3)"); the run is kept
  with the cursor (`cursors.aRun`, `bRun`). Placed without a snap, or with the run hidden, it reads the measured run. The
  cursor table's rows and the lane tags are of the measured run, which they name.
- **Eye**: the unit interval remembers its run (`eye.uiRun`, per lane too) and is measured again when another run is
  measured, in the same undo step. One the visitor typed is never replaced. An eye of a family saved before this is
  measured once more when it opens.
- Found on the way: the histogram's table was missing until a trace was chosen in the Inspector (a new figure names none,
  and `pickModeTrace` took that for "no such mode"), for every record, not only families. And another number of harmonics gave the table of the number before, because the core's cache key left
  it out; so did the spectrogram's settings of an analysis (`keyString` in core.ts).
