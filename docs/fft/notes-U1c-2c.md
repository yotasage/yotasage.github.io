# Notes from step U1c-2c: FftTool split and the inventory check

**Done**: `FftTool.tsx` (34.3 kB) is a thin composition (9.4 kB) of the store's consumers (P48), with no visible change,
and area `onehome` of `npm run ui` lists every setting and metric with its place (the plotter's U2a pattern).

## 1. The split

| File | kB | Holds |
|---|---|---|
| `FftTool.tsx` | 9.4 | the store, the result and `analysing`, the shell's `data-*`, notes, overlays, regions, Compare/Examples/Theory |
| `useFftData.ts` | 4.4 | the samples (`dataRef`, `keep`, `bump`, `listNow`, `datasets`, `activeDs`), dropping unreferenced ones; `useWorkerLost` |
| `useFftSession.ts` | 5.3 | the start: the session restored, the link and the `?fs=&f0=&n=` bridge, the autosave; `ready`, `restored`, `saved`, the workspace sync |
| `useSavedSetups.ts` | 3.1 | Copy settings link, saved setups (save, load as one entry with the E38 note, delete) |
| `useFftOpen.ts` | 6.7 | files, paste, examples, choosing a dataset, an example added to Compare; `parseError`, `readProblems` |
| `useFftReceive.ts` | 7.2 | the plotter's sends (stored send, channel, worker or page), the receive wait; `received`, `sends` |
| `useFftAnalysis.tsx` | 5.4 | `AnalysisRunner` (memo, the only reader of setup and signal that starts the jobs), `useCompareResults` |
| `useCoherent.tsx` | 3.5 | Snap, Coherent setup's gesture, the undo keys and slider gestures; `CoherentOverlay` reads setup and signal itself |

- The code moved as it was. The hooks are called in the order their effects ran before. `AnalysisRunner` is a child,
  so its effect runs before the page's effects, but it does nothing until `ready`. The undo entries, autosave, waits,
  worker jobs (newest wins; the older one's wait ends) and test ids are unchanged.
- Renders per setting (a temporary counter on `next dev`, a window or estimator change, 4 runs each): before, FftTool
  3, FftShell 3, SetupPanel 3, ResultsAndChecks 3. After: 2, 2, 3, 2. The page no longer reads the setup or the
  signal, only the datasets and the signal's kind. SetupPanel's sections read the store themselves. The counter is
  removed.
- No new store selector was needed. `lib/` is unchanged.

## 2. The inventory (`ui-onehome.mjs`)

- Walk at 1440×900 with both panels and the dock open and every section expanded: 5 plot views, Show and Export menus,
  3 dock tabs, Paste data, and settings that add fields (Welch, CZT, Kaiser, Chebyshev, Gaussian, Tukey, single-ended,
  the SPICE record's resampling), each undone. Result: **141 controls** (title bar 12, toolbar 19, the seven setup
  sections, Results, menus, dock, status line) and **25 metrics** (headline 6, full list 14, f₀ row, status line,
  Harmonics table, conditions, Window figures 11).
- XFAIL rows (11): P2, the coherence entry points (Coherent setup… by N, the f₀ row's coherence line, Snap, the
  `/simsetup/main` link); P1 ×6, SNDR, ENOB, SFDR, THD, SNR and f₀ in the headline rows and the full list; **P59 (new,
  U4)** ×3: the cycles M (coherence line, Cycles row, status summary), HD2/HD3 (row and Harmonics table), ENBW
  (conditions line at 3 decimals and Window figures at 2); P3, the example records in Analyzer, Examples and Compare.
- PASS: no other control or metric in two places, and every control is reachable on a first visit. 105 are visible
  at once, the rest after one opening click (a section header, a menu, the dock, Paste data, a view tab) or as soon as
  the setting that asks for them is chosen.
- Not counted: setting echoes as text (dataset, N, fs and window in the conditions line and the status summary).
  D18's follow-back chips (`fft-chip-*`) are not reached either, because they need a file opened with owned fs or N.
  The figure exports (toolbar) and the results exports (Results) are different items (P4, E1).

## 3. Numbers

- `npm run verify` passes. `npm run check`: PASS 312, FAIL 0, XFAIL 1.
- `npm run ui` whole: PASS 109, FAIL 0, XFAIL 13 (P8, P11 and onehome's 11), NOTE 4.
- `npm run perf -- --budget=B-SETTING,B-HOVER --runs=9`: B-SETTING median 230 ms (p95 264 ms; the page's share 16–34
  ms), B-HOVER p95 1.4 ms at the median. Both PASS.

## 4. For U1c-3 and U4

- U1c-3: Compare and Examples become part of the Analyzer. Then P3's row should pass once the presets have one home.
  `useCompareResults` and `useFftOpen.onAddPresetToCompare` are the parts that move with Compare. Add the new places
  (a Compare dock tab) to `PLACES` in `controlsInPage`.
- U4: when a duplicate gets its one home, its `KNOWN` row turns XPASS. Remove it from `KNOWN` and set the finding to
  Fixed.
