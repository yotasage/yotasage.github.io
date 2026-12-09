# INL & DNL analyser: plan

| | |
|---|---|
| Page | `/inl-dnl/main` (`pages/inl-dnl/main.tsx`), built; card on the main page, OG image `public/og/inl-dnl.png` |
| Branch | `inl-dnl`, from `main` at `b2d0858` (2026-12-07). One commit per step, explicit paths, no push |
| Written | 2026-12-07 by the coordinator (Claude Code) from the owner's request of the same day and a first look at the owner's logs `A0.CSV` and `B0.CSV` ([test-files.md](test-files.md)). Modelled on `docs/plotter/` |
| Status | L0–L15 and R1 done 2026-12-08 (see "State at the end of the plan"); **phase 5 (studio rework, R13–R16) done 2026-12-09** (V0–V6b, see "State at the end of phase 5"), then V6c (the one-code charts' selector) and V6d (B-JS back under budget, 114.6 kB) after the owner's test of R1. Not merged into `main`: the merge waits for the owner's test (owner, 2026-12-08). Every step's state is in "Phases and status"; details in [milestones.md](milestones.md), each step's results in its `notes-<step>.md` |

**How to read this set.** What the owner asked for is a requirement (R1–R10). A decision is **Approved** (the owner
said so), **Chosen** (the coordinator chose the recommended option so the work does not stop, the owner may overrule
it, see [decisions.md](decisions.md)) or **Proposed** (waits for a step's research). Facts carry a label: **Measured**
(computed from the owner's files or the code on the date given), **General knowledge** (confirm in the named step
before relying on it).

## Goal

A static-linearity tool that an engineer chooses over a Python script, MATLAB or Excel for INL and DNL, because it is
faster to a right answer and shows more:

1. **It finds everything itself.** Open a multi-day log of a stepped test (one file or many), and the steps, their
   settling, the levels, the runs of the staircase and the codes are found without settings; every automatic choice
   is shown with its value and can be changed (no forced modes, CLAUDE.md).
2. **It uses all the data and says how sure it is.** Every visit of a code anywhere in the chosen part of the log is
   pooled, the uncertainty of each INL and DNL value is shown, and drift between runs is visible, not averaged away
   unseen.
3. **It is a polished, fast program.** Opening the owner's two 3.4 MB logs gives INL and DNL in about a second;
   multi-million-sample logs show progress and time left ([performance.md](performance.md)); the result exports as
   publication-ready figures, tables and a report.

## Owner requirements (2026-12-07)

| ID | Requirement | Planned in |
|---|---|---|
| R1 | Auto-detect the steps | L2 |
| R2 | Offer filtering along the steps (which samples of a step count, outliers, per-step averaging, which steps count) | L2, L7 |
| R3 | A staircase that repeats over days: consider all measurements of each level over all samples and days, even when a level's samples are not continuous (e.g. 10 min per step, back to that step later) | L3, L4 |
| R4 | Alternatively show the difference in INL between staircase runs (one of several such alternatives) | L4, L8 |
| R5 | Let the user choose which part of the full log to consider | L1, L6 |
| R6 | Logs across several files (`A0`, `A1`, … continue `A0`; `B0`, `B1`, … continue `B0`) | L1, L6 |
| R7 | Test with the owner's `A0.CSV` and `B0.CSV` in `E:\OneDrive - NTNU\MEAS` | every step's harness check |
| R8 | Plan and implement every addition that makes this a really useful tool | phases 3–4, [research.md](research.md) |
| R9 | The same treatment as the plotter: research, decisions, budgets, design, UX, security, module maps, harness, benchmark | this set |
| R10 | Site rules: every wait shown with progress and time left; no forced modes; files never leave the device; phone width; EN and NB | every page step |
| R11 | Differential pairs: two logs marked as P and N of one DAC; INL/DNL of P, N and the differential (default for a pair), the common mode against code; visits paired by time, "matched in time" by default, "pooled separately" as the alternative (owner, 2026-12-07) | L3, L4, L7, L8 |
| R12 | Meter clocks differ: an automatic clock offset between logs of one staircase, found by matching edges, shown as a chip with its value, editable, undoable (owner, 2026-12-07) | L3, L6, L7 |
| R13 | Theory in a panel or tab of its own, as the FFT tool does (its D22), not below the tool (owner, 2026-12-08, after testing R1) | V1d |
| R14 | The tool is not just a plotter: the plot shares the screen with the measurements and FoMs, and at least the most common values show at once, without scrolling (owner, 2026-12-08) | V1a–V1c |
| R15 | With a differential pair defined, the main plot shows the sweep as the differential signal (owner, 2026-12-08) | V2a–V2b |
| R16 | Plotting as in the plotter: zoom and pan, annotations, each trace shown or hidden in every plot, trace colours, "and so on" (owner, 2026-12-08) | V3a–V5b |

## Ground rules (CLAUDE.md applied to this tool)

- **Static export, no server.** Everything runs in the browser, heavy work in a Web Worker.
- **Files never leave the device.** No uploads, analytics or third-party requests; the harness checks that the page
  makes no request outside the site.
- **Self-hosted assets only**; a **licence check** for every new dependency; every new library goes on `/licenses`.
  The plan expects no new site dependency (readers come from `lib/waveforms/`, PDF export from the `@cantoo/pdf-lib`
  the site already has, `^2.11.1` in package.json: confirmed by L0).
- **Site rules:** `components/PageHead.tsx`, the home link, the site footer, a home card (`lib/ui/toolCatalog.ts`) with
  an icon (`components/Home/ToolIcon.tsx`), an Open Graph image in `public/og/`, EN/NB text with parity
  (`check:repo`), the site's themes (Light, Dark, High Contrast), phone width. The look is the plotter's studio
  design language, not Design System v2 (D14, owner, 2026-12-07).
- **Text in EN and NB** in `lib/ui/i18n/inl*.ts`, split into parts before any reaches 40 kB.
- **Size.** No file over 40 kB, docs included.
- **Where things go.** `lib/inl/` (framework-free engine), `lib/inl/worker/` (worker and protocol),
  `components/Inl/`, `styles/Inl*.module.css`, `scripts/harness/inl/` (own `package.json`, `node_modules` ignored),
  `docs/inl-dnl/`. Readers stay in `lib/waveforms/` (shared with the plotter and the FFT tool); a reader change there
  runs the plotter's unit tests too.
- **Verify** with `npm run verify` and the tool's harness (`npm run check`, later `npm run ui`) before a step is done.
- **Test files.** The owner's logs are read where they are, by exact path, never copied into the repo and never
  searched for (no listing of OneDrive folders: read `A0.CSV`, `B0.CSV` and, when they exist, `A1.CSV`, `B1.CSV`, …
  by name). Generated fixtures (`lib/inl/synth.ts`) are the required set; the owner's files are an extra that the
  harness skips with a note where they are missing.
- **Ports.** Dev `3000` (CLAUDE.md); the harness's `next start` uses `3028` (3020–3027 are taken; the FFT plan's
  harness uses 3029 and its dev server 3030).
- **Commits.** One per step on `inl-dnl`, explicit paths, no push, one paragraph of tagged sentences (`ADDED:`,
  `CHANGED:`, `FIXED:`, `REMOVED:`, `UPDATED:`), ending with the Co-Authored-By line.
- **The owner does not review code or run checks.** Quality comes from tests against known answers (synthetic logs
  with a known INL and DNL), independent computations (numpy in the harness) and measured budgets.
- **Do not stop at checkpoints** (owner, 2026-12-04): small questions are decided with the recommended option,
  recorded in decisions.md and raised in the progress message without halting the work.

## Owner answers (2026-12-07)

| Q | Question | Answer | Where it went |
|---|---|---|---|
| Q1 | What do `A` and `B` measure? | The positive and negative outputs of **one differential DAC** | D18 (pairs: P, N, differential, common mode), R11; L3, L4, L7, L8 |
| Q2 | Does the test script write a code log? | **No** | D6: code inference by level order is the main path; a time → code file moves to L12 |
| Q3 | Is the DMM on a fixed range? | **Auto range**; `Overrange` marks readings taken while the signal changed too fast | D11 stays (flagged readings left out by default); flags are edge hints (D7) |
| — | (owner's own finding) B's meter clock runs about 8 h 03 min ahead of A's | Confirmed by L0: 8 h 02 min 53 s, +1.8 ppm (test-files.md) | D19 (clock offset per log, automatic, shown, editable), R12; L3, L6 |
| — | (owner, later the same day) "A and B was logging at the exact same time, so we would have to try to compensate for the time difference somehow" | L0: from 15:15:45 (A clock) they did; B started 973 readings after A, clocks 8 h 02 min 53 s apart, no rate difference that matters (+1.8 ± 0.7 ppm), no missed readings | D19 (offset, rate when the fit shows one, residual shown; header clocks with a typed offset as the fallback) |
| — | (owner) The analyser uses the plotter's studio design language, not Design System v2 | Recorded | D14 Approved; design.md, ux.md, architecture.md §1, L6 |
| — | (owner) Shared DSP: the FFT plan's `lib/dsp/` (sine fit, tone metrics) | Recorded | L11 uses it once on main |
| — | (2026-12-08) The DAC's full scale? | "I do not know, assume a value based on the dataset" | D25: guessed from the data (6.25 V per output, 12.5 V differential), shown as assumed; step L13c |
| — | (2026-12-08) Merge `inl-dnl` into `main`? | Wait until the owner has tested it; when the work is done, leave a dev server open and give its port | R1 ends with `npm run dev` left running (port 3000) and no merge |

## Phases and status

Details and the "done when" of every step are in [milestones.md](milestones.md) (L0–R1) and [milestones-2.md](milestones-2.md) (phase 5).

| Step | What | Status |
|---|---|---|
| L0 | Research: standards and methods, other tools' workflows, the owner's files, reusable code; fills research.md, architecture.md, test-files.md | **Done** 2026-12-07: D7, D10, D12 chosen (robust edge detector with schedule fit, IEEE 1241 terminal/independent lines, the plotter's display list and writers); owner's logs: 64 levels of a 6-bit binary differential DAC, B's clock 8 h 02 min 53 s ahead; D18–D21 added, L2–L13 scopes updated |
| | **Phase 1: engine** (framework-free, tests only) | |
| L1 | Logs: files → parts → logs (continuation `A0`, `A1`, …), absolute time, flags, selection; synthetic logs with a known answer; harness skeleton | **Done** 2026-12-07: `lib/inl/` types, logs, selection, synth (with `hmcText`), 21 unit tests; the owner's A0/B0 open as logs A and B with the counts and times of test-files.md; synth-owner and a three-file split join back sample for sample ([notes-L1.md](notes-L1.md)) |
| L2 | Steps: detection, settling, per-visit statistics and filters, settling profile | **Done** 2026-12-07: `lib/inl/steps.ts` (sliced detector, schedule, trims, per-visit statistics), `settling.ts`, `robust.ts`; synth edges all within one reading, none false at 0.2 LSB noise, settling within 20 %; the owner's A0/B0: 1349–1350-reading visits, steps every 1350 s, trims 1 and 1, edge counts corrected in test-files.md; 10 M readings in 2.2 s ([notes-L2.md](notes-L2.md)) |
| L3a | Levels, runs and codes (engine): clustering, staircase runs, dwell classes, code assignment, monotonicity and missing codes | **Done** 2026-12-07: `lib/inl/levels.ts` (natural break, runs with causes, code axis by level votes or run position, codes, reports); synth truth codes exact (4–16 bits, coarse stepping, turnaround, DNL −1, drift of half a step, non-monotonic); the owner's A0/B0: 64 levels, fast partial, full and partial runs, codes 0–63, A falling, B rising ([notes-L3a.md](notes-L3a.md)) |
| L3b | Pairs and clocks (engine): `lib/inl/pairs.ts`, clock offset by edge matching, pair suggestion, P/N visit pairs, differential and common mode | **Done** 2026-12-07: `lib/inl/pairs.ts` (clock by vote, refined peaks and median of matched edges, rate only when it matters, header fallback; mirror/follow relation, P's codes (D22), visits and readings paired in time, matched and pooled per code); synth clock within 0.28 readings, differential within 3 SE; the owner's B 28 973.002 s ahead, offset only, k ↔ 63 − k, common mode −3.0299 V, LSB 192.366 mV ([notes-L3b.md](notes-L3b.md)) |
| L4a | Linearity (engine): `lib/inl/linearity.ts`, pooled and per-run levels with uncertainty (D8), terminal, best-fit and ideal lines, LSB, offset and gain error, DNL and INL with uncertainty, monotonicity, combine runs (D9), run differences and spread, pair: P, N, differential (matched and pooled) and common mode | **Done** 2026-12-07: `lib/inl/linearity.ts` with a numpy reference (`ref.py`, within 4·10⁻¹⁰); synth INL/DNL within 3 SE of the truth; the owner's A max \|DNL\| −0.207 LSB at 31→32, max \|INL\| −0.106 at 32; B −0.204, −0.108; differential −0.206, +0.104 at 31, LSB 192.366 mV ([notes-L4a.md](notes-L4a.md)) |
| L4b | Bit weights (`lib/inl/bitweights.ts`) and a coverage study of the error bars | **Done** 2026-12-07: bit weights per log and per run (A: b5 −0.105 LSB, explains 97.1 %; the top bit moved +0.96 mV between runs), D23 error bars with the run-to-run variation (coverage of the true INL 12 % → 92–96 %, DNL 23 % → 90–96 %, below 99.9 % without drift), numpy within 4.3·10⁻¹⁰ ([notes-L4b.md](notes-L4b.md)) |
| L5 | Worker: one analysis core, sliced jobs with progress, cancel and the wait registry; caching by settings | **Done** 2026-12-08: `lib/inl/worker` (checked protocol, core cached per stage by settings keys, worker, client with the page fallback, `inlWaits`); synth 10M in 2.4 s and 1M from its files in 0.64 s in a worker, main thread's largest delay 16 ms, cancel in 5 ms; one-call stages up to 200 ms per slice at 10M (BL248) ([notes-L5.md](notes-L5.md)) |
| | **Checkpoint E: the coordinator runs the engine on A0/B0 and records the numbers (notes-CPE.md)** | **Done** 2026-12-08 (notes-CPE.md) |
| | **Phase 2: page** | |
| L6a | Page shell and data: route, card, icon, OG image, status note, the studio shell, open/drop/paste/example, the logs panel (reasons, move/split/join, rename, colour, clock chip, P/N pair), a text readout of the results, undo, waits, phone width | **Done** 2026-12-08: `pages/inl-dnl/main.tsx`, `components/Inl/`, `styles/Inl*.module.css`, `lib/ui/i18n/inlPage.ts`; the owner's A0 and B0 dropped to logs, pair, clock chip (8 h 02 min 53 s, 147 edges) and summary in 0.39 s, differential LSB 192.366 mV; `npm run ui` area `shell` passes ([notes-L6a.md](notes-L6a.md)) |
| L6b | Overview and range: `scene/font.ts` move, overview chart with step bands, runs and flags, range by drag and typed clock times, exclusions, flags filter, fullscreen | **Done** 2026-12-08: `lib/plotter/scene/font.ts`, `lib/inl/overview.ts`, `lib/inl/chart/`, the core's `overview` request, `components/Inl/Overview.tsx`; the owner's A0 and B0 show stacked overviews with bands 609 ms after the drop; range, exclusions, flags filter and undo checked against the core's mask counts; B-PAN draw p95 0.9 ms at 10M; `npm run ui` areas `shell` and `overview` pass ([notes-L6b.md](notes-L6b.md)) |
| L7a | Stage settings in the Inspector: steps (with automatic values, settling chart, schedule), codes, pair, linearity (line, ideal line, runs, 95 % or u), advanced; each undoable | **Done** 2026-12-08: `components/Inl/InspectorSteps.tsx`, `InspectorStages.tsx`, `SettingFields.tsx`, `stageEdit.ts`, `lib/inl/chart/settling.ts`; a typed k reruns the steps (the owner's A: 149 → 20 630 edges at k 0.5) and "Automatic" restores them; the ideal line with 6 bits and 6.155 V gives A's gain error +0.003 LSB; undo and redo through every setting; `npm run ui` areas `shell`, `overview` and `settings` pass ([notes-L7a.md](notes-L7a.md)) |
| L7b | Tables and warnings: visits table (exclude, split, merge), runs table with dwell classes, warnings as chips that lead to the place, a code selected from the overview (BL252) | **Done** 2026-12-08: `lib/inl/visitEdits.ts` (the core's `visits` stage between steps and levels, edits keyed by time), `components/Inl/InlTable.tsx`, `DockVisits.tsx`, `DockRuns.tsx`, `warnings.ts`; the Visits, Runs and Levels tabs, warning chips that lead to their place, a code picked on the overview and marked everywhere (BL252 closed); leaving out one of the owner's A visits drops code 36's readings used 2 701 → 1 353 and undo restores them; `npm run ui` areas `shell`, `overview`, `settings` and `tables` pass (121 checks; [notes-L7b.md](notes-L7b.md)) |
| L8a | Results, first part: summary tiles, transfer, INL and DNL charts with uncertainty, DNL histogram, hover and keyboard, the per-code table with TSV | **Done** 2026-12-08: `lib/inl/chart/results.ts` (the four charts as display lists), `components/Inl/ResultTiles.tsx` (replaces ResultReadout), `ResultCharts.tsx`, `DockCodes.tsx`, `resultSources.ts`; the owner's tiles equal Checkpoint E's (A −0.207 at 31→32, −0.106 at 32; A − B −0.206, +0.104 at 31), hover at code 32 reads the table's INL, the Codes TSV has 65 lines for 64 codes; `npm run ui` areas `shell`, `overview`, `settings`, `tables` and `results` pass ([notes-L8a.md](notes-L8a.md)) |
| L8b | Results, second part: runs compared, one code's level over time, logs compared, P, N and differential side by side, common mode | **Done** 2026-12-08: `lib/inl/chart/compare.ts` (Runs with the difference view and the code × run map, Drift, Logs, Pair as display lists), `components/Inl/CompareBox.tsx`, tabs in `ResultCharts.tsx`; LSB axes plain, the status note two lines with the details on demand; on the owner's A the run-to-run difference is 0.916 mV at code 31 as the core's, code 31 has 3 visits in runs, the common mode median −3.029935 V; `npm run ui` area `compare` passes ([notes-L8b.md](notes-L8b.md)) |
| L8c | Results, third part: noise against level (F20), up against down (F24), limit lines with pass/fail (F26) | **Done** 2026-12-08: the Runs overlay draws each run on the pooled line after its own least-squares offset and gain (L8b's partial run sat 0.03–0.04 LSB off; now 0.0043 LSB at most on the owner's A); tabs Noise (`lib/inl/noise.ts`, `lib/inl/chart/noise.ts`: A 81.0 ppm, B 77.0 ppm of |V|) and Up/down (one way on the owner's logs), typed INL/DNL limits on the charts, the Codes table and a tile (±0.15 LSB DNL fails A's 31→32 alone); `npm run ui` area `noise` passes ([notes-L8c.md](notes-L8c.md)) |
| L9a | Exports, first part: tables as CSV/TSV, levels over time for the Plotter, every chart as PNG/SVG/PDF, session file, settings link | **Done** 2026-12-08: the Export menu and a button on each chart tab (`lib/inl/export/`: `tables.ts`, `figures.ts` with the plotter's writers and STIX Two Text embedded, `session.ts` checked field by field with the core's `checkSettings`); the owner's Codes CSV has 65 lines and the tile's max |DNL| exactly, the levels CSV is read by the plotter's reader with its clock time, a session or a link gives the same tiles again; `npm run ui` area `exports` passes ([notes-L9a.md](notes-L9a.md)) |
| L9b | Exports, second part: one-page report (PDF and HTML) with the files' SHA-256, Python/numpy script from the visit CSV (F31) | **Done** 2026-12-08: the core hashes every file (Web Crypto, `PartInfo.sha256`, shown in the part menu); `lib/inl/export/report.ts` writes an A4 report as PDF (STIX Two Text embedded) and self-contained HTML; `lib/inl/export/script.ts` writes a numpy script that prints the owner's max |DNL| and |INL| equal to the tiles; `npm run ui` area `report` passes ([notes-L9b.md](notes-L9b.md)) |
| L10 | Memory: settings kept, recent logs and "Continue where you left off" in IndexedDB, storage manager group | **Done** 2026-12-08: stage settings and view choices kept in `localStorage` (`lib/inl/memory/prefs.ts`, read through the session checks), recent logs as Blobs with their session in IndexedDB `yotasage_inl_v1` (`lib/inl/memory/recent.ts`, 256 MiB, oldest first) restored through the normal open path with the hashes compared, listed with its size in Settings → Data; `npm run ui` area `memory` passes ([notes-L10.md](notes-L10.md)) |
| | **Checkpoint P: the owner can use it** (the work does not wait) | Reached 2026-12-08 (the work does not wait) |
| | **Phase 3: more analysis** | |
| | Order of phase 3: L13 → L12 → L11 (D24) | |
| L13a | DAC architecture view, engine: major-carry steps and segment boundaries with the bit weights that explain them, noise and effective resolution per code, Allan deviation and batch means against averaging time (F21), polynomial INL (F27), hints as keys with their numbers | **Done** 2026-12-08: `lib/inl/arch.ts`, `lib/inl/hints.ts`, in the core's linearity stage (`arch` beside `bitWeights`); owner's A: the largest step error is bit 5's carry 31→32 (DNL −0.2071, predicted −0.2077 by the weights), bit 5 moved +0.958 mV between the long runs, 14.41 bits effective resolution (σ 279 µV RMS over a 6.06 V span), Allan at code 32 still falling at 256 s, batch-means ratio 1.48 at 91 readings, a 3rd-order polynomial explains 42 % of the INL; numpy (`ref.py arch`) within 1.1·10⁻¹³ ([notes-L13a.md](notes-L13a.md)) |
| L13b | DAC architecture view, page: a Bits tab with the weights ± and their change between runs, major-carry steps marked on the DNL chart, the residual INL, the averaging-time chart, the polynomial INL, the hints in words | **Done** 2026-12-08: chart tabs Bits (`lib/inl/chart/arch.ts`, change between runs, residual strip) and Averaging (Allan deviation and batch means, log–log), carry marks on the DNL chart, Curve fit on the INL chart, an effective-resolution tile, "What stands out" in the Notes tab (`lib/inl/hintWords.ts`, `lib/ui/i18n/inlArch.ts`); owner's A: bit 5 moved +0.958 mV, 31→32 named bit 5 (predicted −0.2077 LSB), code 32 still falling at 256 s, 24.1 % / 41.9 %, 14.4 bits; area `arch` of `npm run ui` ([notes-L13b.md](notes-L13b.md)) |
| L12a | Drift and reference, engine: joint drift model over runs (o(t), g(t), corrected INL/DNL), a reference log by clock time (ratio or difference), a time → code file, an auxiliary log (temperature) per code | **Done** 2026-12-08: `lib/inl/drift.ts`, `reference.ts`, `codelog.ts`; core stage `reference`, drift and auxiliary in `linearity`; synth o/g recovered within 0.5 u, INL error 0.046 → 0.002 LSB; owner's A: o of degree 4, run-to-run spread RMS 267 → 113 µV (max 648 → 376 µV), max \|INL\| and \|DNL\| unchanged (the bit 5 move is no smooth drift); numpy (`ref.py drift`) within 5.3·10⁻¹⁰; BL300 confirmed ([notes-L12a.md](notes-L12a.md)) |
| L12b | Drift and reference, page: Drift model section, INL before/after, o(t) and g(t) chart, reference, code log and auxiliary choices, level against temperature | **Done** 2026-12-08: Combine runs → drift model (the corrected table shown, the pooled INL faint), Inspector sections Drift model and Linked logs, chart tabs Drift model and Auxiliary, the reference chip "A ÷ R", the code log's conflicts as a warning, slopes per code in the Codes table, `?inlFixture=drift`; area `drift` of `npm run ui`: owner's A 267 → 113 µV RMS with the honest line ([notes-L12b.md](notes-L12b.md)) |
| L13c | Assumed full scale (D25): the ideal line guessed from the data, shown as assumed, typed values override | **Done** 2026-12-08: `lib/inl/fullscale.ts` in the core's linearity stage for every log and the differential, the fields' automatic values "assumed" with the reason, tiles, Codes table, report and exports say assumed, typed values override; owner's A and B 6 bits, 6.25 V, code 63 at 0 V, A − B 12.5 V (gain error −1.49 % FS); `npm run check` and area `settings` of `npm run ui` ([notes-L13c.md](notes-L13c.md)) |
| L11a | ADC tests, engine: `lib/inl/adc/` (code density with ramp and sine input, stepped input, transition levels, missing codes, mode detection), synth ADC fixtures, numpy `ref.py adc` | **Done** 2026-12-08: `lib/inl/adc/` (ramp and sine code density with the input guessed and the overdrive check, stepped input by the share's balance point, both lines with exact multinomial or binomial u, missing codes, `detect.ts`), core request `adc` and fixture `adc`; synth truths within 4 u, sine amplitude 130.010 ± 0.015 LSB; numpy (`ref.py adc`) within 1.1·10⁻¹⁴; owner's A0/B0 detected as DAC staircase ([notes-L11a.md](notes-L11a.md)) |
| L11b | ADC tests, page: mode switch, histogram and transition-level charts, ADC tiles and table | **Done** 2026-12-08: the Inspector's Test section (mode detected with its reason, typed with undo; the histogram's input assumed or typed), ADC logs left out of the DAC analysis (D26), the code histogram with the ideal density and the transition-level chart (`lib/inl/chart/adc.ts`), ADC tiles and notes, the Codes table with TSV, `inlAdc.ts` words; area `adc` of `npm run ui` ([notes-L11b.md](notes-L11b.md)) |
| L11c | ADC tests, exports: tables, figures, report, session and link for an ADC result | **Done** 2026-12-08: the ADC Codes as CSV/TSV and the code histogram as CSV (`lib/inl/export/adcTables.ts`), the ADC box's chart as figure slot `adc` (PNG/SVG/PDF, its own export button), an ADC tests table with notes and charts in the report (PDF and HTML), the typed mode and input kept in sessions, the settings link (by a hash of the log id) and the kept settings; checks in area `adc` of `npm run ui` ([notes-L11c.md](notes-L11c.md)) |
| | **Phase 4: polish and release** | |
| L14a | Theory section with citations, claims.md, howto.md | **Done** 2026-12-08: a theory section below the shell, folded by default, with seven topics (INL and DNL with the LSB and the lines, pooling and error bars, runs and drift, bit weights and carries, the Allan deviation, the ADC tests, the assumed full scale), 18 KaTeX equations and citations of IEEE 1241-2010, IEEE 1658, TI SLAA013, Doernberg et al. 1984 and Zięba 2010 by clause, section or equation; the tiles, ADC tiles and hints link to their topic; [claims.md](claims.md), [howto.md](howto.md), area `theory` of `npm run ui`; notes in [notes-L14a.md](notes-L14a.md) |
| L14b | Accessibility (axe), High Contrast, key map, phone width; area `a11y` | **Done** 2026-12-08: axe-core in Light, Dark and High Contrast on the shell with the owner's logs, the Inspector, every dock and chart tab, the Export menu, the key map, the theory and the ADC box, 0 serious or critical (7 per theme before); the tiles' notes as `dd`, text on the accent in `--pl-accent-ink`, underlined citations, the charts repainted on a theme switch; a key map dialog from a Keys button and `?`; the Tab order and focus rings and 390×844 checked; area `a11y` of `npm run ui`; notes in [notes-L14b.md](notes-L14b.md) |
| L15 | Benchmark against a Python/numpy script, Excel and MATLAB on the owner's files; full UI harness | **Done** 2026-12-08: `npm run bench` times the tool and three quick scripts (numpy, MATLAB, Excel through COM) on A0/B0: tool 0.47 s in Edge (drop → summary), numpy 0.76 s, MATLAB 6.6 s warm (6.2 s start-up), Excel 12.9 s; per-code INL/DNL within 1.2·10⁻³ LSB (A), 4.6·10⁻⁵ (B), 6.4·10⁻⁴ (A − B), all from the scripts pooling A's pre-run visit, the fast runs and edge readings; the full UI harness passed at `c9208c5` (432 checks) ([notes-L15.md](notes-L15.md)) |
| R1 | Release: status note, README, CLAUDE.md, licences, backlog for what is left | **Done** 2026-12-08: the status note final (what works, how it is checked, what is not done yet; EN and NB), a row in README's tools table, the CLAUDE.md entry, nothing new for `/licenses` (`npm run check:repo`'s licence coverage passes; KaTeX, STIX Two Text and the bib entries were listed before), the backlog rows below; no merge |

| | **Phase 5: studio rework** (the owner's test of R1, 2026-12-08: R13–R16) | |
| V0 | Research: the studio layout (regions, the Results rail and which FoMs it shows, the Theory panel), the differential sweep, the charts as the plotter's figures, the interaction layer (zoom, pan, history, visibility, colours, annotations); splits V1–V6 | **Done** 2026-12-08: [notes-V0.md](notes-V0.md), D27–D37, the steps below in [milestones-2.md](milestones-2.md); the charts keep their display lists with a frame contract (D35), not the plotter's figure model; owner questions Q1–Q5 in the notes, defaults taken |
| V1a | Studio regions (page): Logs & Setup left (Logs + Inspector), the Results rail right with today's tiles, the overview as the stage's Sweep tab, `inl.layout.v2` | Done 2026-12-08 ([notes-V1a.md](notes-V1a.md)) |
| V1b | Tab strip (primary tabs, More ▾, Show ▾) and the toolbar's one source switch for chart and rail; ADC charts as tabs (page) | Done 2026-12-08 ([notes-V1b.md](notes-V1b.md)) |
| V1c | The Results rail: common and folded FoMs per source, missing codes, links to chart, code and theory, hints in the rail (page); the common values without scrolling at 1280×800 and up | Done 2026-12-08 ([notes-V1c.md](notes-V1c.md)) |
| V1d | Theory as a panel over the rail; narrow and phone (headline strip, sheets); the inventory area (page) | Done 2026-12-08 ([notes-V1d.md](notes-V1d.md)) |
| V2a | Differential sweep (engine): `pair:diff`/`pair:cm` log views matched in time, `worker/coreOverview.ts`, B-SWEEP | Done 2026-12-08 ([notes-V2.md](notes-V2.md)) |
| V2b | Differential sweep (page): with a pair, the Sweep tab draws A − B, with P, N and CM as traces that can be shown | Done 2026-12-08 ([notes-V2.md](notes-V2.md)) |
| V3a | Charts on a frame (engine): `lib/inl/plot/frame.ts`, `legend.ts`; results, ADC and architecture charts with views, styles and named traces | Done 2026-12-08 ([notes-V3a.md](notes-V3a.md)) |
| V3b | Charts on a frame (engine): compare (split), noise, drift and the Sweep's lanes | Done 2026-12-08 ([notes-V3b.md](notes-V3b.md)) |
| V4a | Views and plot state (engine): `view.ts` (zoom, pan, box, fit, history), `plotState.ts` (session, link, kept settings, undo labels) | Done 2026-12-08 ([notes-V4a.md](notes-V4a.md)) |
| V4b-1 | Views on every chart (page): zoom, pan, box zoom, fit, Y fit, Back/Forward, the modifier wheel and hint, tools V/H/Z, keys, touch; the Sweep zoomed through the worker; area `plotview`; B-PAN | Done 2026-12-08 ([notes-V4b-1.md](notes-V4b-1.md)) |
| V4b-2 | Looks (page): stable trace ids and names, the legend in the canvas (hide, colour, drag), Traces ▾, the look undo, session, link and kept settings; exports as on screen | Done 2026-12-08 ([notes-V4b-2.md](notes-V4b-2.md)) |
| V5a | Annotations (engine): text, arrow and a marker on a code, drawn and hit-tested, in the plot state | Done 2026-12-09 ([notes-V5a.md](notes-V5a.md)) |
| V5b | Annotations (page): tools, editor, drag, delete, undo, in exports and the report | Done 2026-12-09 ([notes-V5b.md](notes-V5b.md)) |
| V6a | Polish (page): the faults seen in V4b-2 and V5b shots (phone tab strip, the Sweep's two Traces controls and its wrapping zoom row, the hover readout over the legend, long legends BL430), docs (module maps, design.md, ux.md, howto.md, the status note) | Done 2026-12-09 ([notes-V6a.md](notes-V6a.md)) |
| V6b | Final check: every area of `npm run ui` on the new layout, shots in Light, Dark and High Contrast at 1440, 1280, 1024 and 390 in EN and NB looked at through contact sheets, B-JS and B-OWNER, the R14 no-scroll check and the inventory area | Done 2026-12-09 ([notes-V6b.md](notes-V6b.md)): 30 shots in nine contact sheets (area `shots`), the phone chart filling the stage, whole headline labels, status chips with an ellipsis, a readable More ▾ and × fixed; BL436–BL437; whole `npm run ui` 888 PASS. **B-JS fails**: 200.7 kB gzip of 120 (112.8 at L10, not measured since), left for a step of its own (BL438) |
| V6c | One-code charts (page, owner 2026-12-09: on Drift "it is not clear and easy to change which code is plotted"): a code selector in the head of Drift, Averaging and Auxiliary (◀ ▶, a typed code, Drift's "Largest spread"), a title saying why that code shows, Page Up/Down; the same pick as INL/DNL | Done 2026-12-09 |
| V6d | B-JS back under 120 kB gzip (200.7 kB at V6b, BL438): code the first view does not need loaded on first use, a check that fails when B-JS is passed | Done 2026-12-09 ([notes-V6d.md](notes-V6d.md)): B-JS 114.6 kB gzip (202.6 at the start), checked by area `bjs`; B-SETTING unchanged since R1 by an A/B |

**State at the end of the plan** (2026-12-08, R1). Every step L0–L15 and R1 is done on the branch `inl-dnl`. The tool
is at `/inl-dnl/main` with its card on the main page: HMC8012 logs and the files `lib/waveforms` reads, joined
across files; steps, visits, levels, runs and codes found on their own with every setting a default with a way back;
INL and DNL on the terminal, best-fit and ideal lines (the ideal one assumed from the data, D25) with D23's error bars;
P/N pairs with the clock fit, the differential and the common mode; runs, logs and sides compared, drift model,
reference, code and auxiliary logs, noise, up/down, limits; bit weights, major carries, Allan deviation, curve fit and
"What stands out"; ADC histogram (ramp, sine) and stepped tests; tables, figures, the one-page report, the numpy script,
session file, settings link, kept settings and recent logs; the theory with citations, a key map, Light, Dark and High
Contrast, phone width, EN and NB. **How it is checked** (in `scripts/harness/inl/`): `npm run check` (the engine's
unit tests and the numpy references `ref.py`, within 10⁻⁹, the synth truths and the coverage study, the owner's A0/B0
against notes-CPE.md), `npm run ui` (`next build`, then every browser area against `next start` on 3028; 432 checks
at `c9208c5`; `--area <name>` runs one), `npm run bench` (the tool against numpy, MATLAB and Excel on A0/B0,
[notes-L15.md](notes-L15.md)); `npm run verify` at the root. **What is left** is in `docs/backlog/inl-dnl.md` (in `other.md` until V5b), none
scheduled: reading and pairing (BL239–BL243, BL251 several pairs, BL255–BL257, BL294), linearity and error bars
(BL244–BL247, BL258, BL270, BL287, BL299, BL400), the page and its charts (BL250, BL253–BL254, BL259–BL269, BL271–BL273,
BL289–BL290, BL297), architecture, drift and linked logs (BL285–BL286, BL291–BL293, BL295–BL296, BL298), ADC tests
(BL401–BL407), exports and memory (BL238, BL274–BL284, BL288), theory and checks (BL248–BL249, BL408–BL412). **The
merge into `main` waits for the owner's test** (owner, 2026-12-08); at the merge, the conflicts named in
[coordinator.md](coordinator.md) (the `fft` branch's StudioTokens filter, `lib/plotter/scene/`) are resolved as it says.

**State at the end of phase 5** (2026-12-09, V6b). The owner's test of R1 asked for R13–R16; every step V0–V6b is done
on `inl-dnl`. **R13**: the theory is a non-modal panel over the Results rail (full screen on a phone), opened from the
title bar, every "i" and term and `#inl-theory-<topic>`, loaded on first use (D33). **R14**: a studio of Logs & Setup on
the left, the stage with one tab strip (primary tabs, More ▾, Show ▾, the view tools, Notes ▾, Traces ▾, the export),
the Results rail on the right with the common values on screen without scrolling at 1280×800 and up, a headline strip
below 1024 px and sheets on a phone (D27–D32). **R15**: with a pair, the Sweep shows A − B matched in time, P, N and
the common mode as traces to show (D34). **R16**: every chart is a display list on a frame (D35) with zoom, pan, box
zoom, fit, Back/Forward and the modifier wheel; a legend in the canvas and Traces ▾ to hide and colour each trace, kept
with the session and undo; text, arrows and code markers as notes, in the exports and the report (D36, D37). **Checks
at the end**: `npm run ui` 888 PASS in 19 areas (with studio's R14 no-scroll checks and the inventory of R1's 189 test
ids), the area `shots` (110 checks, the contact sheets looked at), `npm run check`, `npm test`, `npm run typecheck`,
`npm run check:repo` and `npm run verify`; B-OWNER, B-SETTING (when the workstation is not loaded by other runs),
B-PAN and B-SWEEP within budget, **B-JS not**: the page's own first-load JavaScript is 200.7 kB gzip against 120 kB
(BL438; numbers in notes-V6b.md). **Waiting for the owner**: their test before the merge into `main`, and V0's five defaults
([notes-V0.md](notes-V0.md) §8: the chart that opens, the common FoMs, other sources in the rail, trace colours, the
code marker), taken and still unanswered. What is left is in `docs/backlog/inl-dnl.md` (BL413–BL438 for phase 5; BL430 was done in V6a).

## How a step is run

Follow [docs/agent-workflow.md](../agent-workflow.md):

- The main session is the coordinator. One step agent at a time, with the watchdog the workflow describes.
- Heavy steps split into research (a `notes-<step>.md` under 10k tokens), code (a fresh agent from the brief and the
  notes) and check. Engine and page are separate steps; page steps get less than seems to fit.
- Each step stays under about 200k tokens of context. A brief names the files to read from the module map
  ([modules.md](modules.md)), never "read everything". Files over 40 kB are read in parts.
- Every step updates [modules.md](modules.md) for the files it adds, splits or removes, writes its
  `notes-<step>.md`, and sets its row above.
- Work left out of a step goes to `docs/backlog/inl-dnl.md` with the next free `BL<n>` from
  [docs/BACKLOG.md](../BACKLOG.md).

## Start here (prompt for a new session)

> Read `CLAUDE.md` and `docs/agent-workflow.md`, then `docs/inl-dnl/plan.md`, `decisions.md` and `milestones.md`,
> and the parts of `architecture.md`, `performance.md`, `ux.md`, `design.md` and `security.md` that the next step
> names. You are the coordinator, on the branch `inl-dnl`. Set up the watchdog, find the first step that is not done
> in "Phases and status", brief one agent for it, check its work against the step's "done when" in milestones.md,
> and go on to the next step without stopping.

## Files of this plan

- [decisions.md](decisions.md): every decision with its status and reason (D1 and on).
- [research.md](research.md): the answers in short and the sources (L0), with [research-methods.md](research-methods.md),
  [research-steps.md](research-steps.md) and [research-tools.md](research-tools.md) (the features list, R8).
- [architecture.md](architecture.md): the data model, the pipeline, the worker, what is reused from the site (L0).
- [performance.md](performance.md): budgets, fixtures, how they are measured.
- [ux.md](ux.md): the flow, the first minute, interaction rules. [design.md](design.md): the page's look.
- [security.md](security.md): what the tool reads and writes, and the limits.
- [milestones.md](milestones.md): every step's scope and "done when" (L0–R1); [milestones-2.md](milestones-2.md) the same for phase 5 (V0–V6), with [notes-V0.md](notes-V0.md) as its research.
- [test-files.md](test-files.md): the owner's logs and the generated fixtures.
- [coordinator.md](coordinator.md): the hand-over of 2026-12-08: state, the paused L11a, how steps were run, the agreements with the FFT plan.
- [modules.md](modules.md): the module map, one line per file (the page's files in [modules-page.md](modules-page.md), the harness in [modules-harness.md](modules-harness.md), the ADC tests in [modules-adc.md](modules-adc.md)).
- `notes-L<n>.md`: what each step built and left for the next ([notes-L1.md](notes-L1.md)).
