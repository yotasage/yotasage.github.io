# Notes from step U1c-3a: Compare merged into the Analyzer

**Done**: Compare is no longer a workspace (D22's Compare part). It is the dock's Compare tab and overlays on the
Analyzer's one plot, so the separate page with its empty half is gone (P45 fixed). Examples and Theory are U1c-3b's.

## 1. What changed

- **State** (`lib/fft/state/`): `PlotChoices.compare` (the toggle, default off; `sanitizePlot` reads it, so the
  autosave and the v2 link carry it). The rows' choice is the existing `datasets.compareIds` (an opened dataset joins
  it, as before). `FftWorkspace` is `analyzer | examples | theory`. A session with `ui.workspace: 'compare'` reads
  without a problem as the Analyzer with `plot.compare` on and `openCompare` (`checkSession` → `restoreSession`'s
  `Restored.openCompare`); a v2 link with `workspace: 'compare'` (none was ever written: v2 has no workspace field, so
  this only covers hand-made links) gives `plot.compare` and `openCompare`. The page then opens the dock at Compare.
  Unit tests in `store.test.ts` (toggle, row, remove: one entry each, three undos give the first document back),
  `autosave.test.ts` (old session, restore), `link.test.ts` (round trip, old link). `FFT_DOCK_TABS` has `compare`.
- **Page**: `CompareDock.tsx` (lazy) in the dock's fourth tab: the toggle "Show on the plot" (`fft-compare-overlay`),
  a row per listed dataset (colour swatch matching the plot, name, fs, N, window, SNDR, ENOB, SNR, THD, SFDR, checks,
  "Show … on the plot", remove), the comparison CSV and LaTeX. `useCompareResults(want, …)` analyses the other
  datasets while the overlays are on or the tab is seen (`CompareSlot` reports it), each with its wait. PlotStage draws
  the overlays on the Spectrum view through `useOverlaySeries` (each panel's reduced series in the plot's unit, scale,
  X axis and width; the last picture kept until all are here) and puts them in the figure exports. The title bar's
  Compare tab, Compare's "+ preset" chips (`onAddPresetToCompare`) and the Datasets list's Compare box are gone (the
  box's choice is the table's).
- **Waits**: each Compare analysis is a `fftWaits` analysis wait (the status line and the wait bar past 150 ms; before
  this step Compare's analyses had none), and the tab says "Analysing for Compare: n left…" with its rows marked.

## 2. Numbers

- `npm run verify` passes. `npm run check`: PASS 312, FAIL 0, XFAIL 1.
- `npm run ui` whole: PASS 121, FAIL 0, XFAIL 14, NOTE 4 (was 109 / 0 / 13). New area `compare` (12 checks); `dock`
  counts four status-line tabs; `onehome` walks the Compare tab (`PLACES` `fft-compare`), opens dock tabs from the
  status line as one click, and has the new XFAIL **P60** (a dataset's remove in the Datasets list and the Compare
  table: the step asked for both; U4 picks one home). P3 stays XFAIL (Analyzer ×1, Examples ×1) for U1c-3b.
- `npm run perf -- --budget=B-SETTING,B-HOVER,B-COMPARE --runs=5`: B-SETTING median 227 ms (p95 253 ms; was 230),
  B-HOVER p95 1.7 ms at the median, B-COMPARE no long task opening the Compare tab and turning the overlays on with four
  2^20 tones and the example (PASS, as since P1b; it now measures the tab and toggle instead of the workspace).
- `npm run shots -- --step=U1c-3a`: 130 shots; `compare-3` (two presets opened in the Datasets section, the Compare tab,
  the overlays on) looked right at 1440 in Light and Dark: three spectra and the legend on the full plot, the table in
  the dock.

## 3. Left for later

- **U1c-3b**: the Examples workspace's presets (P3's last duplicate), Theory as a panel from each number's "i", the
  workspace tabs gone, shots in all themes.
- **N2 (P44)**: one shared setup for the rows (they still use their own defaults, said in the table's caption), hover
  and legend control on the overlays, a difference trace.
- **U5**: on a phone the stacked dock is 16 px tall under the status line, so its tabs' contents (Compare's too) are
  hard to reach; area `compare` checks only that the page does not widen.
- Colours follow the order of the shown overlays (as the old Compare's did); hiding a row moves the later ones' colour.
