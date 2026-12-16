# Notes from step U1c-2b: Results list, dock tabs, one-row toolbar

**Done**: Results is one narrow list of rows, the dock has tabs (Harmonics table, Spurs, Window figures) whose closed
form sits on the status line, the toolbar is one row from 1280 px, and the plot takes 60.9 % of 1440×900 with both
panels open (P10's row in area `shell` is PASS). The rest of the old U1c-2b, the FftTool split and the inventory check,
is the new step U1c-2c ([milestones.md](milestones.md)).

## 1. Results list

- `ResultsList.tsx` (`fft-results-list`): "Headline figures" (SNDR / SINAD, ENOB, SFDR, THD, SNR, Fundamental f₀, with
  the tiles' sub-lines: window, convention, worst spur, secondary, and the coherence line `fft-coherence-badge` that
  opens Coherent setup), then "All figures of merit": every metric with its value as the analysis formatted it, its
  unit, its secondary line and its "i" button (aria-label unchanged); the convention is the row's tooltip and in the
  "i" dialog (design.md §3). Rows are `fft-result-row` with `data-metric` (`head-<id>` for the headline rows).
- Under the list the conditions line `fft-conditions` (dataset, N, fs, window, ENBW), then the checks `fft-checks`, then
  the settings link, the results exports and the saved setups.
- A row is a wrapping flex line: the label (basis 6.5em) wraps at its spaces, the value goes under it right-aligned
  when both do not fit, a long value wraps at its spaces. Results opens at 200 px (limits 180–480): 220 px would leave
  the plot 59.7 %. The headline rows repeat five metrics of the full list (P1, U4's; U1c-2c's inventory will list it).

## 2. Dock tabs

- `dock.tsx`: `DOCK_TABS` (harmonics, spurs, window), `DockTabStrip` (`role=tablist`, `fft-dock-tab-<id>`, arrows, Home,
  End), `StatusDockTabs` (closed dock: `fft-status-tab-<id>` on the status line, each opens the dock at its tab),
  `useDockTab` (`ys.fft.dock.v1` = `{"tab":"spurs"}`, read in a layout effect before the first paint; anything else is
  Harmonics). The tab is not in `ys.fft.layout.v1` because the plotter's layout writer keeps only its own fields, and
  `lib/plotter/` was out of scope; the open state stays there.
- The shell gives `hosts.dock` (`el` = `fft-dock-panel`, `tab`, `shown`, `show(tab)`); ResultsAndChecks portals
  `DockTables` (harmonics or spurs; "No spurs found besides DC" when there are none), PlotStage portals `WindowFigures`.
  On a phone the dock is stacked under the plot, so `shown` is true there.
- The Window figures moved from under the canvas into the dock: choosing the Window view calls `show('window')`, which
  opens the dock at that tab (a default the visitor can close; it is not reopened until the Window view is chosen
  again). The Window figures tab shows the strip for any plot view (the analysis always carries `windowView`).

## 3. Toolbar groups

`fft-toggle-left` | views as segmented tabs (`role=tab`, same names, `fft-plot-tab-<id>`) | per view: Spectrum: Y unit
`fft-y-unit`, scale `fft-scale`, X `fft-x-scale` (PlSelect), "Show ▾" `fft-show-menu` (`fft-markers`,
`fft-ideal-floor`, `fft-noise-floor`, `fft-win-at-f0`); Time: `fft-windowed`; Window: `fft-win-shape`/`-response`,
"Compare with" `fft-win-compare` (PlSelect now, so `pick()`); every view: style `fft-plot-theme` | "Export ▾"
`fft-export-menu` (`fft-export-png|svg|pdf|tikz|mpl`, names unchanged) | Undo, Redo | `fft-toggle-right`. The menus
are disclosures (`ToolbarMenu.tsx`: Escape, a press outside, Export closes on a pick). At 1440 and 1280 px every view
is one 40 px row in EN and NB; below 1280 the plot's part wraps inside itself and the row's ends stay put.
Harness: `openMenu`, `exportFigure` in ui-lib; ui-window and perf open the menus first.

## 4. Plot share and numbers

- 1440×900, both panels open: canvas 988×799 = **60.9 %** (title 37, toolbar 40, status 24 px; the stage card has no
  padding and the canvas box no border; the hidden footer under the plot, 17 px, was not hidden before because
  `.plotFooter` came after `.footerMoved`). Both closed: 1428×799 = 88.0 %.
- `npm run ui` whole: PASS 106, FAIL 0, XFAIL 2 (P8, P11) over 110 rows (area `dock` 15 new checks). `npm run check`:
  PASS 312, FAIL 0, XFAIL 1. `npm run verify` passes.
- `npm run perf -- --budget=B-SETTING,B-HOVER --runs=9`: B-SETTING median 225 ms (p95 286 ms; worker 138–254 ms, the
  page's share 16–35 ms), B-HOVER the runs' p95 1.5 ms at the median (2.5 ms at the 95th run percentile; budget 4 ms).
- `npm run shots -- --step=U1c-2b`: 130 shots; Light, Dark, High Contrast at 1440, Norwegian and 1024 looked right.

## 5. For U1c-2c and U1c-3

- FftTool.tsx (34.3 kB) still owns the samples (`dataRef`), the analysis, opening files, Snap and Coherent setup; it
  now passes `dock` and `onOpenCoherent` to ResultsAndChecks and no longer passes `onOpenCoherent` to PlotSlot.
- The inventory: the headline rows duplicate SNDR, ENOB, SFDR, THD, SNR and f₀ of the full list (P1); "Copy settings
  link", the results exports and the saved setups sit at the end of Results, the figure exports in the toolbar (E1
  makes one Export). Which home each finally gets is U4's.
- U1c-3: Compare can be a fourth dock tab (`FFT_DOCK_TABS`, `DOCK_TABS`, the words `fft.dock.*`); Cursors is U3's.
