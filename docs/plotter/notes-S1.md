# Plotter S1: harness notes

S1a (the Node harness, fixtures and `npm run check`) is described in [modules-harness.md](modules-harness.md) and [test-files.md](test-files.md). This file holds S1b (the browser checks) and S1c (the baseline).

## S1b

**Run.** Claude Code on the owner's workstation (plan.md "Two runs side by side"), 2026-12-04, Edge 158.0.4370.45 headless through `playwright-core` 1.65.0, against a production build (`next build`, `next start -p 3026`). Plotter code as at `1fa5977`; no product code was changed.

**Command.** `npm run ui` in `scripts/harness/plotter/` (or `npm run ui http://localhost:3026` against a server already running). Build about 5 s when warm, browser checks about 115 s, about 2 minutes in all. Passed twice in a row with the same table:

| group | PASS | FAIL | XFAIL | XPASS | SKIP | NOTE |
|---|---|---|---|---|---|---|
| open | 23 | 0 | 1 | 0 | 0 | 0 |
| open large | 2 | 0 | 0 | 0 | 0 | 1 |
| legend | 3 | 0 | 4 | 0 | 0 | 0 |
| undo | 0 | 0 | 4 | 0 | 0 | 0 |
| keys | 30 | 0 | 0 | 0 | 0 | 5 |
| export | 10 | 0 | 0 | 0 | 0 | 0 |
| hostile | 8 | 0 | 8 | 0 | 0 | 1 |
| session | 4 | 0 | 0 | 0 | 0 | 1 |
| **total** | **80** | **0** | **17** | **0** | **0** | **8** |

**Expected failures (17):** F1 ×3 (Top left, Bottom right, Bottom left drawn at the top right), F14 ×1 (stacked legend 46 px tall against 64 px overlaid: lane 2's trace missing), F2 ×2 (Ctrl+Z after a marker drag leaves it at the dragged place; a click without movement adds an empty entry), F3 ×2 (Ctrl+Z after a Ctrl+wheel zoom or a Pan tool drag undoes the view, not the grid change before it), F44 ×1 (`gen-csv-messy`: nothing drawn, 150 coloured pixels), F30 ×6 (five hostile cases accepted as loaded; a figure that is not an object crashes the page), F34 ×1 (`traversal.npz` accepted), F45 ×1 (new, below).

**What opened.** Every fixture the page reads opened on a fresh page with its channels listed: `gen-1M-2ch` 0.9 s, `gen-raw-50MB` 1.0 s, `gen-vcd-large` 0.5 s (32 signals), `gen-xy-500k` 0.5 s, `gen-csv-messy` (listed, not drawn: F44), and the real ngspice (transient binary, AC ASCII as dB/deg pairs, the three-run loop), `.npz`, `.npy`, WAV and Excel-style CSV files in about 0.1 s each. `gen-10M-nonuniform` (160 MB) opened in **3.2 s** from `setInputFiles` to the "Loaded" toast (NOTE; S1c measures it properly). `gen-10M-4ch` and `gen-csv-100MB` are left to S1c.

**Findings from the run.**
- F1 is partly wrong: Hidden works (the handler maps `hidden` to `showLegend: false`) and Top right is drawn at the top right by the default branch; both are plain PASS checks.
- F45 (new): a workspace with the right schema whose figure lacks fields unmounts the page ("Application error", `reading 'some'` in a `useMemo`). S1a's hostile files carry such a minimal figure, so `ui-hostile.mjs` also lays each hostile case over the page's own complete autosave to test the hostile field itself.
- F34: the 50 GB bomb is refused in the page only because the typed array cannot be made ("Invalid typed array length: 50000000000"), after the claim was believed (NOTE).
- `[` (peak left) and Shift+`[` (pit left) from the marker at 30 % of the preset plot find no extremum and show the toast; the key is handled (NOTE).
- Session (security.md L1, L3): 840 requests, all same-origin; storage after the session: localStorage `site.recentTools`, `ys.plotter.autosave.v1`; IndexedDB `yotasage_plotter_studio_v1`; no sessionStorage. No uncaught page error and no console error outside the hostile cases judged as expected failures.

**Fragile selectors** (no `data-testid`; a U-step that adds one should switch the harness to it):
- The legend list: `select:has(option[value="outside-top"])` in the Analysis tab found by its English name `Figure & code` (role `tab`).
- The trace's lane list in the right Inspector: `select:has(option[value="0"]):has(option[value="3"])`.
- The data panel's error banner: the CSS-module class ending in `_errorBanner`; the busy state: a disabled button in `plotter-data-panel`.
- Toasts by text in `[role=status]`: "Loaded", "Restored", "Copied", "No peak or pit".
- The file input exists only while the Data tab is open (`[data-testid=plotter-data-panel] input[type=file][multiple]`); `openFiles` clicks the tab first.

**For later steps.**
- The state oracle is the page's own autosave (`ys.plotter.autosave.v1`, written 800 ms after a change): `settle` waits for it. It is skipped over 3.5 MB, so state checks run on the preset or small files; the hostile liveness test uses a tool key for that reason. A step that changes the autosave (F4) must keep an equivalent readable state or change `readState`.
- The plotter's palette closes on Escape only from its search field; the check waits for that field to have focus.
- The legend is located by pixel differences (sum of channels over 150) against the canvas with the legend hidden, in a 1440×1800 viewport so choosing never scrolls the page (a scroll shifts the redraw by a sub-pixel and every trace differs slightly).
- A step that fixes a finding flips its `expectFail` to `expect` (an XPASS fails the run). F2's click check and F3's checks use G (grid) as the document edit before the gesture.
- `UI_ONLY=<areas>` and `UI_SHOTS=<folder outside the repo>` help when one area fails.

## Baseline (S1c)

**Run.** Claude Code on the owner's workstation, 2026-12-04: AMD Ryzen 9 7950X (16 cores, 32 threads), 31.2 GB, Windows 11, Node 26.12.1, Edge 158.0.4370.45 headless through `playwright-core` 1.65.0, 1440×900 at DPR 1, against `next build` + `next start -p 3026`; plotter code as at `1fa5977`, no product code changed. `npm run perf` (three runs in one command, a fresh Edge per run) took **26.8 minutes**: 534, 531 and 533 s per run plus the build. The table is the median of the three runs; the spread is the judged value in each run.

| ID | Fixture | Budget (Proposed) | Measured, median of 3 | Spread | Status |
|---|---|---|---|---|---|
| B-PAN | gen-10M-4ch | work p95 ≤ 8 ms, p99 ≤ 16 ms | work p50 15.1 s, p95 15.2 s, p99 15.2 s per frame (3 frames in 45 s) | 15.2 / 15.2 / 15.2 s | OVER |
| B-PAN (preset, extra) | preset example | (p95 ≤ 8 ms) | work p50 2.5 ms, p95 3.8 ms, p99 4.0 ms; rAF p50 16.7 ms, p95 16.9 ms (118 frames) | 3.5 / 3.8 / 3.8 ms | NOTE |
| B-PAN-W | gen-10M-4ch, waterfall 1 | work p95 ≤ 8 ms | p50 15.3 s, p95 15.8 s (3 frames in 46 s) | 15.8 / 16.0 / 15.7 s | OVER |
| B-HOVER | gen-10M-4ch | p95 ≤ 4 ms | p50 1.2 ms, p95 1.9 ms, p99 2.2 ms (118 frames) | 1.9 / 2.0 / 1.9 ms | PASS |
| B-LONG | gen-10M-4ch | none > 50 ms | 15 long tasks, longest 34.5 s, 161 s in all; all 7 steps in 223 s | 34.5 / 34.5 / 34.6 s | OVER |
| B-SAVE | preset | ≤ 2 ms | 0.8 ms (callback 0.7, put 0.1) | 0.8 / 0.9 / 0.7 ms | PASS |
| B-SAVE (10M) | gen-10M-4ch | ≤ 2 ms | 2.0 s callback; nothing reaches IndexedDB | 2.2 / 2.0 / 2.0 s | OVER |
| B-OPEN-CSV | gen-csv-100MB | ≤ 3 s / ≤ 8 s; no task > 50 ms | drawn 3.1 s / loaded 3.0 s; 2 long tasks, longest 1.0 s | 2.8 / 3.0 / 3.0 s | OVER |
| B-OPEN-RAW | gen-raw-50MB | ≤ 2 s | drawn 1.2 s / loaded 1.1 s; 2 long tasks, longest 0.8 s | 1.2 / 1.1 / 1.2 s | PASS |
| B-MEM | gen-10M-4ch | ≤ 10.5 MB per M samples per channel | 34.0 MB (+1361 MB for 40 M samples: window 1360, worker 0) | 34.0 / 34.0 / 34.0 | OVER |
| B-START | — | ≤ 1.5 s | preset drawn at 372 ms (FCP 344 ms) | 374 / 359 / 372 ms | PASS |
| B-JS | — | baseline − 30 % after P5 | 403.2 kB gzip, 1381.6 kB raw, 16 scripts | — | NOTE |
| B-PHONE | gen-1M-2ch | work p95 ≤ 16 ms | p50 3.7 s, p95 3.9 s (9 frames in 41 s) | 3.8 / 3.9 / 3.9 s | OVER |
| B-EXPORT | gen-10M-4ch | ≤ 1.5 s, off the main thread | SVG 113 ms (121 kB), PDF 274 ms (500 kB), both on the main thread (longest tasks 73 and 241 ms); the dialog opens in 2.4 s | 112 / 113 / 113 ms | OVER |

4 PASS, 8 OVER, 2 NOTE. Runs agreed within a few per cent. Nothing froze for good and no tab crashed, but every change of the figure with gen-10M-4ch blocks the page for about 15 s.

**How each number is measured** (`perf.mjs`, `perf-lib.mjs`):
- **Frames (B-PAN, B-PAN-W, B-HOVER, B-PHONE):** inside the page, each `requestAnimationFrame` callback sets a `pf:<i>` mark and dispatches one event on the plot canvas: a Shift+wheel of ±40 (pans X without history, as the key map says) or a `pointermove` sweeping across the plot. A Chromium trace runs meanwhile. A frame is the time between two marks; its **work** is the renderer main thread's `RunTask` time inside it (React render, base and overlay drawing, GC). The budget is judged on work, because a rAF interval cannot go below 16.7 ms at 60 Hz. Each pan stops at 120 frames or after 40 s; the first two frames are dropped when there are more than ten. With gen-10M-4ch a frame is about 15 s, so only 3 frames fit (9 on the phone emulation, at about 3.7 s each). The preset row shows the method on 118 frames. The hover check confirmed that the crosshair and the readout line (`X: … | V(in): …`) change on every move.
- **B-PAN-W:** "Waterfall Y Offset" set to 1 in the Figure & code tab, after waiting for the autosave that follows. Today it costs about the same as B-PAN.
- **B-LONG:** a fresh gen-10M-4ch page, with `longtask` entries counted from the end of the load's autosave: one Shift+wheel, one Ctrl+wheel, 10 pointer moves, a click, M and a two-step marker drag, every Analysis tab, then the autosave. The session has 250 s (the row 300 s). Which step held the longest task (34.5 s) is not recorded.
- **B-SAVE:** the autosave is the only `setTimeout(…, 800)` (PlotterTool.tsx:176). The init script wraps `setTimeout` to time that callback's synchronous run (`serializeWorkspace` twice and `localStorage.setItem`) and wraps `IDBObjectStore.put` to time the write's own call. On the preset the save is triggered by G. With gen-10M-4ch the callback takes 2 s, fails inside its `try`, and nothing is written to IndexedDB. So the large data is not autosaved at all today (F4).
- **B-OPEN-*:** the page clock just before `setInputFiles`, the "Loaded" toast seen by a MutationObserver (loaded), and two animation frames later (drawn). Today the first overview is only drawn after the whole file is read, so "first drawn" and "fully loaded" are one moment. Long tasks are counted between the start and drawn.
- **B-START:** a new context (empty cache). An init-script rAF poll records the first frame whose base canvas has trace colours. **There is no start screen yet:** the page draws its preset example on load, so this is the time to that drawing, not to a clicked card.
- **B-JS:** every `/_next/static/**.js` referenced by the served `/plotter/main` HTML, gzip level 9. The same count from `npm run build:export`'s `out/plotter/main.html` also gives 403.2 kB, so S0's **393.7 kB is not confirmed**. The page's code has not changed since `plotter-plan` (only `scripts/run-unit-tests.mjs` outside docs and harness). The +9.5 kB comes from the build, not the plotter. B-JS's −30 % target should be taken from 403 kB.
- **B-EXPORT:** the export dialog's largest size, Slide 16:9 (SVG 1280 px, PDF 720 pt); **1600 px is not offered**. Measured from the download click to the download event, on the shared page after the pan rows (view panned slightly, waterfall on). Both exports are fast but synchronous on the main thread. The PDF's 241 ms task and the dialog's 2.4 s opening (preview render) put the row over.
- **B-PHONE:** Playwright's Pixel 7 (412×839, DPR 2.625, canvas capped at DPR 2), file opened at full speed, then `Emulation.setCPUThrottlingRate` 4 for the pan.

**Memory spike: works.** A Node proxy on 3027 (`startIsolatedProxy`) adds `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` in front of `next start`. The page is `crossOriginIsolated` there, draws its preset and opens gen-10M-4ch. `performance.measureUserAgentSpecificMemory()` answers at once with Edge's `--enable-blink-features=ForceEagerMeasureMemory`, after a CDP forced GC. Its breakdown puts all +1361 MB in the window and none in the worker (the worker keeps nothing after parsing). `performance.memory` (with `--enable-precise-memory-info`) agrees: main heap +1360 MB. 34 MB per million samples per channel is about 34 bytes per sample, so the page holds about four float64 copies of the data.

**Not measured:** the renderer's own `frame { ms }` (there is no worker renderer yet); 1600 px exports (not offered); a clicked start-screen card (none exists); frame-time samples of ≥ 100 frames with gen-10M-4ch or gen-1M-2ch on the phone (frames take seconds; the preset and hover rows have 118).
