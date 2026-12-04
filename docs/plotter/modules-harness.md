# Plotter: module map (harness)

One line per file of `scripts/harness/plotter/` (its own `package.json`: `playwright-core` 1.65.0, `tsx`, `axe-core`; `node_modules`, `fixtures/out/` and `out/` are git-ignored). Fixtures and how each is made: [test-files.md](test-files.md). Each step updates the lines for files it adds or changes.

## Commands

- `npm run fixtures`: `fixtures/generate.mjs` (about 4 s; `--force` rewrites, `--only a,b` limits).
- `npm run real`: `fixtures/make-real.mjs` (about 8 s with MATLAB warm).
- `npm run check`: `check.mjs` through `tsx` (about 4 s). Exit 1 on FAIL or XPASS.
- `npm run ui [base URL]`: `ui.mjs` through `tsx` (S1b). Without a base URL it runs `next build` (about 5 s warm), `next start` on 3026, the areas in Edge headless (about 115 s), and stops the server. `UI_ONLY=keys,undo` runs only those areas; `UI_SHOTS=<folder>` saves each area's last screen (keep it outside the repo). Exit 1 on FAIL or XPASS.
- `npm run perf`: placeholder that prints a line (S1c writes it).

## Files

- `package.json`, `package-lock.json`, `.gitignore`: the harness package (S1a).
- `check.mjs`: runs the three check modules, prints one line per check and the summary table (`printSummary` of `lib.mjs`).
- `lib.mjs`: shared helpers: the result recorder (`expect`, `expectFail` → XFAIL/XPASS with a finding id, `note`, `skip`, `guard`), the summary table `printSummary` (PASS, FAIL, XFAIL, XPASS, SKIP, NOTE per group, expected failures by finding), the site's `lib/waveforms` readers loaded through tsx, `parseLikeWorker` (the dispatch of `lib/plotter/worker.ts` `parseBuffer`), fixture paths, the manifest, a seeded generator, probe indices.
- `check-loaders.mjs`: every reader on every generated fixture (counts and 2000 probed samples recomputed from `signals.mjs`, exact), `gen-csv-messy` (broken line, decimal commas; today's timestamp handling as NOTE lines, F44), the real files (ngspice ASCII = binary and the RC formulas, Python's `expect.json`, the stepped run and N1 formats recorded).
- `check-engine.mjs`: history against a model stack; the drag and zoom sequences of `PlotterTool`/`usePlotCanvasPointer` modelled on `history.ts` (XFAIL F2 ×2, F3); `applyTraceTransforms` against a materialised copy; pyramid levels and `decimateWithPyramid` windows against brute-force min/max; the FFT handoff as `FftTool` reads it (F39).
- `check-security.mjs`: X1 (Python export parsed by `py-ast.py`; XFAIL F31 ×2), X2 (TikZ forbidden control sequences; XFAIL F32), X3 (SVG read by a strict XML reader `svgProblems`; colours XFAIL F33, labels PASS), X5 (CSV header recorded), I1 workspaces from `fixtures/hostile.mjs` (XFAIL F30 ×5, newer schema PASS), I2 archives in a guarded child (XFAIL F34 ×2), the I4/I5 grep.
- `ui.mjs` (S1b): the browser run: build, server on 3026, browser (Edge, else Chrome, else Playwright's Chromium), the areas in order, then the session checks (L1 requests same-origin; L3 storage keys against the plotter's prefixes `ys.plotter.`, `ys_plotter_`, IndexedDB `yotasage_plotter_studio_v1`, sessionStorage `yotasage:fft-handoff:`, and the site's `site.`/`ds.`; no uncaught page error; no console error outside the commented allowlist `CONSOLE_ALLOW`).
- `ui-lib.mjs` (S1b): browser helpers: `openArea` (fresh context per area, recorders of page errors, console errors, requests, downloads), `closeArea` (records storage keys), `readState` (the page's own autosave `ys.plotter.autosave.v1` as the state oracle, without the data), `settle` (waits for a newer autosave, then a condition), `snap`/`diffBox` (canvas pixels: coloured count, differing pixels by quadrant), `openFiles` (Data tab file input; "Loaded"/"Restored" toast, error banner or crash), `traceListText`, `hover`, `activeTool`, `waitFor` (every wait has a limit).
- `ui-open.mjs` (S1b): opens 12 fixtures (generated and real) on fresh pages: a trace is drawn and the trace list names every channel the site's reader finds; `gen-csv-messy` XFAIL F44; `gen-10M-nonuniform` timed with a 60 s limit (NOTE).
- `ui-legend.mjs` (S1b): legend list of the Figure & code tab: each corner located by pixel diff against Hidden (XFAIL F1 ×3), Top right, Outside top and Hidden PASS; stacked lanes (a trace moved to lane 2) legend height (XFAIL F14).
- `ui-undo.mjs` (S1b): marker placed with M, dragged, Ctrl+Z (XFAIL F2); click without movement (XFAIL F2); Ctrl+wheel zoom and Pan tool drag then Ctrl+Z (XFAIL F3 ×2).
- `ui-keys.mjs` (S1b): every key of notes-S0.md's key map, one check each (tools 1–7, Z, T, A; C, G, S, F, R, ?, Ctrl+K, Ctrl+Shift+C, Ctrl+Z/Shift+Z/Y, Alt+[ ] ← →, [ ] with Shift, Delete, Backspace, Escape); V, H, M as NOTE (F29); a marker jump with no extremum that way is a NOTE.
- `ui-export.mjs` (S1b): every format of the export dialog downloaded into `out/ui-downloads/` and checked (PNG signature, SVG by `svgProblems` of `check-security.mjs`, PDF header and `%%EOF`, TikZ, matplotlib, ZIP, CSV/TSV, workspace JSON); fails if the dialog offers a format without a check.
- `ui-hostile.mjs` (S1b): S1a's hostile workspace as written (minimal figure: XFAIL F45) and every case of `fixtures/hostile.mjs` laid over the page's own complete autosave (crash XFAIL F30 for a figure that is not an object; refused or cleaned XFAIL F30 ×5; newer schema refused PASS), `traversal.npz` (XFAIL F34), `gen-npz-bomb` (NOTE).
- `bomb-child.mjs`: child process (`--max-old-space-size=256`, 30 s timeout) that opens one `.npz` behind allocation guards (typed arrays over 256 MB throw before allocating) and prints the outcome as JSON.
- `py-ast.py`: parses a generated Python script with `ast` (never runs it); prints its string constants and called names.
- `fixtures/signals.mjs`: the generated fixtures' signals as pure functions of the sample index (hash-based noise), `GEN_VERSION`, and the VCD event walk; shared by the generator and the checks.
- `fixtures/formats.mjs`: byte writers: `.npy` headers, ZIP (stored, deflate, ZIP64 size claims), float32 WAV header, ngspice- and LTspice-style `.raw` headers.
- `fixtures/hostile.mjs`: hostile workspaces (wrong types, hostile colour, `__proto__`/`constructor` keys, 100 000 annotations, figure not an object, newer schema) with their acceptance tests, and the path-traversal `.npz`.
- `fixtures/generate.mjs`: writes the nine required fixtures and `out/manifest.json` (size, SHA-256, format, counts), and `out/hostile/`; keeps files whose size and hash match.
- `fixtures/make-real.mjs`: runs ngspice, MATLAB and Python on `fixtures/real/` into `out/real/`, skips LTspice and any missing tool with a note, writes `out/real/made.json`.
- `fixtures/real/rc_tran.cir`, `rc_ac.cir`, `rc_loop.cir`: ngspice netlists (RC 1 kΩ / 100 nF: transient, AC, a three-run `alter` loop).
- `fixtures/real/mkmat.m`: MATLAB function writing `.mat` v5 (`-v6`), v5 compressed (`-v7`) and v7.3.
- `fixtures/real/make_real.py`: numpy/scipy/pandas/h5py/pyarrow/npTDMS writer of the Python files and `expect.json`.
