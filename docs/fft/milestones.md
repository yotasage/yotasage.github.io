# FFT tool: steps

Status lives in [status.md](status.md). Size every step by context: one agent stays under about 200k tokens; engine steps
(framework-free, checked by tests and `npm run check`, no browser) are separate from page steps (build, browser,
screenshots). Research steps write `docs/fft/notes-<step>.md` (under 10k tokens) and change no product code. Every
step ends with `npm run verify` and the FFT harness passing (expected failures only where a later step owns them),
the module map and the findings files updated, and one commit on `fft`. A step that changes `lib/plotter/` or
`lib/waveforms/` also runs the plotter's `npm run check` and the `npm run ui` areas its module map names.

## Harness

`scripts/harness/fft/` with its own `package.json` (`playwright-core`, `tsx`, `axe-core`; Q2), like the plotter's:

| Command | Runs |
|---|---|
| `npm run check` | the accuracy table of [accuracy.md](accuracy.md) §4 against the fixtures and references, the reader equality, security checks, the worker protocol in Node |
| `npm run ui [base URL]` | `next build`, then browser scripts against `next start` on **3029**: open each fixture, fields, undo, cursors, keys, waits, exports, Send to FFT from the plotter, network and storage checks |
| `npm run perf [base URL]` | the budgets of [performance.md](performance.md) §1 as one table, each the median and p95 of 5 runs (`-- --budget=B-…` for some, `--runs=`); the baseline is in [notes-S1c.md](notes-S1c.md) |
| `npm run shots` | the screenshot matrix of [design.md](design.md) §7 |
| `npm run bench` | the benchmark of [research.md](research.md) §6 |
| `npm run recheck` | all of the above as one table of every step's "Done when" |

## Phase 0: foundation

### S0: Survey (research; the first step on `fft`)

Read: `CLAUDE.md`, `docs/agent-workflow.md`, this set, `docs/plotter/modules-handoff.md` (the FFT lines),
`docs/plotter/modules-scene.md`, `modules-engine.md` (render and data core parts), `modules-export.md`, and the files
the Suspected rows name.

- Settle every **Suspected** row (E37, P11 for High Contrast, P14 on a phone emulation, P32 with two long records).
- Repeat the page review's measurements on a production build (`next start`): arrival long tasks, plot share, page
  heights, the 1 M record, hover frame time.
- **Module map:** write `docs/fft/modules.md` (one line per file with its main exports), starting from the FFT lines
  of `docs/plotter/modules-handoff.md`, which then point to it. Make `docs/backlog/fft.md`, move BL225, BL228, BL229
  and BL230 into this plan (recorded in `docs/backlog/done.md`), and update `docs/BACKLOG.md`.
- **The renderer seam (D15):** how `lib/plotter/scene/` and `lib/plotter/render/` are bound to the plotter's figure
  types and data core; what an FFT figure builder needs; whether exports and presets work from a scene alone. Write
  the seam's shape for U2a.
- **References on the workstation:** Python, numpy and scipy versions; MATLAB and whether the Signal Processing
  Toolbox is licensed (`matlab -batch "ver"`), by `command -v` and known install paths only (CLAUDE.md: never search
  the home or OneDrive folders). Port 3029 free.
- **The owner's DAC signals (Q5, D31):** read `E:\OneDrive - NTNU\MEAS\notes.txt` by its exact path (never list or
  search the folder) together with `docs/plotter/test-files.md` and `docs/inl-dnl/test-files.md`, and record in
  `notes-S0.md` which files are DAC signals, their format, length and rate, and which suit a spectrum (an RTB2004
  capture of a DAC output) or not (a slow multimeter staircase log).
- List the FFT scripts in `scripts/harness/plotter/` (`ui-fft.mjs`, `ui-fftwindow.mjs`, `ui-fftcoherent.mjs`, the
  `sendfft` and `waits3` areas) and decide which move to the FFT harness and which stay as the plotter's side.

**Done when:** `notes-S0.md` answers every item; no Suspected row is left; `modules.md` exists and the backlog moves
are recorded.

### S1: Harness, fixtures and references

Create the harness, `fixtures/generate.mjs` (accuracy.md §3, with truth sidecars), `ref-*.py` (numpy, scipy, the IEEE
1057 fit) and `ref-matlab.m` (skipped with a note without the toolbox), `docs/fft/test-files.md`, and
`docs/fft/modules-harness.md`. `npm run check` prints the A-table with today's failures as XFAIL naming their finding
(E1, E10–E17 at least); `npm run ui` covers today's page with the moved FFT scripts, failing checks marked XFAIL with
their finding (P8, P22, P25, P29, P30…). Run `npm run perf` once and write the baseline into `notes-S1c.md` next to the
budgets.

**Done when:** all commands run from a clean clone (MATLAB rows skipped with a note where missing); every accuracy
budget has at least one fixture; the baseline table is in `notes-S1.md`.

### S2: Screenshot matrix and benchmark baseline

S2a: `npm run shots` for design.md §7; `notes-S2a.md` with the set's path and what looks wrong. S2b: the
benchmark of research.md §6: the tool's side as scripted sessions, numpy/scipy and MATLAB as scripts, the RTB2004's
FFT and the vendor tools as counted steps from their manuals.

**Done when:** the shot set exists and the benchmark table in `notes-S2b.md` has every task for the tool and each
alternative, each number labelled timed, counted or checked.

## Phase 1: the numbers are right

### A1: Shared DSP core (engine)

Create `lib/dsp/` (architecture.md §3): FFT plans for every length (smooth lengths mixed-radix, Bluestein cached per
length for the rest, real input packed, cached twiddles; E3, E4), windows equal to scipy (Chebyshev periodic, E1; I0
by series, E9), one window-facts module used by metrics and view (E2): `lib/fft/dsp/windowFacts.ts` and its tests (FW1, checked against Harris 1978) **move** to `lib/dsp/` and replace the coarse 256-point figures of `windows.ts`; nothing is rewritten, one limits module (E39, E5), the sliced
generators. Move the FFT tool and the plotter (`harmonics.ts`, `spectrogram.ts`, `fftSliced.ts`) onto it (E44);
remove dead code (E45). Welch segment lengths become smooth (E4).

**Done when:** A-WIN, A-FACTS and A-FFT pass; the plotter's `npm run check` and its spectrogram and harmonic areas
pass; a 2^20 − 1 FFT uses ≤ 3× the memory of a 2^20 one; `npm run verify` passes.

### A2a: Metric definitions and reference behaviour (research)

Read IEEE 1241 and 1057's definitions (from the sources the theory already cites, or general knowledge marked so),
MATLAB's documentation for `snr`, `sinad`, `thd`, `sfdr`, `toi`, and run `ref-matlab.m` on the fixtures where MATLAB is
present. Write accuracy.md §2 for real, the auto window rule of D8 (the floor estimate, the needed sidelobe level, β
from it), the bins rule, the spur rule's margin (D11), and the sine fit's method and limits (record length in the
worker's budget). Decide the default harmonic count (keep 10, say MATLAB's 6) and how aliased harmonics are labelled.

**Done when:** `notes-A2a.md` gives A2b every rule with its formula and the fixture that checks it.

### A2b: Tone metrics right (engine)

Split `analyze.ts` by stage (architecture.md §8, E43); implement D6–D11 in `lib/dsp/metrics.ts` and `tone.ts`:
coherence by leakage (E10), the tone's bins from the response and the Auto window (E11), the f0 hint only as the start
(E12), the spur rule (E13), the noise fill on by default (E14), overlapped harmonics (E15), one tone estimator (E16),
the sine fit (E17, E19), the Coherent setup search's target leakage (E18), amplitude-correct scaling with the switch
(E6), dBFS without a full scale labelled right (E7), CZT in every unit with its limits said (E8). New checks: a
leakage-limited check naming the limit; the conditions of a result as data for the page.

**Done when:** A-SNR-C, A-SNR-NC, A-SNR-W, A-HARM, A-NOSPUR, A-F0, A-SINE, A-DENS, A-LEVEL, A-IMD pass; A-MATLAB passes
or every difference is in accuracy.md §2; A-PLOTTER passes; `runAnalysis` has no function over 150 lines; no file over
40 kB.

### A3: Every file through `lib/waveforms/` (engine, then a small page part)

Open files by `streamWaveform` and paste by `loaders.ts` (D12): LTspice and ngspice `.raw` with names (E20, E21),
decimal commas in whitespace text (E22), errors with line and column (E23, P23), streaming large text (E24), every
format the plotter reads, RTB pairs from the picker and drop (BL225, R3; the plotter's `pairRtbFiles`) (E25 formats).
Resample once per dataset and rate with an anti-alias filter (`lib/waveforms/decimate.ts`) and a visible cap (E26).
Remove `lib/fft/data/parsers.ts`. Page part: the file input takes several files; the error card with line, column and
fixes (the plotter's).

**Done when:** A-READ and A-RESAMPLE pass; a 100 MB CSV opens without "Invalid string length"; an LTspice `.raw`
made on the workstation (or the plotter's generated one) opens with its names; an RTB pair opens; `npm run verify`.

### A4: Page bugs (page)

Number fields with a draft and commit, SI and exponents (D19; P29, P30); settings kept across datasets with fs and N
as chips (D18; P22); presets sanitised (E38); limits said beside fields (E39); the info dialog's focus and Escape
(P39); the compare overlay's unit (E27); the f₀ sub-line's full text (P16); the Coherent setup button's place (P42);
the results table on the phone (P35).

**Done when:** typing "50e6" gives 50 MHz with one analysis; retyping N works; opening a file keeps the window and
band; a hostile preset loads as a sanitised one with a note; the expected failures for these findings pass.

**Checkpoint 1.** The accuracy table is green. The coordinator writes a short note for the owner of what changed in
the numbers (with before and after on the fixtures). The work does not wait.

## Phase 2: never stutters

### P1: Analysis in the worker (engine P1a, page P1b)

P1a: the worker's dataset store (records once, 32/64-bit), the protocol (architecture.md §4) with request checks,
results with one transferred power array and units on request (E33), sliced jobs with cancel (E34), the thread by
work (E35), one pass for stats, clip and the time plot, a copy only with non-finite samples (E36), the crash
fallback (E37). P1b: the page on the new client; the first analysis in the worker only (P31); Compare's analyses in the
worker with the shared setup (P32); every wait through the FFT registry.

**Done when:** B-SETTING, B-WELCH, B-CANCEL, B-LONG, B-MEM, B-START and B-COMPARE pass; A-table still green.

### P2: First-load trim

Exporters, the Theory, the Coherent setup panel, the window view, the Norwegian words and the start screen's
thumbnails load on first use (the plotter's P5 and the site's P5b).

**Done when:** B-JS passes; `scripts/harness/site/` shows no other route grew.

## Phase 3: consistent

U1–U6 (store, shell, the plotter's renderer, zoom and hover, cursors and markers, one home per control, the
headline strip, phone, first load, accessibility) are done; their entries are in [milestones-done.md](milestones-done.md).

- **U7: the Theory as a tab in the title bar (page; owner's D40). Done** ([notes-U7.md](notes-U7.md)). "Analyzer · Theory" PillTabs centred in the studio
  title bar and the phone's top bar; the Theory a full-width view in place of the drawer, the analyzer laid out under
  it hidden and inert; `#theory` and the section ids, the "i" buttons, Escape and "← Back to the analyzer" with the
  focus restored; the session keeps the tab while it shows. **Done when:** the drawer and its wide/close buttons are
  gone; every way in and out works by mouse and keys in EN and NB at 390, 1024 and 1440; a reload and an old link open
  the right section; switching back redraws nothing and sends the worker nothing; the harness's `theory`, `a11y`
  (axe and the keyboard walk with the tab), `layout` and `onehome` areas pass with the new place; B-JS ≤ 251.5 kB (the
  Theory stays loaded on first use).

- **U7b: three small page fixes (owner, 2026-12-09: "fix BL312 and BL313 after U7"). Done** ([notes-U7b.md](notes-U7b.md)). BL312: SFDR with no spur above
  the noise reads a short value ("> 126.94 dB") with the words in the sub-line, the rail's row changed with it so the
  tile stays exactly its home's (D35); BL313: at 390×844 the Shape legend no longer covers the coherent-gain note;
  BL315: the Theory's section is the page's `main` while it shows. **Done when:** no headline strip scrolls sideways at
  1440 or 1024 in EN and NB in any state of the matrix; area `strip` still finds every tile equal to its row; a check
  finds the legend and the note apart at 390 in EN and NB; axe on the Theory has no landmark-one-main; B-JS ≤ 251.5 kB.


- **U7c: three more small fixes (owner, 2026-12-09). Done** ([notes-U7c.md](notes-U7c.md)). BL317: reference-line labels that would overlap are stacked in
  `lib/plotter/scene/displayPlot.ts` `refLineItems` (cleared with the INL & DNL coordinator `-9b`: INL does not use it);
  labels that do not overlap stay where they are. BL318: SNR's capped value short, its words in the sub-line, as SFDR's
  (U7b). BL319: what axe's `region` counts outside a landmark on the analyzer's tab panel gets a landmark or none.
  **Done when:** the Shape view with Rectangular shows both labels apart in EN and NB at 390 and 1440; the plotter's
  `npm test` and harness `npm run check` pass unchanged; area `strip` finds every tile equal to its row; axe's moderate
  list has no `region` in any scan; B-JS ≤ 251.5 kB.
- **U7d: Welch levels and frequency (engine; Checkpoint 2). Done** ([notes-U7d.md](notes-U7d.md)). BL320: a tone's level on a Welch spectrum reads 0.81 dB
  low (T2's spur, 0.23 bin off the segment's grid; right in S2b): find the cause (the band summed around the peak, the
  window Auto picks on a Welch, the bin centre) and fix it with an A-row against the truth. BL321: on a Welch estimate the
  frequency is interpolated as on a single record and "coherent" is judged per segment honestly (or not claimed).
  **Done when:** an accuracy row reads a tone's level on a Welch spectrum within ±0.2 dB and its frequency within ±0.1 bin
  at 0, 0.23 and 0.5 bin off the grid for Auto, Hann and Blackman–Harris; no Welch estimate says "coherent" unless every
  segment is; the benchmark's T2 is right again.
  **Also (owner, 2026-12-09, "f0 is not detected properly" in Two-Tone):** a two-tone record names its tones f₁ (lower)
  and f₂ (upper), not f₀ and f₁; no harmonic marks are counted from one tone of a pair (the IMD products are what is
  marked); a unit test on the Two-Tone example. Research: [notes-U7d-research.md](notes-U7d-research.md) (cause: the
  `byLeak` rule in `lib/dsp/estimate.ts:109`; fix `leak <= 0.01`).
- **U7e: a kept band that hides the tone (page; owner, 2026-12-09). Done** ([notes-U7e.md](notes-U7e.md)). The owner's session kept an analysis band of
  0–100.77 kHz across datasets (A4), so 12-bit ADC, SPICE var-step, Two-Tone and 4-ch interleaved, whose tones lie
  above it, read f₀ from the noise (SNR −17.9 dB). A starter example applies its own setup, its band (or none)
  included; a check says when the band leaves out the record's strongest tone, with "Clear the band" and "Widen to
  include <f>" as one undo entry each. **Done when:** a harness row sets the band to 0–100.77 kHz, opens each of the
  six examples and reads f₀ right in each; the check appears on a user file with the same band and its fixes work;
  B-JS ≤ 251.5 kB. **Also BL325** (noise with no tone above it is never called "coherent", as the owner's
  screenshot showed "16 coherent" on noise; σ_δ on Welch from the averaged spectrum).
- **U7f: stacked labels in the code exports (BL322; owner, 2026-12-09). Done** ([notes-U7f.md](notes-U7f.md)). The TikZ and matplotlib writers
  (`lib/plotter/scene/tikz.ts`, `matplotlib.ts`) stack reference-line labels as `stackLabel` does (TikZ `yshift`,
  matplotlib an offset in points); a label that overlaps nothing is written exactly as before. Cleared with `-9b`: INL
  writes its own matplotlib export and has no TikZ; its P6 imports `exportPresets.ts`, `ExportSetupFields.tsx`,
  `escape.ts`, the fonts and scene list/canvas/svg/pdf, which stay unchanged. **Done when:** the Shape view with
  Rectangular exported as TikZ compiles with the labels apart and the matplotlib script runs with them apart; every
  other code-export golden is unchanged.
- **U7g: two-tone mode's rail, C1 on Welch, the band's words, the export legend (BL324, BL323, BL326, BL327). Done** ([notes-U7g.md](notes-U7g.md)).
- **U7h: the two-tone noise account (BL328, D45).** Both tones are the signal and every product m·f₁ + n·f₂ of orders
  2…H (the Harmonics count) the distortion, so the Two-Tone example reads SNR 91.5 dB, not its IM products' 66.4 dB
  ([research](notes-U7h-research.md)). **U7h-1 (engine). Done** ([notes-U7h-1.md](notes-U7h-1.md)): the account in
  the shared `lib/dsp/metrics.ts` (single tone bit for bit), f₂ at its own centre, fixtures `two-tone-noise`, `-nc`,
  `-welch`, numpy's account, A-TWO. **U7h-2 (page). Done** ([notes-U7h-2.md](notes-U7h-2.md)): the words EN/NB,
  Cycles M₁/M₂, the products table by name, cursors, C5 (its fix unchanged), the CSV, Theory words, ui rows. **U7h done.**
  **Done when:** A-TWO passes (example SNR 91.48 ±0.2, SINAD 69.24 ±0.05,
  ENOB 11.861 ±0.01, products ±0.05 dB), A-IMD and every single-tone row unchanged, the plotter's check 257 PASS.
- **U8: drag zoom, movable labels, annotations (owner, 2026-12-09:** "the same drag action zoom features as the plotter
  tool", "The text boxes for the harmonics and fundamental should be movable", "Annotations should be possible to add
  same as for the plotter tool"**).** U8a researches and proposes D41–D43 and the code steps ([notes-U8a.md](notes-U8a.md));
  drag zoom follows the INL & DNL analyser's D51 so the two tools work alike.
  - **U8b: drag zoom (D41). Done** ([notes-U8b.md](notes-U8b.md)): right drag in every tool (area, X strip, Y strip),
    Alt zooms out, the Pointer's left drag, middle and strip pans, the context menu off over the plot only, the wheel
    as the plotter's, the drag hint, V/H/Z; the Markers tab's table lazy for B-JS room. U8c (labels) and U8d (notes) next.
  - **U8c-1: movable callouts, the engine (D42). Done** ([notes-U8c-1.md](notes-U8c-1.md)): `FftDoc.labels` per tab and
    marker id (session yes, link no), the `label`/`labels` actions and their undo words, moved callouts placed first
    and clamped, never hidden, with solid leaders (`leaderDash`, a shared plotter field cleared with the INL & DNL
    session), every automatic leader dashed in every export format, `labelMarks.ts` for the drag.
  - **U8c-2: movable callouts, the interaction (D42). Done** ([notes-U8c-2.md](notes-U8c-2.md)): the drag in Pointer
    (mouse, pen, one finger), double click and double tap to put one back, no A on a long press over one, Show ▾ "Reset
    label places", the Markers tab's ↺, room made by loading touch's gestures on the first touch; area `labels`.
    **U8c done.** Moving a callout by the keyboard and showing hidden ones: BL332.
  - **U8d-1: notes, the model, the figure and the exports (D43). Done** ([notes-U8d-1.md](notes-U8d-1.md)): room in
    B-JS first (the callouts' edits through the store's generic `edit`, built off the first load; the notes checked in
    the async restore), `FftDoc.notes` (session yes, link no; hostile input dropped and named), add, edit, move and
    delete as one entry each with their words, the unit rule (a spectrum note hides in another unit or scale), the
    notes drawn as the plotter's annotations on the page and in every export, `noteMarks.ts` for the tools.
    U8d-2a (tools, press router, editor), U8d-2b (Notes list, phone, touch) and U8d-3 (styling) next.
  - **U8d-2a: notes, the tools, the press router and the editor (D43). Done** ([notes-U8d-2a.md](notes-U8d-2a.md)):
    room in B-JS first (the moved callouts checked in the async restore with the notes, the settings link's reader
    fetched only for an address with `s=`, its encoder at idle); Text (no key) and Arrow (A) in the view bar; a note's
    body, tip and tail dragged in the press order after the callouts, one entry each; the plotter's inline editor,
    lazy, as one entry with the placing; Delete, double click, Escape; the lazy notes part with "Loading the notes"
    and `?fftSlowParts`; area `notes`. U8d-2b (Notes list, phone, touch) and U8d-3 (styling) next.
  - **U8d-2b: notes, the Notes list, touch and phone (D43). Done** ([notes-U8d-2b.md](notes-U8d-2b.md)): the Markers
    tab's Notes list (its own chunk; rename, Show, Delete, Delete all, each one entry; the line for notes kept for
    another unit with its switch); a Text tap, an Arrow finger, a finger moving a note, a long press opening its
    editor, a pinch letting a taken note go; the tools in More at 40 px; rows in `notes`, `touch`, `phone`,
    `onehome`, `a11y` and `dock` (the view bar one row at 1024 px). U8d-3 (styling) next.
  - **U8d-3: notes, styling as the plotter's (D43). Done** ([notes-U8d-3.md](notes-U8d-3.md)): the fields
    PlotAnnotation carries on `FftNote` (text and border colour, box fill, size, weight; a text box's alignment, fill
    opacity, border and padding), checked field by field in the session, one entry each, a lazy Style popover from
    each Notes-list row built from the plotter's ColorSwatchPicker and PlSelect with the text's contrast in Light, Dark
    and High Contrast; every export draws them through the plotter's writers; the Markers table's empty header cell a
    `td`. **U8d done; U8 done.**

**Checkpoint 2.** The benchmark runs again; the work does not wait.

Phases 4 to 6 (the first minute, export, new features) and the release are in [milestones-2.md](milestones-2.md).
