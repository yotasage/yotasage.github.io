# Plotter X4: notes

Run: Claude (Opus 5.5) on the workstation, worktree `wt-x4` from `plotter` at `b783bf0`, 2026-12-06, while two other
step agents used the same machine (timing rows are rough).

## What changed

### Timestamps (F44)

- `lib/waveforms/timestamp.ts`: `parseTimestampMs` reads `yyyy-mm-dd` and `yyyy/mm/dd` (with `T` or spaces before the
  time), `dd.mm.yyyy` (as Norwegian and German Excel write dates), an optional time with seconds and a fraction after
  `.` **or `,`** (Norwegian Excel: `2026-12-04 10:00:00,040`), `Z` or `±hh:mm`, and a bare time of day. Without a
  zone the time is local, as a spreadsheet means it. Impossible dates (`2026-02-30`) are NaN. The local time of a
  date and hour is cached, so a log builds one `Date` per hour, not per row.
- The streaming reader (`stream/csv.ts`), the whole-text reader (`parseDelimitedText`, pasted text) and the CSV
  mapper take a first column of timestamps as X in **seconds after the first one** and keep that first one's epoch
  second as `timeOrigin` on the dataset (`WaveformDataset`, `PlotDataset`; kept by the IndexedDB store, workspaces
  and `validate.ts`). A bare time of day gives seconds and no origin.
- With a timestamp X a line must have a readable value besides the timestamp, or it is a bad line (else a file read
  without decimal commas would pass as rows of NaN). The error card then points at the value, not the timestamp.
- `FigureConfig.xTimeOrigin` (validated in `validateFigure.ts`) is set from the opened data; `layout.ts` passes it to
  the X ticks (`ticks.ts` `timeTicks`, U4a): "2026-12-04 10:00:00 · 10:00:10 · …", the date again at day changes. It
  is not used for log X, X-Y, histogram, eye or a remapped display range, and the X label then carries no SI prefix.
  SVG and PDF exports draw the layout's ticks, so they show the clock times; the code exports keep seconds.
- A second timestamp file opened with the first (or added later) is lined up in clock time by its traces' `xOffset`
  (its origin minus the figure's).

### Names by file (F49)

`relabelClashes(traces, datasets)` in `lib/plotter/defaults.ts`: a channel name opened from two or more files gives
every trace still carrying its automatic label `name (file)`: the file's base name (`runLabel`), else its full name,
else a number. A label the visitor typed is kept; a name that no longer clashes goes back to the bare name. It runs
on opening, on adding one signal and on Add all. `buildChannelTraceConfig` no longer appends the run label whenever
there are two datasets (it did so even without a clash).

### Smart defaults (D24, ux.md §5)

`ingestWithDefaults` in `lib/plotter/defaults.ts` replaces `mergeParsedDatasetsBatch` and `buildIngestedFigurePatch`
(removed from `usePlotterStudioHelpers.ts`). Opened over the start screen or an example (a new workspace):

| Data | Layout |
|---|---|
| one unit (or none) | one axis |
| two units | left and right axis (`autoDualY`; lanes when it is off) |
| three or four units | a lane each (`subplotMode: 'stacked'`) |
| five to eight units | lanes with a left and a right axis each; more share lane 4's right axis |
| dB with deg/°/rad (AC sweeps: SPICE `.raw`, Touchstone) | Bode: magnitude lane over phase lane, other units below; log X from the reader |
| any digital channel | digital mode (digital lanes over the analog lane, analog by unit on left and right) |

Line width by points in the dataset: ≤ 2 000 → 2 px, ≤ 100 000 → 1.5 px, more → 1 px. Axis labels come from the
channels (`axisLabel`: the channel's name with its unit when alone, else a quantity word such as "Voltage [V]",
"Magnitude [dB]"), so an example's labels no longer stay on a file's plot. The first 8 channels of each dataset are
shown, as before; colours from the theme's palette (U6b).

Added to an open plot: a unit already shown goes to its axis or lane; a new unit takes the free right axis of a
single plot, or the next lane of stacked ones; the plot is not rearranged.

### Import errors (ux.md §5, D29)

P4b's card already gave file, line, column, the problem, what was found and the fixes. X4 adds: the note of skipped
lines counts both lines too short **and lines with no readable value** (before, a file whose bad lines were Excel
error values in every cell said nothing after "Skip lines").

## The defaults table (`check-defaults.mjs`, in `npm run check`)

Summary: `mode; lanes (L = left axis units, R = right, D×n = digital lanes); width classes; flags`.

| Example or fixture | Opens as |
|---|---|
| rlc-corners | line; L[V]; normal,custom |
| serdes-eye | eye; L[V]; custom |
| mixed-vcd | digital; D×5 \| L[V]; custom |
| bode-filter | line; L[dB] R[deg]; custom; logX |
| sensor-fit | scatter; L[V]; normal |
| spice-diffamp | line; L[V] R[A]; bold,custom |
| gen-csv-messy (skip fix) | line; L[s] \| L[V] \| L[mA] \| L[°C]; normal; clock |
| py_excel_no.csv | line; L[V] R[A]; bold |
| gen-xy-500k | line; L[]; fine |
| gen-1M-2ch | line; L[]; fine |
| gen-vcd-large | digital; D×8; fine |
| ltspice_tran.raw, ngspice_tran_ascii.raw | line; L[V] R[A]; normal |
| ltspice_ac.raw, ngspice_ac_binary.raw, ngspice_ac_ascii.raw | line; L[dB] \| L[deg]; bold; logX |
| py_savez.npz | line; L[V] R[A]; bold |
| py_int16_stereo.wav | line; L[FS]; bold |

The examples are built by hand (their own widths and the Bode example's dual Y); their rows record what they open
as. Plus F44 (gen-csv-messy: 4 999 rows 10 ms apart from 2026-12-04 10:00:00 local, one 20 ms gap at the skipped line
1042; ticks `2026-12-04 10:00:00 · 10:00:10 · 10:00:20 · 10:00:30 · 10:00:40`) and F49 (py_savez + py_savez_compressed,
together and one after the other: `v (py_savez)`, `i (py_savez)`, `v (py_savez_compressed)`, `i (py_savez_compressed)`).

## Checks and numbers

- `npm run typecheck`, `npm test` (463 pass; new `lib/plotter/defaults.test.ts`: timestamps, the reader's origin,
  each layout rule, F49 and clock-time offsets), `npm run check:repo` pass.
- Harness `npm run check`: 179 PASS, 0 FAIL, 7 SKIP, 14 NOTE (the first run had one F55-type timing FAIL, "worker:
  slices on gen-10M-4ch … 18.8 ms", with three agents on the machine; the rerun passed).
- `UI_ONLY=import,importnb,load,loadnb,open,rtb npm run ui` (Edge, ports 3036/3037): 60 PASS, 0 FAIL, 3 NOTE. ui-open's
  F44 XFAIL is now a plain check (gen-csv-messy draws a trace after the skip fix).
- Full `npm run ui` in Edge (ports 3036/3037): 381 PASS, 0 FAIL, 0 XFAIL, 6 NOTE, 387 checks in 624 s (F44 no longer an expected failure).

## Left and limits

- A line whose **first** field starts with `#` (an Excel error value in the first column) is a comment line to the
  readers, so it is dropped without being counted. Error values in other columns are counted.
- A channel with unit `s` beside a timestamp X (gen-csv-messy's "Tid [s]") gets a lane of its own; it is a real
  column of the file, so it stays.
- Digital lanes are for channels the readers mark digital (VCD); a CSV column of 0/1 values is analog. Telling them
  apart needs the samples (a data-core job), left for later.
- Axis quantity words are English ("Voltage [V]"), as the examples' labels are; a single channel's own name is used
  when it is alone, in the file's language.
- Readouts, cursors and the data table still show X as seconds after the origin; only the X ticks show clock time.
- The CSV mapping dialog still converts timestamps to seconds on its own path (now with the same parser and origin).
