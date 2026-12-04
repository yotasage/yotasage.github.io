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

Filled by S1c.
