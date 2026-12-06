# Plotter: steps, part 1 (S, B, P)

Part 2 (U, X, E, N, R) is [milestones-2.md](milestones-2.md). Status lives in [plan.md](plan.md).

Size every step by context: one agent stays under about 200k tokens; engine steps (framework-free, checked by tests) are separate from page steps (build, browser, screenshots). Research steps write `docs/plotter/notes-<step>.md` (under 10k tokens) and change no product code. Every step ends with `npm run verify` and the plotter harness passing, the module map and [findings.md](findings.md) updated, and one commit.

## Harness

`scripts/harness/plotter/` with its own `package.json` (`playwright-core`, `tsx`; `node_modules` git-ignored), like `scripts/harness/smith/`:

| Command | Runs |
|---|---|
| `npm run check` | Node checks of `lib/plotter` and `lib/waveforms`: readers on every fixture, history and gesture properties, transforms against materialised copies, pyramid queries against brute force, escaping (security.md §7), workspace validation, the FFT handoff (F39) |
| `npm run ui [base URL]` | `next build` then browser scripts (Edge, else Chrome, else Playwright's Chromium) against `next start` on **3026**: open each fixture, the legend corners, drag then Undo, keys, export of each format, network and storage checks |
| `npm run perf` | the budgets of [performance.md](performance.md) §1, printed as one table with pass/fail |
| `npm run shots` | the screenshot matrix of [design.md](design.md) §12 into `out/shots/<step>/` (git-ignored) |
| `npm run bench` | the benchmark of [research.md](research.md) §6: the plotter's tasks as scripted sessions, and the matplotlib/Python and MATLAB scripts when those tools are present |
| `npm run recheck` | all of the above as one table of every step's "Done when" |

Fixtures: [performance.md](performance.md) §3 (generated in Node and required; real files made by LTspice, MATLAB, Python and ngspice on the workstation as optional extras), plus the hostile workspaces and archives of security.md §7. The owner has no test files of their own (Q2).

## Phase 0: foundation

### S0: Survey (research; first step on the branch `plotter`)

Read in parts (outline first for files over 40 kB): `CLAUDE.md`, `docs/agent-workflow.md`, this set, `scripts/check-repo.mjs` (size budget and allowlist), `lib/ui/commandPalette.tsx`, `components/UI/ToolHeader.tsx`, the files named by each **Reported** finding.

- Turn every **Reported** row of findings.md into Verified, Wrong or Changed, with `file:line`.
- Measure the page as it is at 1440×900 and 390 px (heights, canvas size, bars) for F25 and F26.
- Record today's key map, tools and the Analysis tabs' memos.
- Check `OffscreenCanvas`, `transferControlToOffscreen`, `launchQueue`, `PerformanceObserver('longtask')`, `measureUserAgentSpecificMemory` in the browsers on the owner's PC (Edge, Chrome, Firefox where installed) and in the harness's mobile emulation.
- Note which run this is (plan.md "Two runs side by side") and the machine and browser; the cloud run skips the next item and records what its sandbox has instead.
- On the owner's **workstation**: list the tools of [plan.md](plan.md) "Approved installs" with `command -v` and their known install paths only (**never search the home or OneDrive folders**, CLAUDE.md); check how LTspice runs in batch mode and writes `.raw` (binary and ASCII, `.step` runs), how MATLAB (`matlab -batch`) writes `.mat` v5 and v7.3, and how ngspice writes `.raw`. Then install the items of plan.md "Approved installs" that the workstation lacks (all approved on 2026-12-04); anything outside that list needs the owner's approval first.
- Confirm port 3026 is free; read how the Python playground's service worker is registered and scoped.

**Done when:** `notes-S0.md` answers every item; findings.md has no **Reported** row left.

### S1: Harness and baseline

Create the harness, the fixture generator (generated files, plus `fixtures/make-real.mjs`, which runs LTspice, MATLAB and Python when present and skips each with a note when not), `docs/plotter/modules-harness.md` and `docs/plotter/test-files.md` (what each fixture is, how it is made, which tool and path on the owner's PC). Write `npm run check` around the current code (existing unit tests stay where they are) and `npm run ui` with the checks that **currently fail** marked as expected failures with their finding id (F1, F2, F14, F30–F34), so each later step turns one green. Run `npm run perf` once and write the baseline into `notes-S1.md`.

**Done when:** all commands run from a clean clone (real fixtures skipped with a note where a tool is missing); the baseline table is in `notes-S1.md`; the coordinator has shown the owner the baseline next to the budgets, and the owner has kept or moved them.

### S2: Screenshot matrix and benchmark baseline

`npm run shots` for the matrix; `notes-S2.md` holds the baseline set's path and a short list of what looks wrong. The coordinator runs the benchmark of [research.md](research.md) §6 (D36): the plotter's side as harness scripts (`npm run bench`), matplotlib and Python as scripts, MATLAB with `matlab -batch`, Excel and LTspice's viewer as counted steps.

**Done when:** the shot set exists and the benchmark table in `notes-S2.md` has every task for the plotter and each alternative, with each number labelled timed or counted.

## Phase 1: correctness

### B1: Small bug fixes (page)

- Legend options from a typed constant list of `LegendPosition` with labels; no cast (F1). Read old saved values (`top-right` …, `hidden`) as their new names.
- Legend over all lanes: one legend grouped by lane (F14).
- Histogram and Eye show which trace they use, with a picker in the mode's settings (F15; several traces in N5).
- Formula chips insert at the caret, or wrap the selection (F18), and insert names the formula parser accepts (F50).
- Distinct icons for Reset view and Fullscreen (F17); hint text that matches the behaviour (F24).

**Done when:** the expected failures for F1 and F14 pass; a unit test covers old legend values; `npm run verify` passes.

### B2: Undo model (engine, then a small page part)

Gesture API and labels in `lib/plotter/history.ts` (architecture §4); separate view limits from the document (architecture §3, **SPIKE**: `figure.view` or a sibling `view`); state keyed by a figure id (D41); `usePlotCanvasPointer.ts` calls begin/update/commit/cancel; pan and zoom only touch the zoom history; Undo/Redo tooltips show labels; the undo feedback of ux.md §4 (D37: status line and selection flash, no toasts); Esc cancels a running drag.

**Done when:** property tests show that any sequence of gestures then the same number of Undos returns the first state; a click without movement adds no entry; the browser check "drag a marker, Undo, it is back where it started" passes for marker, annotation, legend and divider drags; workspaces saved before B2 load; `npm run verify` passes.

### B3: Security fixes (engine)

`lib/plotter/escape.ts` and its use in every exporter (X1–X5), workspace schema validation (I1, L2; missing fields filled from the defaults, F45), archive and size limits (I2, I3), the greps of I4 and I5 in the harness.

**Done when:** every security.md §7 row for I1–I5 and X1–X5 passes; the exported Python and TikZ of the hostile labels fixture parse and keep the labels as text; `npm run verify` passes.

## Phase 2: performance

### P1: Main-thread quick wins (page)

- `resolvedTraces` dependencies `[datasets, traces, figure.waterfallOffset]` and stable trace objects (F5, F6 per-frame part).
- Analysis: compute only for the open tab, keyed on trace id and data revision; debounce during gestures (F10).
- Zoomed auto-Y from the pyramid (F7); decoder cache (F9); worker replies transferred (F11); minimap `ResizeObserver` (F12).
- Autosave split: workspace JSON (no arrays) on the main thread; datasets written natively to IndexedDB only when the dataset list changes (F4); remove the second and third copies.

**Done when:** B-LONG and B-SAVE pass on `gen-10M-4ch`; B-PAN improves by the A/B; autosaves written before P1 still restore; `npm run verify` passes.

**Checkpoint 1.** The owner compares `plotter` (Claude) with `main` (Gemini) and decides; nothing is merged while both runs go on (plan.md "Two runs side by side"); the owner uses the plotter for a few days with B1–P1 in place and reports anything that feels wrong.

### P2: Data model (engine)

`lib/plotter/data/`: time axes (architecture §5), the precision setting (D9: Auto, Always 64-bit, Always 32-bit), draw-time transforms (§6), pyramid with smallest positive value and progressive levels (§7), digital window search and XY reduction (F13). Revisit the reader caps of B3b (notes-B3.md: 20M rows, 2^27 numbers per file) so they follow the precision setting and the memory rule of performance.md §2 instead of a fixed count. `lib/waveforms` output is converted, not changed, so the FFT tool keeps working.

**Done when:** for 10 000 random (transform, window, fixture) cases the drawn minima and maxima equal those of a materialised copy; uniform detection is right on every fixture, including the real LTspice and MATLAB ones; each precision setting gives the expected array type and memory; B-MEM passes; the FFT handoff check passes; `npm run verify` passes.

### P3a: Data worker and renderer: research

Read `lib/plotter/engine.ts`, `engineExtras.ts`, `layout.ts`, `overlayRenderer.ts` in parts, and the PCB viewer's `lib/pcb/render/view.ts` for the gesture approach. Decide what moves to the worker (base layer) and what stays (overlay), the protocol (architecture §8), how text measurement works in the worker (`OffscreenCanvas` 2D supports `measureText`; confirm fonts load in a worker with `FontFace` and `self.fonts`), and the fallback.

**Done when:** `notes-P3a.md` lists the split by function, the protocol, the risks, and a two-step plan for P3b/P3c that fits the token budget.

### P3b: Data worker and renderer (engine)

`lib/plotter/worker/`, `lib/plotter/render/`, `lib/plotter/storage/` as `notes-P3a.md` says; renderer tests that draw into a Node-side canvas stub or compare display operations. Also from P2c (notes-P2.md): the progressive minimap from the pyramid as it builds; zoomed log auto-Y with an offset answered in the worker without blocking; sampled time axes with repeated times treated as ascending (not unsorted).

**Done when:** the worker, driven by unit tests, loads every fixture, renders frames, answers hover and analysis, saves and restores datasets natively; message validation tests pass (M1, M2); `npm run verify` passes.

### P3b4: Sliced analysis (engine)

Added by the coordinator after P3b2 (notes-P3b.md): measurements, statistics, fits, eye and matrix rows still run as one step of 240–470 ms each on `gen-10M-4ch`, so a hover or frame can wait behind them. Make each a resumable computation over sample ranges (partial sums, mergeable histograms, chunked edge search, fit iterations as slices), with the same results.

**Done when:** every analysis job on `gen-10M-4ch` yields at least every 10 ms; results equal the one-step functions on 1000 random cases; a hover sent during a running job is answered within 16 ms; `npm run verify` passes.

### P3c: Wire the worker into the page (page)

The page keeps metadata only; gestures move the last frame with a CSS transform and request new frames (newest wins); the main-thread fallback runs the same renderer.

**Done when:** B-PAN, B-PAN-W, B-HOVER and B-LONG pass; the fallback path passes `npm run ui` with `OffscreenCanvas` disabled; the screenshot matrix shows no change except where expected; `npm run verify` passes.

### P4: Streaming load (engine + page)

Stream large text files (`File.stream()`, `TextDecoderStream`) and binary readers in chunks in the worker; progress, Cancel, the overview as soon as the first pyramid level is ready; import errors with line and column (D29, ux.md §5). Changing the precision setting offers to re-read open files whose bytes are still available, and a file refused at the size limit is offered at 32-bit (both left from P2c). Readers write samples at the chosen precision directly (P2a: today they build 64-bit arrays and convert, so a 32-bit file briefly needs twice its memory).

**Done when:** B-OPEN-CSV and B-OPEN-RAW pass; Cancel frees memory; `gen-csv-messy` reports line 1042 with the decimal-comma fix; `npm run verify` passes.

### P5: Lazy loading (page)

Chunks of architecture §11 loaded on first use, with a small inline progress where a chunk takes noticeable time.

**Done when:** B-JS and B-START pass; each lazy feature works on first use in `npm run ui`; `npm run verify` passes.

### P5b: Site-wide first-load trim (site, then page)

Added by the coordinator on 2026-12-06: after P5 and N1r the plotter's first load was 282.0 kB gzip against B-JS ≤ 282 kB, and about 176 kB of it is code every page of the site loads (notes-P5.md: React and Next.js 75 kB, the site-wide i18n of `common`, `home` and `pdfTools` 27 kB, the PDF tool list 12 kB, `page-meta.json` and citations 30 kB). Move what a page does not need for its first paint out of `_app` and the shared components: the footer's per-route date, commit and hash without shipping every route's metadata, the citation code on first use of Cite, each tool's strings and lists only on the pages that use them. Every page of the site keeps working and looks the same.

**Done when:** B-JS has at least 30 kB of headroom; the first load of `/`, `/text-case/main` and `/pdf/main` is measured before and after and none grows; the footer, Cite dialog, language switch and home page work on every route; `npm run verify` passes, and the plotter, resistor, Smith chart, EM simulation, calculator, PDF and QR harnesses' quick checks still pass.
