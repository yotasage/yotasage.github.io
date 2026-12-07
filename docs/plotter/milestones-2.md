# Plotter: steps, part 2 (U, X, E, N, R)

Part 1 (harness, S, B, P) and the rules that apply to every step are in [milestones.md](milestones.md). Status lives in [plan.md](plan.md).

UI steps are page steps: give them less than seems to fit (agent-workflow.md). Each U-step runs `npm run shots` and the coordinator compares the set with the previous one before the commit. Every step that touches a file near 40 kB splits it (F37) and updates [modules-page.md](modules-page.md). Every step follows the install-ready rules of [architecture.md](architecture.md) §11 and the per-figure state rule (D41). Every new reader follows [security.md](security.md) I1–I6.

## Phase 3: the studio UI

### U1: Studio shell and design tokens (page)

The plotter's own tokens ([design.md](design.md) §2, D14) in a new `styles/PlotterTokens.module.css` (or a global file scoped to the plotter root), mapped from the site's theme choice; the shell of design.md §3: full height, regions, splitters with double-click collapse, dock, status line placeholder, breakpoints, fullscreen; the site footer below the shell. Split `PlotterTool.tsx` (40.7 kB) into the shell, the state hook(s) and the panels' wiring.

**Done when:** at 1440×900 the shell fills the window and the canvas is at least 60 % of the window area (S0 measured the start, F25); panel sizes survive a reload; the matrix shows the shell in all themes and widths; no raw colour values in the plotter's CSS outside the token file; `npm run verify` passes.

### U2: One Inspector (page)

Merge the left and right Inspectors and the footer bar into the contextual Inspector of design.md §5–6; the floating bar keeps only quick actions that open the Inspector; remove the second `StyleAndAxesPanel` (F16); mode settings appear with their mode; the plotter's own select and `ColorSwatchPicker` replace native controls (F27). Split `TracesAndInspectorPanel.tsx` and `RightInspectorPanel.tsx` by section.

**Done when:** every row of design.md §5 has exactly one home (a harness check counts the mounted copies of each control by `data-testid`); every setting that existed before U2 is still reachable (a list made at the start of the step, checked at the end); F16, F22, F27 closed; `npm run verify` passes.

### U3: Toolbar, duplicates, status line, icons (page)

The single-row toolbar of design.md §4; remove the remaining duplicates of design.md §5 (F23); one status line instead of the two hint strips (F24); one icon module (F35); tooltips with keys from one key table (prepares X3).

**Done when:** no second toolbar row at 1024 px and above; F23, F24, F35 closed; `npm run verify` passes.

### U4: Axes, readouts, typography, motion (engine + page)

Tick and label rules, pixel-aligned lines, axis value badges, measurement chips, minimap scrim and handles (F20), scrub glyph only on hover or focus (F28), the motion of design.md §8 with reduced motion respected. From P3c3b: the last frame also moves for Y and log-X changes during gestures (today only linear X moves until the new frame arrives).

**Done when:** unit tests cover tick labels (shortest distinct decimals, SI prefixes, no overlap at 200–2000 px axis lengths, timestamps across a day change); B-PAN and B-HOVER still pass; the matrix shows the new axes; `npm run verify` passes.

### U5: Phone layout and touch (page)

design.md §9 and ux.md §10: plot first, bottom sheets, two-finger pan and zoom, one finger for the active tool with Cursor as the default (D30), 40 px targets (F26).

**Done when:** at 390 px the plot is visible without scrolling and fills at least 60 % of the height; scripted touch gestures (pinch, two-finger pan, one-finger cursor drag that does not pan, long press, double tap) pass in the harness's mobile emulation; B-PHONE passes in emulation; `npm run verify` passes.

### U6: Accessibility and High Contrast (page)

ux.md §11: focus order, keyboard access to canvas items, the canvas text alternative and live region, contrast in all three themes, High Contrast palette (F40).

**Done when:** an automated accessibility scan (axe-core in the harness only; MPL-2.0, not served, so no licence question for the site; S0 confirms) reports no serious issues on the matrix states; a contrast check of the canvas palettes passes; every toolbar action works by keyboard; `npm run verify` passes.

**Checkpoint 2.** The owner compares `plotter` with `main` and decides; nothing is merged while both runs go on (plan.md "Two runs side by side"); the owner uses the plotter on the PC and the phone and looks at the screenshot sets.

## Phase 4: first impression and flow

### X1: Start screen and recent files (page)

ux.md §6 with the `recent` store of architecture §9 and thumbnails made at open time (F43).

**Done when:** opening a file adds it to recent files with a thumbnail; reopening from the list restores the data without the original file; "Continue where you left off" restores the last session; B-START passes; `npm run verify` passes.

### X3: Keys, wheel, palette, inline editing (page)

The key map of ux.md §3 from one table (`lib/plotter/keys.ts`) driving the handler, tooltips and the shortcut sheet; Space-pan; the wheel rules of ux.md §2 (D38: every wheel action needs a modifier); plotter commands registered with the site palette and the plotter's own Ctrl+K removed (F21, F29); inline editing on the canvas for text boxes, arrow labels and marker labels.

**Done when:** a harness check presses every key in the table with the pointer inside and outside the plot and gets the same action; plain wheel events over the plot and its axes change no limits (only the hint appears); Ctrl, Shift and Alt wheel do what ux.md §2 says; Ctrl+K opens the site palette with plotter commands; inline edits are one undo entry each; `npm run verify` passes.

### X4: Import errors and smart defaults (engine + page)

ux.md §5: error panels with line, column and fixes; skipped-line counts; timestamps with decimal-comma fractions as Norwegian Excel writes them (F44); traces named by file when channel names clash (F49); defaults by unit, AC data as Bode lanes, digital lanes, palette, line width by density (D24).

**Done when:** each messy fixture gives the expected message and fix; each example and fixture opens with the expected lanes and axes without a click (a table in the harness); `npm run verify` passes.

## Phase 5: export

### E1: Shared figure description (engine)

`lib/plotter/scene/` (architecture §10): the semantic figure and the display list; the canvas renderer draws the display list. Read `exportSvg.ts`, `exportPdf.ts`, `exportCode.ts`, `engine.ts`, `engineExtras.ts` in parts.

**Done when:** the canvas draws through the display list with no visible change in the matrix and no budget lost; unit tests cover each feature's entry in the semantic figure; `npm run verify` passes.

### O1: The owner's requests of 2026-12-07 (engine + page; whenever it fits)

Asked by the owner after trying the plotter (2026-12-07); no rush: run it where it fits best (items 2 and 3 go well with N1b's readers, item 5 with the FFT handoff), split into parts if needed:

1. **Fit Y to the selected trace, and Fit Y to all traces**, each over either **the X range in view** or **the whole X axis** (four commands, or two with a range choice that is remembered). Read as Y auto-scale (zoom to fit), not curve fitting; ask the owner in one line if the step is unsure. In the View group's Fit menu, the key table and the site palette; one undo entry each; animated as U4b's Fit.
2. **Sampling rate in a trace's statistics/info**: the rate when the time axis is uniform (from `TimeAxis.uniform`, with the step), otherwise "average rate" with min/max step and a note that the samples are not evenly spaced.
3. **Dataset info dialog**: right-click a dataset (and a menu item / key for keyboard and touch) opens a modal with everything known about the file: name, size, format, reader, rows, channels, time axis (start, step or average, uniform or not), precision, time origin, the file's own header fields (for RTB2000 every `<Prop>` of the `.BXM`/`.FXM` with its unit, `FWVersion`, `DataFormat`, byte order) and the likely instrument ("Rohde & Schwarz RTB2000 series, firmware 02.202" from the header signature; other readers state what their header names). Readers keep their header metadata on the dataset (stored with autosave, validated on read).
4. **Pairs by drag and drop**: dropping a `.BXM`+`.BIN` or `.FXM`+`.FLT` pair together reads it as one dataset (N1r-b built this: check it in a ui area with a real drop of two files, fix if not); when only one of a pair is dropped, the missing-file card offers a **drop zone** as well as the file picker.
5. **Send to FFT says what it sends**: the menu item, its tooltip and a short confirmation state which trace (the active one), which range (the X range in view or the whole trace) and how many samples, at what rate; if the choice is not obvious, let the visitor pick trace and range in a small popover before sending.
6. **Send to FFT opens a tab, not the same window** (owner, 2026-12-07): the plotter stays open; the FFT tool opens in a new tab, and if a tab or window with the FFT tool is already open, that one receives the dataset and no new tab opens (for example a named target with `window.open(url, 'ys-fft')` plus a `BroadcastChannel` the FFT tool listens on, the data still handed over in memory or IndexedDB on this device, never in the URL; the FFT tool shows what it received and from which trace). This is the owner's exception to architecture.md §11 rule 4 (`window.open` only for downloads); both tools must keep working when the other is closed.
7. **Send to FFT sends every sample; reducing is optional** (owner, 2026-12-07, step O1d): the 65 536-sample cap (`MAX_HANDOFF_SAMPLES`, from the old sessionStorage path) and its reduction by linear interpolation without a low-pass filter (which aliases content above the new Nyquist frequency into the spectrum) go. Evenly spaced samples are sent whole, as typed arrays over the channel or through IndexedDB for a new tab (never sessionStorage or the URL); the FFT tool's own caps (2 097 152 rows on import, FFT length 1 048 576) are raised to the plotter's byte budget and long records are averaged (Welch) in its worker. The Send popover offers "Reduce to N samples" as an option, by proper decimation (anti-alias low-pass filter, then every k-th sample); samples that are not evenly spaced must be resampled, and the popover says so and lets the visitor pick the rate. The FFT tool's note says whether and how the data was reduced. Check: a 10M-sample uniform trace arrives whole and its spectrum's peaks equal those of the same file opened in the FFT tool; a tone above the reduced Nyquist frequency does not appear as an alias after "Reduce".
8. **Quick and advanced Send to FFT** (owner, 2026-12-07, step O1d): both in the toolbar (File group or beside it, as fits the row at 1024 px) and in the plot's right-click context menu (and the trace's, where one exists), in the key table and the site palette. **Quick** sends at once with no questions, as today: the active trace, the range last chosen (the X range in view by default), every sample (item 7). **Advanced** opens a dialog to configure what is sent: the trace, the range (in view, whole trace, between cursors A and B, or typed start and end), keep every sample or reduce to N samples by decimation, the rate for samples that are not evenly spaced, and a live summary (samples, rate, duration, size) before Send; its choices are remembered for the session and Quick then uses the same range. (Coordinator's reading of "quick does as today": one click, no popover; item 5's popover becomes the Advanced dialog.)
9. **Differential pairs and several traces to the FFT tool** (owner, 2026-12-07, step O1e): a send replaced the dataset received before, and one trace a send means the FFT tool's Diff (A − B with the common-mode monitor) and CM modes, which need both signals as columns of one dataset, cannot be used. Advanced Send to FFT takes several traces, or a "Differential pair" with P and N, sent as one multi-column dataset on a shared time base (exact when the axes match, as two channels of one capture do; otherwise resampled onto a common grid with an anti-alias filter, said in the note); a pair opens in Diff mode with the CM monitor. A send adds a dataset to the FFT tool instead of replacing the last one (Replace is an option); Quick adds too. Check: two channels sent as a pair give the same Diff spectrum and CM monitor as a two-column file with the same samples opened in the FFT tool; two Quick sends leave two datasets.

**Done when:** each item has a ui check (EN and NB), item 1 over view and full range for one and all traces (Y limits match the data's min/max with the usual margin), item 3 on the owner's committed RTB excerpts; `npm run verify` passes.

### O2: Edge and period counter; the eye's unit interval (owner, 2026-12-07; engine + page)

Asked while measuring the owner's RTB captures WFMSS16 (C3), WFMSS17 (C4) and C3 − C4 (50 kHz, 400 periods in 8 ms):

1. **Edge counter calculator**: count rising and/or falling edges of any trace (formula traces such as C3 − C4 included) over the view, the whole trace or A–B, with either one threshold plus a margin (hysteresis band) or a high and a low threshold (Schmitt); results: rising and falling edges, complete periods, mean/median/min/max period and its spread, frequency, duty cycle, and the edge times as a list to copy; in the dock's Calculator (or a tab beside it), sliced in the data core for 10 M samples; EN and NB.
2. **Estimates without settings**: the same counts with automatic thresholds (the 5 %/95 % levels, midpoint, 10 % hysteresis) in the Statistics tab, and between cursors A and B in the cursor/scope measurements.
3. **The eye's unit interval**: the eye shows nothing useful unless its UI equals the signal's period, and the owner could not find the setting (2026-12-07). The eye defaults its UI to the trace's measured period (from item 1's median rising-edge period) when it opens, offers "Use measured period" and "Align to an edge" (trigger offset at a rising edge), and says when the UI does not match (edges smeared across the eye). The mask (owner's screenshot, 2026-12-07, a 50 kHz sine folded at its full 20 µs period): `buildEyeMaskPolygon` centres it on `eyeCenterPhase` (else mid-UI) and midway between the high and low means, which with one period per UI puts it on the crossing, so it fails by design and confuses; the eye offers the half-period UI for clock-like signals (rising and falling halves overlaid, the opening between them), places the mask in the measured opening (the widest vertical gap between the crossings) or hides it with a note when no opening exists, and the "MASK FAIL (n)" badge is no longer drawn under the legend.

**Done when:** on the owner's WFMSS16, WFMSS17 and their difference (read by exact path in the harness, skipped where missing) the counts equal an independent count (rising 400, 399 and 400 with the auto thresholds, 2026-12-07); a generated square wave with known edges and noise counts exactly with hysteresis and over-counts without; the eye of WFMSS16 opened with defaults shows one clean period; `npm run verify` passes.

### O3: Every calculation shows that it is working, with its progress (owner, 2026-12-07; engine + page)

The owner (2026-12-07, during O2): "When the tool is performing any calculations, that should be shown anywhere clearly. If possible, also show the progress." and "And while loading files, and similar. Let people know what they are waiting for and give them a sense of how long it might take." So every wait says **what** is happening in plain words ("Reading WFMSS16.FLT (40 MB)", "Counting edges of C3 − C4", "Building the PDF"), **how far** it is (bar or percentage, with the units it counts: MB read, samples scanned, pages drawn) and **how long** is left (an estimate from the rate so far, shown once it is steady, e.g. after ~1 s, rounded: "about 5 s left", "under a minute"; no estimate where the work is not countable). Every job the data core runs for the page (analyses: measurements, delay, eye, stats, fits, edges, peaks, Bode margins, matrix; formula traces; digital slicing; exports and their preview; Send to FFT and the FFT tool's receiving and analysis; workspace and autosave restore; file loads and RTB pairs, whose load panel already shows progress but gains the file name, MB of MB and the time left) reports that it is running and, where the work is countable, its fraction done (samples or items processed / total, from the sliced job's own position; `JobQueue` passes it on in the replies at most every ~100 ms). The page shows it in two places: where the result will appear (the dock tile, chip, dialog or panel: marked busy, `aria-busy`, a "Computing …" line with a bar or percentage, never stale numbers shown as current), and once for the whole page on the status line (what is running, e.g. "Edge count 42 %", and how many jobs when several run; a click or key cancels the longest one where cancelling is safe). Jobs under ~150 ms show nothing (no flicker); indeterminate jobs show a moving bar. EN and NB; Reduced Motion gives a static bar. O2b's busy state of the edge counter is the first user and is reused, not duplicated.

**Done when:** a ui check per kind of job on a 10 M-sample trace (and a 40 MB file load) sees what is being done, the busy state, a rising percentage and a time-left estimate within a factor of two of the time actually taken, then the result with no busy state left; short jobs show nothing; the status line names the running job in EN and NB; cancel stops a long job and the page says so; B-PHONE and the slice budgets still pass; `npm run verify` passes.

### O4: Clock time across datasets; day marks (owner, 2026-12-07; engine + page)

The owner opened the HMC8012 logs A0.CSV (12-05 14:59:32 → 12-07 06:10:17) and B0.CSV (12-05 23:18:38 → 12-07 14:13:11) together and asked to align them by their timestamps or an edge, and for the X axis to show clock time ("2026-12-05 14:59:32", or "14:59:32" with a mark where a new day starts). Today each dataset's X is seconds after its own first row and the figure has one `xTimeOrigin` (X4), so two logs both start at 0 and only one origin labels the axis.

0. **Bug first (owner, 2026-12-07):** with A0 and B0 opened after other data (here: the same logs read before N1d-6 and restored by autosave) the X axis shows 0k–140k seconds, not clock time: `ingestWithDefaults` (lib/plotter/defaults.ts) takes the origin only when the open replaces (`prev.xTimeOrigin ?? null` when adding), so datasets added to a figure without an origin never get one. Adding datasets with an origin to a figure without one sets the origin when no shown dataset is in seconds only; otherwise the X axis stays in seconds and a note offers "Show clock time" (which hides or offsets the others as item 1 says). A ui check opens a WFMSS CSV first, then A0 and B0.
1. **Align by clock time, automatically**: datasets that keep a `timeOrigin` (HMC logs, timestamped CSVs) are placed on one clock axis when opened together or added: each dataset's X offset is its origin minus the figure's (the earliest), applied as N4's X-offset transform (undoable, exported, kept in workspaces), so A0 and B0 overlap from 12-05 23:18:38 to 12-07 06:10:17; a toggle "Align by clock time" (on by default when every shown dataset has an origin) and a note when one has none (seconds only). Data without an origin is never shifted.
2. **Clock-time axis everywhere it applies**: the X ticks show clock time (U4a's `timeTicks`) in every lane layout, the digital/mixed layout of the HMC logs included, the cursor readouts, the status line's A/B readout, the hover badge and the dataset info say clock time ("2026-12-05 23:18:38.997") with Δ in seconds. **Switch between a time axis and a regular axis** (owner, 2026-12-07: "It must be possible to change between a time axis and a \"regular\" axis"): an "X axis: Clock time / Seconds from start" choice in the X axis settings (Inspector), in the X axis's right-click menu and in the site palette, shown whenever a dataset has an origin; one undo entry, kept in the figure (saved files, workspaces, autosave, validated), the view kept on the same samples when switching; exports follow the choice.
3. **Day marks**: a thin vertical line with the date ("Sat 2026-12-06") at every local midnight inside the view, under the traces and in exports, besides the date on the first tick and at day changes; hidden when the view spans more than ~60 days (the ticks are dates then).
4. **Ways out of every automatic choice** (owner, 2026-12-07; ux.md §1 "No forced modes"): the clock-time axis, the alignment and the layout the HMC logs open in (digital lanes for the flag channels, N1d-6) each have a visible control where they show to undo or change them (and undo); check the other automatic choices the plotter makes on opening (Bode lanes, digital lanes, log axes, the eye's measured UI, presets) for a reasonable way out and add one where missing, each with a ui check.
5. **Align on an edge** is N4 (ux.md §8: a trigger edge with level and slope, or cross-correlation); O4 builds the shared X-offset transform N4 then uses, so N4 follows O4.

**Done when:** A0 and B0 opened together share one clock axis (a sample at 2026-12-06 00:00:00.997 in each at the same X within 1 ms), the ticks read "2026-12-05 23:20" … with day marks at both midnights, in the digital layout too; toggling the alignment and undo work; switching Clock time / Seconds from start changes the ticks, readouts and exports and back, undoable, and survives a reload; the exports show the same ticks and marks; EN and NB; `npm run verify` passes.

### E2: Exporters on the description; parity (engine)

SVG, PDF, PNG from the display list; TikZ and matplotlib from the semantic figure; scientific fits and residuals, insets, fills, decoders, all cursors, eye heatmaps, outside legends, arrowheads, text box styling (F19). The parity matrix test: every feature × every format. From P3c3b: exports run in the data worker but in one go (up to ~234 ms on `gen-10M-4ch`), so hover and frames wait; run them as sliced jobs like the analyses (P3b4).

**Done when:** the parity matrix is green (features a format cannot express are listed with the reason and a note in the export dialog); the generated Python runs with the matplotlib on the owner's PC and the generated TikZ compiles where `pdflatex` exists (skipped with a note otherwise); X1–X5 still pass; B-EXPORT passes; `npm run verify` passes.

### E3: Publication presets and live preview (page)

ux.md §9: presets, sizes in points, the LaTeX-look fonts of D40 (CMU Serif, STIX Two; read each licence file, add to `/licenses`, self-host under `public/fonts/`), live preview that equals the file, remembered preset, one-click bundle.

**Done when:** an IEEE single-column PDF is 3.5 in wide with 8 pt text when measured in the file; the fonts embed in PDF and SVG exports; the preview and the exported PNG match pixel for pixel at 1×; `npm run verify` passes.

**Checkpoint 3.** The owner compares `plotter` with `main` and decides; nothing is merged while both runs go on; the coordinator runs the benchmark again (research.md §6).

## Phase 6: data and analysis (D42)

### N1a: File formats: research

For Keysight `.bin`, Tektronix `.isf` and `.wfm`, Rigol `.wfm`, MATLAB `.mat` v5 and v7.3 (HDF5), HDF5, NI TDMS and Parquet: the published specifications, open-source readers to check against (licence of each; used only in the harness, never copied into the site), sample files whose licence allows testing (downloaded by the harness into a git-ignored folder, never committed), and libraries for the site (for example a pure-JavaScript Parquet reader and an HDF5 reader in WebAssembly; licence, size, self-hosting). MATLAB on the workstation writes `.mat` v5 and v7.3 fixtures; Python writes HDF5, Parquet and TDMS with `h5py`, `pyarrow` and `npTDMS` (approved installs I2–I4 in plan.md); reference readers for scope files likewise (I7).

Also **Rohde & Schwarz RTB2000** (the owner's RTB2004; owner, 2026-12-06): header and data in pairs, `.BXM` + `.BIN` (`DataFormat` UINT16, ADC codes) and `.FXM` + `.FLT` (REAL32, volts), and the scope's CSV (`in s,C2 in V`). The owner's captures are listed in [test-files.md](test-files.md) ("Owner's oscilloscope captures"), with what the coordinator found in the headers; N1a confirms the rest from R&S's manual (other `DataFormat` values such as 8-bit codes, `MSBFirst=1`, `InterleavedTraceCount` > 1 and `MultiChannelExport`, digital channels and math or reference sources) and writes big-endian and multi-channel examples if the manual is unclear, as synthetic fixtures made by the harness from the documented layout.

**How a file is recognised** (coordinator, 2026-12-06; no device menu): by its content, the extension only a hint, as the PCB viewer's `lib/pcb/detect.ts` does. Most scope formats carry a signature (a magic number, a text header such as Tektronix's `:WFMPRE:`, R&S's `<Database … SaveItemType="Data">` with `ReferenceCurveAttributes`, or a vendor's CSV header line), and each reader checks the header's own consistency (sizes against the file size, known field values) before it claims a file. A data file with no header of its own (R&S `.BIN`/`.FLT`) is read only through the header it is paired with by name; alone it is refused with a message naming the header file it needs. A file that no reader claims, or that two claim, gets the import error card (D29) with **Read as raw samples**: sample type, byte order, offset, channels, sample interval and scale, as a last resort that is never chosen silently. N1a lists each format's signature and which models and firmware share it (for R&S: whether RTM, RTA and RTH write the same pair as the RTB).

**Done when:** `notes-N1a.md` lists per format: signature and the models that share it, spec source, fixture source, reference reader, site library (or own reader) with licence, and the split of N1b/N1c.

### N1b: Scope binaries and MATLAB v5 (engine)

Own readers in `lib/waveforms/` for the scope formats and `.mat` v5 (numeric arrays, structs of channels), in the worker, streamed where the format allows.

The R&S RTB2000 pairs are read as one dataset per pair: opening both files together (drop, Open, recent files) pairs them by name; opening only one says which file is missing and offers to pick it (the bytes of the 40 MB data file never leave the device, as with every file). The time axis is start and step (`XStart`, `(XStop − XStart)/(RecordLength − 1)`), the samples are written at the chosen precision while they arrive (P4a streaming), and the channel name and unit come from `Source` and the `Unit` attributes.

**Done when:** every fixture reads to the values the reference reader gives (exact for integers, within 1 ulp after scaling); hostile fixtures stop at the caps (I3); the FFT tool can open the new formats; the owner's `WFMSS02.BIN`/`.BXM` matches `WFMSS02.CSV` (the same capture) within the CSV's printed digits and its time column within 1e-18 s, and the 40 MB `.FLT` and `.BIN` files meet B-OPEN-RAW; the committed excerpts and the generators of [test-files.md](test-files.md) ("Kept in the repo") are in place and checked by `npm run check`; `npm run verify` passes.

### N1c: HDF5, MATLAB v7.3, TDMS, Parquet (engine)

The libraries chosen in N1a, lazy-loaded (D12) and self-hosted; channel picking through the existing mapping dialog when a file holds many datasets.

**Done when:** as N1b, plus the libraries on `/licenses` and B-JS unchanged for visitors who never open these formats.

### N1r: Rohde & Schwarz RTB2000 files, early (engine + small page part)

Run right after P5 (owner, 2026-12-06: the owner has captures to look at; the coordinator chose the place, because the P4a streaming readers it builds on are fresh and it hardly touches the page that U1–U6 redesign). The RTB2000 part of N1a and N1b, done ahead of them: the research is the format notes in [test-files.md](test-files.md) ("Owner's oscilloscope captures") checked against R&S's RTB2000 user manual, the reader and pairing as N1b describes, recognition by content as "How a file is recognised" above, the committed excerpts and generators of test-files.md ("Kept in the repo"), and the scope's CSV recognised (channel and unit from `in s,C2 in V`). The "Read as raw samples" fallback waits for N1b. N1a and N1b later skip what N1r did.

**Done when:** as N1b's "Done when" for the RTB2000 formats; the page opens a pair dropped together, names the missing file when one is opened alone, and opens the scope's CSV with its channel name and unit (a ui area in English and Norwegian); B-JS stays ≤ 282 kB; `npm run verify` passes.

### N1d: The owner's lab instruments (research, then engine; owner, 2026-12-07)

The owner asked for files from the lab's instruments where they make any (2026-12-07): Keysight N9322C (spectrum analyser), R&S ZNB 8 and PicoVNA 108 (VNAs), Tektronix RSA306B with SignalVu-PC (real-time spectrum analyser: trace CSV, IQ `.tiq`, streaming `.r3f` / `.r3a`+`.r3h`, `.mat`), R&S HMC8012 (multimeter) and HMC8042 (power supply) logging to CSV on a USB stick, R&S HMF2525 (function generator: arbitrary-waveform files, marginal); R&S SMB100A and the AimTTI EX752M and EL302RT write no measured data from the instrument (coordinator's first reading, general knowledge, to be confirmed). Formats are recognised by content as N1a's table does (D29); frequency-domain data (traces, Touchstone, already read) open with a frequency X axis.

1. **N1d-1 research** (one agent, notes-N1d.md, under ~10k tokens): per instrument, what it saves (from the maker's manuals and programmer guides), each format's signature and layout, public sample files with their licence (downloaded by the harness as N1b-1's set, pinned with SHA-256), reference readers (harness only), and which formats are worth a reader. Without the owner's files, a format is built only when its layout is documented and a public sample exists; the rest waits for the owner's example files (owner, 2026-12-07: "we can wait until I acquire some example files").
2. **N1d-2…** readers as the research decides (likely: the RSA306B `.tiq` and `.r3f`/`.r3a`+`.r3h` as IQ or real samples, the spectrum analysers' trace CSVs with their header blocks into the dataset `source` record of O1c, the HMC logging CSVs with their timestamps).
3. **N1d-6: the owner's real files** (owner, 2026-12-07; run after O3a): the HMC8012 logs `B0.CSV`, `A0.CSV` and the RTB2004 two-channel CSV `WFMSS01_VIS.CSV` (test-files.md; exact paths, never searched). Check N1d-4's reader on them against an independent count and parse in the harness (rows equal `Actual Count`, first and last values and times, the clock time across two midnights, the header into `source`); the flag `Overrange ` sits on rows whose value is a number, so a flagged row keeps its value (coordinator's decision, 2026-12-07: not a gap; the flag becomes a digital channel "Overrange" beside the reading, and a warning gives the count of flagged rows) unless the value is not a number. The RTB CSV opens as two channels C3 and C4 in V with the RTB's instrument guess, its 4.8 ns step uniform. A ui check opens each (EN and NB), a Send to FFT of C3 and C4 as a pair works, and the dataset info dialog shows the header fields.

**Done when:** each format read matches a reference reader or the maker's documented example within its printed digits; the dataset info dialog names the instrument; `npm run verify` passes.

### N2: Sweeps and corners (engine + page; BL221)

Stepped SPICE runs (LTspice `.step`, ngspice `.step`/`alter` runs, several `.raw` files of one circuit, and the existing corner examples) shown as a **family**: runs grouped under one trace, colour by the stepped parameter (a sequential ramp with a legend scale), show or hide runs, an envelope band (min and max across runs), and a table of each run's measurements against its parameter. *Interpretation by the coordinator of Sonnet's "sweep/corner features"; the owner may correct it.*

**Done when:** an LTspice `.step` fixture (made by LTspice on the owner's PC) opens as one family with the right parameter values; the envelope equals a brute-force min/max; the measurement table matches `measurements.ts` per run; `npm run verify` passes.

### N3: Linked cursors across lanes (page)

ux.md §7: vertical cursors span every lane and show each lane's value; deltas per lane.

**Done when:** values at the cursor equal `sampleAtX` per lane in a harness check; `npm run verify` passes.

### N4: Compare and align captures (engine + page; D35, BL215)

ux.md §8: align on an edge or by cross-correlation; the difference trace; cross-correlation and transfer function H(f) also as formula functions (shared code).

**Done when:** a fixture pair shifted by a known delay aligns within one sample; H(f) of a generated RC filter matches the analytic response within 0.1 dB up to 0.4 × the sample rate; `npm run verify` passes.

### N5: Several traces in Histogram and Eye (engine + page; BL219)

Translucent histogram overlays with mean and σ per trace; eye diagrams of several traces in lanes side by side with their own masks.

**Done when:** per-trace statistics equal `computeStats`; exports show every trace (parity matrix row added); `npm run verify` passes.

### N6: Bode gain and phase margins (engine + page; BL222)

Cursors at the 0 dB crossing and the −180° crossing on the Bode layout of X4, with gain and phase margin readouts.

**Done when:** margins of generated second- and third-order loops match their analytic values within 0.1 dB and 0.5°; `npm run verify` passes.

### N7: Spectrogram and harmonic table (engine + page; BL213)

A spectrogram mode (STFT in the worker, window and overlap settings, colour scale) and a harmonic and peak table for the FFT inset (THD, SFDR).

**Done when:** a chirp fixture shows its line at the right frequency per time slice; THD of a generated signal with known harmonics matches within 0.1 dB; B-PAN holds in spectrogram mode; `npm run verify` passes.

### N8: Error bars and ±σ bands (engine + page; BL214)

Error bars from a chosen column or a constant, and ±σ bands from a running window or across sweep runs (N2); in every export.

**Done when:** bands equal a brute-force computation; the parity matrix has the rows; `npm run verify` passes.

### N9a: Density view: research

WebGL2 in the worker on `OffscreenCanvas` (General knowledge: supported where `OffscreenCanvas` is), accumulation approach, colour maps, fallback where WebGL2 is missing, and how the eye persistence moves onto it.

**Done when:** `notes-N9a.md` names the approach, the fallback and the budget.

### N9b: Density view and GPU eye persistence (engine + page; D11)

**Done when:** a 10M-point noisy fixture renders its density image within the B-PAN budget at the reference size; the CPU fallback gives the same image within 1 % per pixel; eye persistence matches the old output on the eye fixture; `npm run verify` passes.

### N10: Protocol packet table (page; BL216)

A searchable list of decoded UART, SPI, I2C and CAN frames in the dock; clicking a row zooms to the frame, clicking a frame selects its row.

**Done when:** the decoder fixtures list the expected frames; selection works both ways in the harness; 100 000 frames scroll smoothly (virtualised list); `npm run verify` passes.

**Checkpoint 4.** The owner compares `plotter` with `main` and decides; nothing is merged while both runs go on; the owner uses the analysis features.

## Phase 7: editing and workspace

### N11: Formula editor (page; BL220)

Trace-name autocomplete, live syntax and unit feedback, derived traces that update when a parent trace changes (dependency graph, cycles refused).

**Done when:** editing a parent updates its derived traces in one frame budget; a cycle gives a plain message; `npm run verify` passes.

### N12: Rich text in every label (engine + page; BL218)

`V_{out}`, `\mu s`, `f_0` in text boxes, arrow labels and legend labels, through the semantic figure so every export gains it.

**Done when:** the parity matrix rows for rich text are green in every format; `npm run verify` passes.

### N13: Canvas editing (page; BL212, BL211)

Reference lines that can be clicked, dragged and inspected on the canvas; marquee selection, moving several items together, align and distribute.

**Done when:** each action is one undo entry; marquee selects exactly the items inside in a harness check; `npm run verify` passes.

### N14: Layers panel (page; BL217)

Search across traces, collapsible dataset groups with a visibility toggle, lock per item, one-click palette themes (Okabe–Ito, Viridis, Tableau, scope colours).

**Done when:** locked items cannot be moved or deleted from the canvas or by keys; palette themes keep colour-blind safety where the theme claims it; `npm run verify` passes.

### N15: Multi-figure tabs (page; BL210)

Several figures in tabs over one dataset store (D41), each with its own document, view, cursors and history; saved in the workspace file (`ysplot-v2` gains a list of figures).

**Done when:** two figures keep separate undo histories; data shared by two figures is stored once; workspaces with one figure still load; `npm run verify` passes.

## Release

### R1: Release and end-to-end check

The page's status note (what works, what is checked and how, what is not done yet, in the site's friendly words), `docs/plotter/howto.md` for visitors, README tools row, the CLAUDE.md entry brought up to date, EN/NB strings complete, `/licenses` entries for anything added, the final benchmark, and `npm run recheck`.

**Done when:** a clean browser profile can open a file, measure, export a publication figure and compare two captures by following the page's own text; `npm run recheck` is green; `npm run verify` passes.

## Deferred

### X2: Installable app (when the owner says go, D23)

Manifest, service worker scoped to `/plotter/`, file handling, persistent storage request, install entry, update prompt after a deploy (ux.md §12, security.md §6). Check against how `public/python/coi-sw.js` is registered so the two never overlap. Thanks to the install-ready rules (architecture §11) this step adds files and does not change existing code paths.

**Done when:** the plotter installs in Edge and Chrome, opens offline, opens a `.csv` from the file manager when installed (Chromium desktop), shows an update prompt after a new build and never mixes old and new files; W1–W3 checks pass; `npm run verify` passes.
