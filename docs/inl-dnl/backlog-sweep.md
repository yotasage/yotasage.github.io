# INL & DNL analyser: backlog sweep (plan, 2026-12-18)

The owner asked on 2026-12-18 to work through every open INL & DNL backlog item ([inl-dnl.md](../backlog/inl-dnl.md),
[inl-dnl-2.md](../backlog/inl-dnl-2.md)): 151 rows, 149 here. BL575–BL576 are step K0, being built now. Branch
`inl-dnl-3`. The coordinator runs one step agent at a time
([agent-workflow.md](../agent-workflow.md), "Rules for the next large piece of work") and commits after every step.
A step that closes an item moves its row to `docs/backlog/done.md`.

**How each verdict was reached** (research agent, read-only): grep of `lib/inl/`, `components/Inl/`, `lib/ui/i18n/inl*.ts`,
`scripts/harness/inl/`, the module maps and the step notes naming each id. **done**: built
by a later phase, with the proof in the row. **obs**: the design moved on. **owner**: needs the owner's choice, or
another tool's coordinator (shared plotter/studio files, CLAUDE.md "The studio tools look and work as one").
**open**: still to do. "?" marks what was not fully checked.

Kinds: E engine (tests only), P page, X export, H harness, T theory. Sizes: S < 300 lines, M, L > 1500 lines.

## Status: K9, K17, K18, K18b, K18c, K13b, K13c, K15, K19a, K19b, K19c, K7p, K16, K20, K20b, K25a, K25b, K26a, K26b, K27a–K27d and K21 done (2026-12-23; K25a and K25b stopped early by the owner with their items committed, their last checks run in the final verify); next K22 with K24a, then K23, K24b and K24c; BL471 after the FFT coordinator's answer; BL491 after the plotter's caption seam and the owner's caption text;  BL408's owner parts open

**Final verify after K25a and K25b** (2026-12-20, 85c593e0, no agent running, the owner's A0/B0 and A3/B3): `npm run typecheck`, `check:repo` (9 of 9) and `build:export` (71 routes) pass; the unit tests on Node 22 pass 2 360 of 2 370 with 3 skipped and 7 failing under the whole suite's load, each passing alone on Node 22: levels.test.ts' 16-bit timing (2.36 s against 2 s), the plotter's F52, exportRun (tikz slices) and sliced.test.ts (which also passes alone now), and lib/bench's webserial stamp, lib/serial's captures and colorRules; lib/plotter, lib/serial, lib/bench, lib/waveforms and lib/dsp are unchanged on this branch since main. `npm run check`: every golden, Python and TikZ figure check passes; the 10 known t-factor differences (3.0–3.9·10⁻⁹, scipy 1.11.3) and B-SETTING (186 ms, then 90, 135 and 127 ms in three runs of the core alone: the one-reading budget's spread, not a regression). `npm run a3` and `npm run bench` pass. `npm run ui`: 2 135 PASS, 2 FAIL, both checks that predate K13b and K15, fixed in the harness: area parts now waits for the slowed part `pick` (K13b's lazy chart-strip selects) before timing the More ▾ chart's wait, and ui-rows.mjs opens the limits' "Per code range, curve, check" and takes the limit's unit (named by its own aria-label beside the labelled number) as named; areas parts and studio then 114 PASS, 0 FAIL.

Done and committed on `inl-dnl-3` (not pushed): K0 (198ff813), K1 (6bd14a93), K2 (11e51ebd), K3 (76c1d660), K4
(0763ff62), K8 (2ff9d75c), K6a's research notes (ba871f0c), K5 (1dfe0fff), K13a (f3e23b38), K6b (notes-K6b.md), each with its `notes-K<n>.md`; the shared docs merged in
97a5fee3 and faa87e54. After K8, on Node 22 with no agent running: `npm run verify` stopped at `npm test`, 2 211 of
2 221 passing; the 7 failures are outside the sweep's code or timing only: the 3 known plotter budgets and the
plotter's F52 (passes alone), two serial-monitor tests in `lib/serial/page/` (captureMigrate "old forms…" and
exampleModel "the GPS receiver's sentences…"; `lib/serial` is unchanged on this branch and they pass alone), and
`levels.test.ts`'s 16-bit timing (alone 0.71–1.93 s at HEAD against 0.91–1.80 s at 5af6946e, a 2 s budget missed
under the whole suite's load, not a slowdown). `check:repo` and `build:export` (71 routes) pass. On this laptop
Python 3.11 / scipy 1.11.3 gives 10 t-factor differences of 3–4·10⁻⁹ in `npm run check` (the earlier checks used
scipy 1.17.1). B-JS was 119.9 of 120 kB after K8; K13a (f3e23b38, BL499) brought it to 115.7 kB.

**K7** (BL285, BL286, BL287, BL271, BL272, engine halves) is done: [notes-K7.md](notes-K7.md), with the page parts left for a page step listed there (rows narrowed). K6c (the run model, BL247, BL244, BL584) is done: [notes-K6c.md](notes-K6c.md), with page words left for the coordinator there. K7's page parts were done in **K7p** (2026-12-19, 828f64d6, [notes-K7p.md](notes-K7p.md); BL592 added for the Inspector's polynomial and the script and report parts). **K16** (2026-12-19, [notes-K16.md](notes-K16.md)) and **K20** (2026-12-20, [notes-K20.md](notes-K20.md); BL475 left for K20b, BL408 narrowed to the owner's parts) are done; K16's agent stopped at a usage limit after its commits, and the coordinator ran its UI areas again afterwards. Their shared docs were merged in one docs step (module maps, backlog, this file). The owner
allowed two agents at once (2026-12-18): an engine step beside a page step, or a research step beside either, with
the lock `.local/harness.lock` and one agent owning the shared docs.

## Counts

done 10 · obs 5 · owner 11 · open 123 (some open items also have a part for the owner, listed under "Questions for the
owner").

## Every item

| id | verdict | kind | size | step | note (proof for done/obs; what for open) |
|---|---|---|---|---|---|
| BL238 | owner | X | M | – | the plotter must receive data (plotter files, its coordinator) |
| BL239 | open, K3 and K25b stopped | E | M | later | a per-visit σ_d drops real edges on A0, B0, A3 and A8 and finds none missed (notes-K25b.md); waits for a log that shows the fault |
| BL240 | done K3 | E | S | K3 | expected code count gates `fillGaps` (with BL257; levels.ts, after K0) |
| BL241 | done K10 | E+P | S | K3/K10 | noisy visits inside a run used, weighted by their σ (`useNoisy`); the page's toggle in K10 |
| BL242 | done K1 | E | M | K1 | clocks for groups of more than 2 logs; a log keeps its clock on a P/N swap |
| BL243 | done K1 | E | S | K1 | linear clock vote (`voteDiffs` in pairs.ts still fills a Map, O(512·E)) |
| BL244 | done (K6c) | E | L | K6 | INL covariance across codes / Monte Carlo bars |
| BL245 | done K5 | E | S | K5 | N on P's codes on N's line (`idealOnCodes`), `PairLinearity.pooledRuns` (notes-K5.md) |
| BL246 | done (K6b) | H | M | K6 | coverage study: segmented, step > 1, drift with partial runs, > 3 runs |
| BL247 | done (K6c) | E | M | K6 | run-to-run bit-weight model for the INL bars |
| BL248 | K4, K25b part done | E | M | later | levels, steps, pairs and 10M per-run tables sliced (K25b, hashes equal); left: allanPlan, drift model end, run model pieces, clock vote window, GC pauses |
| BL249 | done K4 | H | S | K4 | time a 10M-sample text log through the core (`--text10m`) |
| BL250 | done (K16) | P | – | – | a file moves between logs by drag and by keys (LogCards.tsx; notes-K16.md) |
| BL251 | open | E+P | M | K24c | several P/N pairs on the page |
| BL253 | done | P | – | – | Sweep pans and pinches through `usePlotInput` (Overview.tsx, usePlotView.ts:18, V4b-1); its check is BL428 |
| BL254 | done (K16) | P | – | – | lanes fitted to the readings shown, Show ▾ "Values fitted to the view" back (notes-K16.md) |
| BL255 | open | E+P | M | K24c | a range per log |
| BL256 | open | E+P | M | K24c | stage settings per log |
| BL257 | done K10 | E+P | S | K3/K10 | typed expected code count, names missing end codes (with BL240) |
| BL258 | done K10 | E+P | S | K5/K10 | `PairLinearity.diffIdealSuggested` always; the fill-in button in K10 |
| BL259 | done (K16) | P | – | – | split, merge and move visits on the Sweep by Alt and by S, M, [ and ] (sweepEdits.ts; notes-K16.md) |
| BL260 | done (K16) | H | – | – | `offScheduleCsv` in area tables (ui-k16.mjs; notes-K16.md) |
| BL261 | done K8 | P | S | K8 | dock's Notes tab has plain notes (InlDock.tsx:108), not warnings with links |
| BL262 | obs | P | – | – | the studio rework (V1–V2) made the Sweep a tab of its own; charts fill the stage |
| BL263 | done K11b | P | S | K11 | tab and guides kept since L10 (`inl.view.v1`, lib/inl/memory/prefs.ts); left: crosshair readings as axis badges |
| BL264 | done (K15) | P | – | – | values in LSB, V or % FS (units.ts; notes-K15.md) |
| BL265 | obs | P | – | – | V0 §2 / H0: a rail row leads to its chart (`dacTarget`, railRows.ts:135), not the Inspector |
| BL266 | done K11 | E+P | S | K11 | Drift of the differential (paired visits over time) |
| BL267 | done K11b | P | S | K11 | Runs difference view after the normalised fit |
| BL268 | done K11 | P | M | K11 | Drift: pick a visit, several codes, readings strip |
| BL269 | done K9 | P | S | K9 | fixed light middle (`divergingColour(0)`, compare.test.ts:62); fixed-scale choice |
| BL270 | done K5 | E | S | K5 | `linearityNorm.ts` alternates fits and pool until settled; synth bend 0.077 → 9·10⁻⁶ LSB (notes-K5.md) |
| BL271 | done (K7p) | P | – | – | Show ▾ on Up/down: bars on up − down, keep the offset (notes-K7p.md) |
| BL272 | done (K7p) | P | – | – | Show ▾ on Noise: the pair's differential and common mode, the batch-means ratio (notes-K7p.md) |
| BL273 | done (K15) | E+P | – | – | limits per code range, as a curve, value or interval (limits.ts; notes-K15.md) |
| BL274 | done | X | – | – | Export tab: presets, fonts, DPI, preview (lib/inl/exportTab/, notes-E7b.md) |
| BL275 | done | X | – | – | Save all ▾ writes the batch ZIP (lib/inl/exportTab/batch.ts); the settling step's field is BL489/BL497 |
| BL276 | done K12 | P | S | K12 | `SessionView` holds only `source` and `pick` (session.ts:49): add the chart tab, guides, dock tab |
| BL277 | done K12 | P | S | K12 | per-log choices in the link by `logKey` |
| BL278 | done K17 | X | M | K17 | a longer report (second page, chosen in a dialog) |
| BL279 | done K17 | X | S | K17 | report writes → as – (`plainSpaces`, report.ts:50); figure PDFs unchecked |
| BL280 | done K18 | X | S | K17 | the numpy script gives the D23 and run-model bars and the pair's matched differential |
| BL281 | done K12 | E | S | K12 | an incremental SHA-256 of our own for files over 512 MB (`inl.rep.noHash`) |
| BL283 | done K12 | P | S | K12 | `navigator.storage.persist()`/`estimate()` (not in the code) |
| BL284 | done (K25a) | H | S | K25a | the value unit kept over a reload (ui-k25a.mjs, area memory) |
| BL285 | done (K7p) | P | – | – | the pair's Averaging chart from `diffAllan` (notes-K7p.md) |
| BL286 | done (K7p) | P | – | – | Show ▾ on Averaging: 95 % bounds, clipping (notes-K7p.md) |
| BL287 | done (K7p) | P | – | – | Show ▾ on INL: weighted polynomial, AICc, zero ends; the Inspector's polynomial and the script and report parts are BL592 (notes-K7p.md) |
| BL288 | done K17 | X | M | K17 | the Bits chart and hints in the report |
| BL289 | done K11 | P | S | K11 | code chooser done by V6c (`CodeSelector.tsx`); left: codes overlaid, minimum-τ strip |
| BL290 | done K9 | P | S | K9 | predicted-DNL tick on carry bars; P and N Bits side by side |
| BL291 | done (K6b) | E | M | K6 | `DriftLevel.uModel` (drift.ts:63) not in the corrected bars; coverage on the drift path |
| BL292 | open | E | L | K24a | other drift bases (piecewise, splines, per-run bit-weight term) |
| BL293 | open | E | M | K24b | fit a reference log's clock |
| BL294 | owner | E | S | – | waits for BL300 (plotter backlog, shared `lib/waveforms`); check-drift.mjs:147 prints the verdict |
| BL295 | open | E | S | K24b | code log relabels single visits, runs' first/last code |
| BL296 | open | E+P | M | K24b | linked logs: clock fit, nearest match, code log recognised on opening |
| BL297 | open | E+P | M | K24b | ratio mode's unit through `LinearityResult` |
| BL298 | done (K25a) | X | M | K25a | drift model CSV (data row) and P and N beside the pair's Drift model; BL597 for one figure of all three |
| BL299 | done K10 | E+P | M | K5/K10 | `LogSettings.typed`/`nTyped`, the 2ⁿ − 1 guess, the mid-scale anchor; N's fields and the words in K10 |
| BL400 | done K10 | E+P | S | K5/K10 | the core's `assume: false` checked; the page's choice (`IdealDraftMore.none`) in K10 |
| BL401 | open | E | M | K21 | ADC input and code columns in one file |
| BL402 | open | E | M | K21 | ADC gain/offset against a typed ideal; histograms in volts; sine fit with `lib/dsp/` |
| BL403 | open | E | M | K21 | stepped ADC: local ½ crossing, hysteresis, correlated levels |
| BL404 | open | P | S | K22 | bits, lowest code, step tolerance in the Test section (not in InspectorAdc.tsx) |
| BL405 | open | P | S | K22 | ADC notes as warning chips and in the Notes tab |
| BL406 | open | P | M | K22 | zoom on the ADC charts by code range |
| BL407 | open | X | M | K23 | numpy script for ADC tests |
| BL408 | K20 read S7, S8; owner | T | S | – | left: the owner's exact URLs for S10 and S11, IEEE 1241 §6.2 and IEEE 1658 copies, the Riley & Greenhall venue (notes-K20.md "BL408") |
| BL409 | obs | T | – | – | figures built in phase 9 (`lib/inl/theory/linesFig.ts`, `bitsFig.ts`); live numbers are BL476 |
| BL410 | done K8 | P | S | K8 | status note and toolbar row inside a landmark (axe `region`) |
| BL411 | done (K16) | H | – | – | focus rings compared unfocused; keys and axe in Norwegian (notes-K16.md) |
| BL412 | done (K16) | H | – | – | bench `--synth`, `--drops N` median (notes-K16.md) |
| BL414 | done | X | – | – | TikZ (E4a, lib/inl/export/tikz.ts) and matplotlib (P6a–P6b, python.ts) |
| BL415 | obs | P | – | – | W4b-1 moved the Inspector to the right panel; Logs no longer share its column |
| BL416 | done K8 | P | S | K8 | a range chip on the status line; keys on the minimap |
| BL417 | done K8 | P | S | K8 | chart note readable on touch / narrow widths |
| BL418 | done K17 | X | S | K17 | missing-codes row in the report (not in reportInput.ts) |
| BL419 | done K11b | P | S | K11 | selected-code block for ADC logs (ResultsRail's ADC group has none) |
| BL420 | obs | P | – | – | P3 made the theory a full-width tab (TheoryTab.tsx); there is no panel width any more |
| BL421 | done (K20) | P+T | – | – | a paragraph per Results figure, the "i" opens it (theoryParts.tsx; notes-K20.md) |
| BL422 | done | P | – | – | `shown` kept in `inl.plots.v1` (plotState.ts:100, V6a); "per pair" unchecked |
| BL423 | done K9 | E | S | K9 | Sweep A − B by nearest reading for unequal rates |
| BL424 | done K9 | P | S | K9 | Sweep tip gives `diffSe` and the code |
| BL425 | done K9 | P | S | K9 | zoomed charts skip points far outside the x domain |
| BL426 | done K9 | P | S | K9 | the comparison charts' markers drawn by the points in view (same as BL425) |
| BL427 | done K12 | P | S | K12 | `linkPlots` drops `log:<id>` traces (plotState.ts:188) |
| BL428 | done (K16) | H | – | – | CDP touch in area plotview (ui-k16.mjs; notes-K16.md) |
| BL429 | done K9 | P | S | K9 | panels that ignore y take no y wheel or box |
| BL431 | done (K13c) | P | – | – | legend by keyboard (LegendKeys.tsx; notes-K13c.md) |
| BL432 | done K14 | P | S | K14 | notes as rich text (the plotter's `richText`, already imported by frameLook.ts) |
| BL433 | done (K25a) | P | M | K25a | code markers on Runs, Up/down, Logs, Pair and the ADC charts, in every export; BL598 for charts without a code axis |
| BL434 | done K14 | P | S | K14 | keyboard selection and moving of notes; multi-line editor |
| BL435 | done K12 | P | S | K12 | the link drops `shown` (`linkPlots` writes `h` and `c` only) |
| BL436 | done K9 | P | – | K9 | E4c/E4d place it by `fitSide` (results.ts:570); K9 looks once on A0/B0 |
| BL437 | done K8 | P | S | K8 | warnings cut at the status line's end; fade or "+ n" chip |
| BL439 | done K11 | P | S | K11 | Shift+Page step of ten, jump to max \|INL\|/\|DNL\| (CodeSelector.tsx has no PageUp) |
| BL441 | done (K16) | H | – | – | `check-bjs.mjs --modules` (notes-K16.md) |
| BL442 | open | P | S | K22 | headline LSB limit in the input's own unit |
| BL443 | open | E+P | M | K21/K22 | INL/DNL limits verdict on ADC logs |
| BL444 | open | E+P | S | K21/K22 | typed full scale/bits for ADC gain and offset |
| BL445 | open | E+P | S | K21/K22 | histogram gain from a typed input amplitude |
| BL446 | done (K13b) | P | – | – | headline strip one toolbar Tab stop (roving.ts; notes-K13b.md) |
| BL447 | done (K13b) | P | – | – | preset name under Customize… while the tiles fit (notes-K13b.md) |
| BL448 | open | P | S | K22 | Limit… on ADC tiles once BL443 is done |
| BL451 | done (K13b) | P | – | – | trace order in the trace inspector (notes-K13b.md) |
| BL452 | done (K18c) | X | – | – | the session's Python script, one `.py` per source (pySession.ts; notes-K18c.md) |
| BL453 | done (K13b) | P | – | – | Zoom drag mode on the Sweep (notes-K13b.md) |
| BL454 | done (K13c) | P | – | – | chart context menu, the analyser's own in the plotter's look (ChartMenu.tsx; notes-K13c.md) |
| BL455 | done (K18b) | X | – | – | the Sweep's band and run bars as spans at each lane's foot (notes-K18b.md) |
| BL456 | done | X | – | – | legend `outside-right`, `below`, `none` (lib/inl/exportTab/doc.ts:111, E4d) |
| BL457 | done | X | – | – | `cmNoteCorner` picks the free corner (compare.ts; notes-E4d.md "Builders' texts") |
| BL458 | done | X | – | – | E4c stacked y labels: two lines, shrink, shared label (notes-E4c.md); remnants are BL496 |
| BL459 | done | X | – | – | E4d's automatic legend (`freeSpot`, `place_legend`; notes-E4d.md) |
| BL460 | done K9 | P+X | S | K9 | integer code axis ticks on whole codes (not mentioned by E4c/E4d) |
| BL461 | owner | P | S | – | `plotter.export.auto` placeholder: a plotter file, through the coordinators |
| BL463 | K10: narrowed | E+P | S | K4/K10 | free a removed log's readings once no undo entry needs them; the page's part in K10 |
| BL464 | owner | P | L | – | shared studio kit: owner's word, FFT and plotter coordinators |
| BL465 | owner | P | S | – | plotter's React #185 after 98 key presses: plotter file |
| BL469 | done (K13b) | P+H | – | – | native selects → `Pick` (LazyPick.tsx, the part `pick`; notes-K13b.md) |
| BL471 | open | P | M | K13 | notes listed in the Traces tab; one question to the FFT coordinator first (part of BL464?) |
| BL475 | done (K20b) | T | – | – | drift model figure, Figure 11 (driftFig.ts, FigDrift.tsx; notes-K20b.md) |
| BL476 | owner | T | M | – | more interaction after the owner has used the figures |
| BL477 | done (K20) | T | – | – | the Theory tab's print stylesheet and Print button (notes-K20.md) |
| BL478 | done (K19c) | X+T | – | – | the 21 theory figures in the Export tab (theoryDraw.ts, theory.ts; notes-K19c.md) |
| BL479 | owner | T | M | – | shared theory-figure kit (with BL464; FFT coordinator) |
| BL480 | done (K20) | T | – | – | `tickWordProblems`, `gridProblems` in figCheck.ts; three figures fixed (notes-K20.md) |
| BL481 | done (K20) | T | – | – | new words in inlTheoryParts.ts; BL475's go to inlTheoryFig3.ts (notes-K20.md) |
| BL482 | done (K20) | T | – | – | `beforeprint` asks for every figure, Print draws all twenty first (notes-K20.md) |
| BL485 | owner | X | M | – | EPS only if a journal asks (E0: `pdftops -eps` meanwhile) |
| BL486 | owner | X | S | – | poster/beamer pages in the shared `EXPORT_PRESETS`: FFT coordinator |
| BL487 | owner | X | L | – | Export shell to `lib/studio/`: E0 Q7, "later, after the owner's word" |
| BL488 | done (K19a) | X | – | – | INL over DNL as one figure (stack.ts; notes-K19a.md) |
| BL489 | done (K18b) | X | – | – | settling chart's Python, TikZ and CSV; its field is Readings shown (BL591: a profile per step) |
| BL490 | done (K19b) | X | – | – | notes placed and dragged on the preview (notes-K19b.md) |
| BL491 | waits | X | S | – | caption: the plotter's caption seam must change first (notes-K19b.md), then the owner's default caption text |
| BL492 | owner | X | M | – | XLSX: E0 found it not worth it (CSV opens everywhere); ask |
| BL493 | done (found in K18) | X | S | K18 | clock-time ticks in TikZ Sweep and Drift: E4a's `clockTicks` already writes them |
| BL494 | done (K19b) | X | – | – | figures in a link, `&inlx=` (figLink.ts; notes-K19b.md) |
| BL495 | done (K19a) | X | – | – | contact sheet (ContactSheet.tsx; notes-K19a.md) |
| BL496 | done (K18c) | X | – | – | the writers' texts placed clear of the data, checked in check-py and check-tex (notes-K18c.md) |
| BL497 | done (K25a) | X | S | K25a | the Sweep's lane count from the page's own lane list |
| BL498 | INL part done (K18b); shared part waits | X | S | – | the shared page setup's native selects and BL461 via the coordinators |
| BL499 | done K13a | P | S | K13 | export-only values out of first-load modules (B-JS) |
| BL517 | K1 done, 0.9 s open | E | M | K1 | whole-run "ambiguous" candidates, triangle staircase, 6 511 paired visits, `NEAR_SLACK`; 0.9 s: owner |
| BL518 | done K2 | E | M | K2 | settling trims per dwell class |
| BL519 | done K2 | E | S | K2 | long-dwell rule trims too much at 16–60 readings |
| BL520 | owner: leave it | E | S | K2 | a reading on an edge within 6 σ_d; ~3·10⁻⁵ LSB on A3/A8 (notes-K2.md); owner 2026-12-18: a known effect |
| BL577 | done K3 | E | S | K3 | Recognise Instrument control's PC-clock files; pair two by time, no vote (owner 2026-12-18: no note, typed factor is BL581, later) |

## Rules for every step

- Read CLAUDE.md, this file's row and the module map part the step names (`docs/inl-dnl/modules*.md`; `modules.md`
  is 39.9 kB: grep it). Files over 40 kB are never read whole.
- **Budgets:** `InlTool.tsx` 39.6 kB, `worker/core.ts` 38.9 kB, `steps.ts` 37.3 kB, `pairs.ts` 34.2 kB. Split them
  before adding to them. B-JS must stay ≤ 120 kB (112.99 kB at K15, 2026-12-20, near the steps' 113 kB bar: the next step that grows it moves code out first; K13c 111.6 kB, K13b and K18c 110.8 kB, K20 110.2 kB, K16 109.7 kB, K13a 115.7 kB).
- Owner logs, read by exact path only: `C:\Users\jonathse\OneDrive - NTNU\MEAS\A0.CSV`, `B0.CSV`, `A3.CSV`, `B3.CSV`
  and `C:\Users\jonathse\Downloads\LOGS\Long\2\A8.CSV`, `B8.CSV`. The harness's default folder is `E:\…`, so pass
  `--dir "C:\Users\jonathse\OneDrive - NTNU\MEAS"`. For A8/B8: `npm run a3 -- --a3-dir
  "C:\Users\jonathse\Downloads\LOGS\Long\2" --a A8.CSV --b B8.CSV`. Its 15 comparisons are A3's own figures and fail;
  compare what it prints with notes-A8.md's table (64 levels; LSB 96.3184 / 96.3377 mV; max |DNL| −0.1721 / −0.1688 at
  31→32; B 19.0386 s ahead, −1.663 ppm). K1 makes this an A8 case with its own checks.
- Harness in `scripts/harness/inl/`: `npm run check` (unit tests, numpy `ref.py` to 1e-9, goldens, check-py,
  check-tex, coverage), `npm run a3`, `npm run ui -- --area <a>` (port 3028), `npm run bench`. Hold the lock
  `.local/harness.lock` around every test or build run. Known failures to ignore: 3 plotter timing budgets, and the
  check-py legend cases. At the end, `npm run verify`, and `npm test` on Node 22.
- Goldens change only on purpose, named in the notes. Page steps: less than seems to fit; screenshots ≤ 1 000 px wide.
- Commit after each step on `inl-dnl-3` (explicit paths, no push); leave `notes-K<n>.md`; move closed rows to done.md.

## Steps

Order: correctness of results, the page used daily, exports, then large new features; each agent under about 200k
tokens. No step below changes a plotter or studio file; those items are under "Waiting".

### Engine: correctness first

- **K0** (**done 2026-12-18**, [notes-K0.md](notes-K0.md)): BL575, BL576, the levels stage (`levels.ts`, `levelTypes.ts`).
- **K1 Clock** (E, M; **done 2026-12-18**, [notes-K1.md](notes-K1.md)): BL517 (all but the 0.9 s question), BL242, BL243. Files: `lib/inl/pairs.ts` (move the vote to a
  `pairVote.ts` first), `pairTypes.ts`, `pairs.test.ts`, `check-pairs.mjs`, `check-a3.mjs` (an A8 case).
  Bar: "ambiguous" leaves out whole-run multiples (on A8 no 510.8 s), A8 B ahead 19.0386 s ± 1 ms, A3 0.76 s,
  A0/B0 unchanged. A synthetic triangle staircase is paired right by a new test, which fails before. `NEAR_SLACK`
  scales so a header off by whole runs cannot win on 20 000 runs. The 6 511 visits are explained in notes-K1. A
  65 536-edge vote is timed and linear. Risk: a clock regression on A0/B0; K0's `levels.ts` must have landed.
- **K2 Settling** (E, M; **done 2026-12-18**, [notes-K2.md](notes-K2.md); BL520 left by the owner): BL518, BL519, BL520. Files: `settling.ts`, `stepsNoise.ts` (not `steps.ts`), `visitEdits.ts`,
  `levelTypes.ts` (`resolved` trims). Bar: the synthetic logs of notes-A3-steps.md "Step S4" become tests that fail
  before (4 short + 6 long runs keep 4 of 4 settled readings; 30 a code keeps ≥ 28). A3 and A8 DNL change by
  ≤ 2·10⁻⁴ LSB, numpy agrees. Risk: S4 found a lower bar harms A3's late edges, so look at both readings there.
- **K3 Levels and time** (E, M; **done 2026-12-18**, [notes-K3.md](notes-K3.md); BL239 stopped on, BL257/BL241 page parts to K10; after K0, same files): BL240 + BL257, BL241, BL239, BL577 (Instrument control's PC-clock files: read `#Logged By`/`#UTC Offset`, pair two such logs by time with no vote; no note on the page, owner 2026-12-18).
  Files: `levels.ts`, `levelTypes.ts`, `stepsNoise.ts`, `lib/inl/logs.ts` (the rate factor and the HMC8012 note on the
  `LogClock`, not in shared `lib/waveforms/`). Bar: the nonmono fixture numbers its skipped code 20 from an expected
  count without `fillGaps`. A factor 1.002342 gives +240 s over A8's 28.5 h. A0/B0/A3/A8 levels unchanged.
- **K4 Long logs** (E, M; **done 2026-12-18**, [notes-K4.md](notes-K4.md); BL248 narrowed to levels, steps and pairs, BL463's page part to K10): BL248, BL249, BL463. Files: `linearity.ts`, `linearityPool.ts`, `selection.ts`, `pairs.ts`,
  `worker/core.ts` (split first), `removed.ts`, `check-core.mjs`. Bar: `npm run check -- --only core`. A8/B8's longest
  slice drops from 8.9 s to ≤ 50 ms, with byte-identical results, and the cancel during linearity is checked.
  10M: ~10 ms slices.
- **K5 Linearity and the ideal line** (E, M; **done 2026-12-18**, [notes-K5.md](notes-K5.md); BL270 and BL245 done, the page parts of BL299, BL400 and BL258 to K10): BL270, BL245, BL299, BL400, BL258 (engine halves). Files: `linearity.ts`,
  `linearityPool.ts`, `fullscale.ts`, `linearityTypes.ts`, `export/session.ts` (new fields, old files read).
  Bar: the partial-run synth bend falls from 0.05 to < 0.005 LSB; check-linearity against ref.py to 1e-9; coverage
  stays 90–98 %.
- **K6 Uncertainty** (E, L → K6a research notes (**done**, [notes-K6a.md](notes-K6a.md)), K6b code: BL246 + BL291 (**done 2026-12-19**, [notes-K6b.md](notes-K6b.md); BL584 added), K6c: BL247 + BL244 + BL584 (**done 2026-12-19**, [notes-K6c.md](notes-K6c.md)); questions 9–10 answered 2026-12-19: both as recommended): BL244, BL247, BL291, BL246. Bar: check-coverage at
  95 % ± 3 on the new cases (segmented, step 2, drift path, 2–4 runs), A0/B0 bars compared before and after.
- **K7 Noise, Allan, polynomial** (E, M; **done 2026-12-19**, engine halves, [notes-K7.md](notes-K7.md); the page parts of all five done in **K7p**, 2026-12-19, [notes-K7p.md](notes-K7p.md), BL592 left): BL285, BL286, BL287, BL271, BL272 (engine). Files: `arch.ts`,
  `allanCore.ts`, `noise.ts`, `linearity.ts`, `ref.py`. Bar: new numbers against numpy/scipy (`ref.py`; χ² bounds) to
  1e-9 / 1e-6, synth truths.

### Page: what the owner sees daily

- **K8 Status line and notes** (P, S–M; **done 2026-12-18**, [notes-K8.md](notes-K8.md)): BL437, BL261, BL416, BL417, BL410. Files: `ShellParts.tsx` (move status out
  of `InlTool.tsx` first), `InlDock.tsx`, `warnings.ts`, styles, `inlPage*.ts`. Bar: `ui -- --area shell`, `tables`,
  `a11y` (no `region`), `studio`; D42 ≥ 60 % at 390 × 844; EN/NB; Light/Dark/HC.
- **K9 Charts** (P+E, M; **done 2026-12-19**, [notes-K9.md](notes-K9.md), 4ea44a3a; BL589 added): BL290, BL269, BL460, BL429, BL424, BL423, BL425, BL426, BL436 (look only). Files:
  `lib/inl/chart/results.ts`, `compare.ts`, `lib/inl/plot/`, `pairSweep.ts`. Bar: `npm run check` with the changed
  goldens listed, `ui -- --area plotview`, `compare`, `overview`, `contrast`.
- **K10 Inspector fields for K3/K5** (P, S; **done 2026-12-19**, [notes-K10.md](notes-K10.md), 3afa95ab; BL585, BL586 added): BL582 (each band's trims, K2), BL257 with BL240 (the count field, `LevelsResult.expected` in words), BL241 (the `useNoisy` toggle, K3), BL299, BL400, BL258 (page halves), BL463 (the page part: `close` a removed log's parts once its undo entry is gone, the memory held in the Data tab; K4). Files:
  `InspectorStages.tsx`, `SettingFields.tsx`, `inlSettings*.ts`. Bar: `ui -- --area settings`, `traceinsp`, `memory`
  (old kept settings still read).
- **K11 Codes and per-code views** (P, M; **done 2026-12-19** in K11 and K11b, [notes-K11.md](notes-K11.md), [notes-K11b.md](notes-K11b.md); BL421 done in K20, BL588 added): BL439, BL289, BL268, BL266, BL267, BL419, BL421, BL263. Bar: `ui -- --area
  codesel`, `drift`, `arch`, `results`, `theory`.
- **K12 State, link, memory** (P+E, M; **done 2026-12-19**, [notes-K12.md](notes-K12.md), 100cb424; BL583 with it, BL284's units choice left): BL276, BL277, BL427, BL435, BL284, BL283, BL281. Files: `export/session.ts`,
  `plot/plotState.ts`, `memory/`, `useInlMemory.ts`, `ui-memory.mjs`. Bar: session and link round trips in unit
  tests; `ui -- --area memory`, `settings`; the link stays ≤ 4 kB; a streamed SHA-256 equals Web Crypto's on A0.
- **K13 Studio controls** (P, M): BL469, BL446, BL447, BL451, BL453, BL454, BL431, BL471 (BL499 done in K13a, f3e23b38). Split 2026-12-20: **K13b** (**done 2026-12-20**, [notes-K13b.md](notes-K13b.md), 3d34fec8 … c0db2f17; B-JS 110.8 kB) BL469, BL446, BL447, BL451, BL453; **K13c** (**done 2026-12-20**, [notes-K13c.md](notes-K13c.md), da0a6b3e, c20e2e40; B-JS 111.6 kB) BL431, BL454; BL471 once the FFT coordinator answers. Before starting, ask
  the FFT coordinator whether BL471 is part of BL464. Plotter parts are imported unchanged only; if BL454
  would change `CanvasContextMenu.tsx`, it waits. Bar: `ui -- --area toolbar`, `headline`, `plotlooks`, `a11y`,
  `bjs`, and the harness's `selectOption` calls moved to `pickChoice`.
- **K14 Notes** (P, M; **done 2026-12-19**, [notes-K14.md](notes-K14.md), 6aadbfed; BL433's code markers left): BL432, BL433, BL434. Bar: `ui -- --area annotate`, `a11y`.
- **K15 Units and limits** (P+E, M–L; **done 2026-12-20**, [notes-K15.md](notes-K15.md), b085d3a3, 92e30ee3; BL595 new; B-JS 112.99 kB): BL264, BL273. Bar: the exports follow the unit; `ui -- --area results`, `headhome`.
- **K16 Editing on the Sweep, touch, harness** (P+H, M; **done 2026-12-19**, [notes-K16.md](notes-K16.md), 0a2b45f8, 57aea822, 9ddf1f1a; the Sweep made a part of its own first): BL250, BL259, BL254, BL428, BL260, BL411, BL412, BL441. K16 was stopped by the weekly usage limit and finished its last commit after the reset, so the coordinator re-ran its areas (overview, shell, tables, plotview, a11y, bjs) on 2026-12-20 at 6323bdac: 542 PASS, no FAIL, B-JS 110.2 kB; the owner's A0/B0 were skipped (the harness looks under `E:\OneDrive - NTNU\MEAS`, the laptop has them under `C:\Users\jonathse\OneDrive - NTNU\MEAS`; pass `--dir`).

### Exports

- **K17 Report and script** (X, M): BL418, BL288, BL278, BL279, BL298, BL280. **Done 2026-12-19** ([notes-K17.md](notes-K17.md)); BL280 done in K18. Bar: `ui -- --area report`, the
  report's PDF checked with `pdffonts`, and the numpy script run by `check.mjs`.
- **K18 Export tab writers** (X, M): BL489, BL497, BL493, BL496, BL455, BL452, BL498 (its INL part). Bar: check-py and
  check-tex on every case, `ui -- --area exporttab`.
  **K18 done in part 2026-12-19** ([notes-K18.md](notes-K18.md)): BL280 (from K17), BL493 (found done), BL497's `A-B`
  stems. **K18b done 2026-12-20** ([notes-K18b.md](notes-K18b.md)): BL489, BL455, BL497 (Sweep From/To, the settling
  chart's Readings shown, stem clashes), BL498 (INL part). **K18c** (**done 2026-12-20**, [notes-K18c.md](notes-K18c.md), 78d0fe42, 21823286, 2b06de83): BL496, BL452; BL457's writer part; B-JS 110.8 kB.
- **K19 Export tab features** (X, L → K19a (**done 2026-12-20**, [notes-K19a.md](notes-K19a.md), c09f5bcd, 796ab044, b416d251, 76f7051d; BL593 new): BL488, BL495; K19b (**done 2026-12-20** for BL490, BL494, [notes-K19b.md](notes-K19b.md), c761ac32, 31ba15c7): BL490, BL494, BL478, BL491; **K19c** (**done 2026-12-20**, [notes-K19c.md](notes-K19c.md), 00cbc8aa, 1c3130ae; BL596 new): BL478; BL491 waits on the plotter's caption seam (notes-K19b.md) and the owner). BL491 is shared if the
  plotter's caption seam must change.

### Leftovers (added 2026-12-20)

- **K25a Page leftovers** (P+X, M; **done 2026-12-20**, [notes-K25a.md](notes-K25a.md), 414f201d, 028c08ad, 4889d409; stopped early with every item committed: check-py and `--area annotate` after its last fixes, and the Node 22 suite, left for the final verify; BL597, BL598 added; B-JS 112.9 kB): BL284 (the unit kept across reloads, now that K15 gave one; area memory checks it),
  BL298 (the drift model's o(t)/g(t) as CSV; P and N drift charts beside the differential's), BL433 (code markers on
  the More ▾ and ADC charts, with their export), BL497 (the Sweep's lane count asked of the worker in facts.ts).
- **K25b Engine leftovers** (E, M–L; **done 2026-12-20** for BL248's levels, steps, pairs and 10M tables, [notes-K25b.md](notes-K25b.md), fb9e73fc–edc379b6; BL239 left open with numbers; stopped early: the full check, a3, ui, bench and check:repo left for the final verify): BL239 (the step detector's noise scale per provisional visit; K3 stopped on it,
  notes-K3.md), BL248's rest (levels, steps, the pairs' pieces and the 10M per-run tables sliced near 10 ms; split
  steps.ts first).

### Items found during the sweep (added 2026-12-20, after K25a and K25b)

- **K26a Page** (P, M; **done 2026-12-21**, [notes-K26a.md](notes-K26a.md), 3c9ce8ae, 2f33bc58, ef3af01e, fb9dc4f5, f70a5a2e; B-JS 113.2 kB, the bar raised to 113.5; BL599, BL700, BL701 added): BL585 (the Runs view's overlay of the pooled-separately differential's per-run results, `PairLinearity.pooledRuns`; the ideal columns of N on P's codes in the Codes table), BL586 (% FS of the measured span said in the unit or its tooltip when the ideal line is None), BL589 (K9's chart switches and K25a's "P and N beside" in the session file and the link), BL595 (the comparison charts in V or % FS, a per-range limit drawn, its legend name). Bar: `ui -- --area` of the touched charts, memory, results, bjs (≤ 113 kB), a11y.
- **K26b Export** (X, M; **done 2026-12-21**, [notes-K26b.md](notes-K26b.md), 9823fb9a, 9719bb43; K19c's theory.ts folded into figureInput.ts; BL702, BL703 added): BL597 (the pair's Drift model with P and N as one Export tab figure), BL596 (the theory's figures as Python and TikZ with the look applied; offered with no log open), BL592 (K7p's results in the Inspector, the Python script and the report). Bar: check-py, check-tex, `ui -- --area exporttab,exports,report,drift`, bjs.
- **K27** (after K26a and K26b; the owner said to continue 2026-12-22) in three steps, K27a and K27b at the same time. BL588 and BL590 wait for the owner's choice.
  - **K27a Time and settling** (E, W, P; **done 2026-12-22**, [notes-K27a.md](notes-K27a.md)): BL581 (a typed time correction per log), BL591 (settling per step or band), BL463 (removed readings freed with joins in undo reach), BL700 (Up/down for a pair pooled separately), BL701 ("% FS of the measured span" in the Codes CSV/TSV and the Limits tile).
  - **K27b Export** (X; **done 2026-12-22**, [notes-K27b.md](notes-K27b.md)): BL599 (comparison figures with guides and limits), BL702 (the drift stack's legend off the data), BL703 (the palette's dashes, legend and notes on the theory's figures), BL593 (more composed figures, "Combine these figures"), BL594 (notes placed by touch).
  - **K27c Markers and figures** (P, X; **done 2026-12-23**, [notes-K27c.md](notes-K27c.md)): BL598 (markers by visit or time), BL591 (the Export tab's "Settling of"), BL705–BL709, howto.md brought up to date, ui.mjs split.
  - **K27d Drift and clocks** (E, research first; **done 2026-12-23**, [notes-K27d.md](notes-K27d.md)): BL587 (DNL bars under temperature drift), BL704 (the pair's clock fit at a large rate difference), a test for K27a's regrouping fix (75fd8867).

### Theory

- **K20** (T, M; **done 2026-12-20** but BL475, [notes-K20.md](notes-K20.md), 845c9afd, 6323bdac; BL421 from K11 with it; BL408's web pages read, the owner's parts left): BL475, BL477 + BL482, BL480, BL481, BL408 (the web pages only). **K20b** (**done 2026-12-20**, [notes-K20b.md](notes-K20b.md), fd7a1d23, bf2db90d): BL475 (the drift model's figure, Figure 11; 21 figures; B-JS unchanged at 110.2 kB, the figure a lazy chunk of 18.2 kB). Bar: `check-theoryfig`,
  `ui -- --area theoryfig`, `theory`, and a print preview of one page.

### Large features (the owner said to go on, 2026-12-23)

- **K21–K23 ADC**: K21 engine (**done 2026-12-23**, [notes-K21.md](notes-K21.md); BL401, BL402, BL403, BL443, BL444, BL445), K22 page (BL404, BL405, BL406, BL442,
  BL448, BL443–BL445 fields), K23 export (BL407). Bar: `check-adc.mjs` against numpy, `ui -- --area adc`.
- **K24 Pairs, drift, linked logs**: K24a BL292 (drift bases), K24b BL293, BL295, BL296, BL297, K24c BL251, BL255,
  BL256 (engine then page). Bar: `check-drift.mjs`, `ui -- --area drift`, `compare`.

### Waiting (no step)

These need a plotter, FFT or studio file to change, or the owner's word: BL238, BL294 (after BL300), BL461, BL464,
BL465, BL476, BL479, BL485, BL486, BL487, BL492.

## Questions for the owner (the owner, 2026-12-23: everything that needs their input is saved for last; steps go on with the rest)

1. **BL577** (answered 2026-12-18): recognise Instrument control's PC-clock files and pair them by time; no note about a file's origin; the typed correction is BL581, for later.
2. **BL517**: the 0.9 s needs a run with both meters' clocks read near the log starts. Will you record one?
3. **BL408**: can you get IEEE 1241-2023 §6.2 and IEEE 1658 (NTNU)? Else those claims stay uncited.
4. **BL485 (EPS), BL492 (XLSX)**: wanted? E0 judged them not worth it.
5. **BL476 / BL409**: what more interaction in the theory, once you have used it?
6. **BL464, BL479, BL487, BL486**: shared kit, Export shell, poster presets: your word, then the coordinators.
7. **BL461, BL465, BL498 (shared part), BL238, BL294**: for the plotter's coordinator.
8. **K21–K24**: answered 2026-12-23: go on without asking.
   From K21 and K27d: the correlated level uncertainties on by default? The ½ crossing in the Inspector (put under advanced)? BL587: the `shared` rule for DNL bars with few runs?
9. **K6 (notes-K6a.md Q1):** with two runs the run model's honest 95 % interval at A0's code 32 is ±0.033 LSB
   instead of ±0.0068. Default recommended: the run model by default, with a note that one more run narrows the bars
   about 3×; or only from three runs. **Answered 2026-12-19: as recommended** (the run model by default, with that note).
10. **K6 (notes-K6a.md Q2):** the drift model's coefficient term (BL291) always in the corrected bars, no switch
    (recommended), or behind a switch? **Answered 2026-12-19: as recommended** (always on, no switch).
