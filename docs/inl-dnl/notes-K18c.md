# Step K18c: Export tab writers, part 3 (BL496, BL452)

Done 2026-12-20 on `inl-dnl-3`, beside step K20b (theory figures) and a page step in the same worktree. Commits:
78d0fe42 (BL496), 21823286 (BL452) and this file.

## What the visitor gets

- **BL496, the writers' texts off the data.** In the Python and TikZ files:
  - the Allan chart's "smallest … at …" goes to the side of its point where it covers no line (where the chart put
    it, then mirrored left to right, up to down, both), then the same in two lines; where no side is free it is left
    out, since the legend names the ring in the same words (a figure without a legend keeps it, on a backing);
  - the drift model's t_ref word goes to a side of its dashed line, at the foot or at the top of the panel;
  - the common mode's note ("median … · range …") tries two lines ("median …" over "range …") in every corner before
    it is given a backing on the levels (BL457's writer part; Python's panels are tall enough at IEEE, TikZ's
    conservative text estimate still backs it at IEEE one column);
  - the Sweep's run names keep their place at the run's start, on a backing where they cover readings;
  - corner texts (the ADC's "end-point line") and points' labels also keep clear of the legend;
  - in Python the y labels, the corner texts and the labels are fitted again once the legend is placed: a legend
    above the panels makes them smaller, and the drift model's "g(t) (µV per code)" ran into "o(t) (mV)" at IEEE
    one column (found by the new check; E4c's stacked labels were otherwise already apart, BL496's last case).
  - hist-owner-all's "−1.0" and "0" at the thesis page: apart in both writers since E4d; now checked.
- **BL452, one Python script of every chart.** The Export tab's Data and documents have a row "Python script of every
  chart, with the numbers" ("Python-skript med alle figurene og tallene"), one source at a time (each log, the pair,
  an ADC log; not the Sweep or the settling chart, which are sources of their own). It saves
  `<source>_all_charts_matplotlib.py`: a plain `.py` (not a notebook: the same Python, numpy and matplotlib as each
  chart's own script, nothing else; it runs from a terminal or any editor, and each chart's statements are reused
  unchanged). Each chart available for the source is a function `chart_<kind>()` holding that chart's Export-tab
  Python file (a figure of that kind and source already in the tab's list is taken with its view, looks, notes and
  size; else the tab's new figure; the tab's page setup, look and name pattern), its rcParams kept apart with
  `plt.rc_context()`, saving the same `<stem>_matplotlib.pdf/.png`. Running it prints the report's numbers (title,
  date and commit, the files with size, readings, times and SHA-256, the setup lines, the summary tiles, the ADC
  notes, the interval and the method) and draws every chart; `--list`, `--only inl,dnl`, `--show`. The numbers are the
  analyser's; the numpy script beside it recomputes the Codes table. The wait shows in the page's wait list.

## Checks

- **check-py** (159 cases, all pass): new, every chart text in matplotlib's JSON (`clear`, `backed`, `shown`) against
  the data drawn: 93 clear, 25 backed (the Sweep's run names in 7 cases), 2 left out with the legend naming them
  (Allan at IEEE); every x tick label against every y tick label (8 674 pairs apart); each y label inside its column
  of panels and 2 px from the next. Before the fixes these found the Allan text on the batch line (IEEE), the
  "end-point line" placed before the legend moved the panels, t_ref on the drift band (styled), the run names and the
  g(t) label. **Session scripts**: the 29 golden cases at the thesis page as two scripts (the converter's 25 charts,
  the ADC's 4) run in Python: every chart's check line equals its own script's line, each PDF and PNG written, the
  numbers printed, `--list`, `--only` and an unknown `--only` (exit 2); 57 s.
- **check-tex** (141 documents compile): new, each placed corner text and point label (`TikzFile.placed`) tested
  against the spec's lines, points, error bars and bars by the harness's own sampling: 63 placed, 29 clear, 31 backed
  (run names, the narrow common-mode notes), 3 left out (Allan); the Allan label never backed.
- **Unit tests**: `textPlace.test.ts` (4: forms in corners, sides and edges, `stay`, drop vs backing, the Python
  calls and second pass), `pySession.test.ts` (2), `catalog.test.ts` (the new row). The per-figure scripts of the 87
  golden cases are byte for byte those before python.ts was split into parts.
- **UI**: `ui-exporttab-f.mjs` (area exporttab): the row offers each source alone (A − B, A, B; on the ADC fixture
  each log), saves for the pair, A and an ADC log, and each script runs in Python: 13, 12 and 2 charts listed, drawn
  and saved, the numbers printed.
- Images looked at: Python and TikZ of allan-mid, adc-trans-sine, compare-pair-over/-narrow, driftfit-model-styled,
  overview-pair, hist-owner-all.

## Runs

- `npm run ui -- --area exporttab,bjs`: 72 PASS, no FAIL. **B-JS 110.8 kB** (≤ 111): `check-bjs.mjs --modules` lists
  none of K18c's files in the first load (the 0.6 kB over K20's 110.2 kB is the page step's work in progress).
- `--area exports` (run with exporttab and bjs first): 7 FAIL, all from the other agent's uncommitted page work in the
  tree at that time, none in the Export tab: the Codes and Visits CSVs read from the dock (`dock null`, DockCodes.tsx
  being changed), the chart buttons' source (`src ""`) and a timeout waiting for
  `[data-testid=inl-chart-source] option[data-adc]` (SourceSwitch.tsx being moved off its `<select>`). To be run again
  once that step is committed.
- check-py: 159 cases pass plus the session scripts; check-tex: 141 documents compile, every check passes.
- Unit tests on Node 22 (`run-unit-tests.mjs`): 2 327 tests, 2 321 pass, 3 skipped, 3 fail, none K18c's: frame.test.ts
  "frame helpers" (a `z` field from the page step's uncommitted lib/inl/plot/frame.ts) and the two 10M-sample timing
  tests under three agents' load.
- `npm run typecheck` (both) clean; `npm run check:repo` passes all 9 checks (the raw colour fixed).

## Left

- The drawn charts (screen, PDF, SVG, PNG) are unchanged: the Allan label and the common mode's note still sit as
  before there (BL457's drawn part, the `cmNoteCorner` backing; BL458's squeezed labels).
- TikZ estimates text widths (1.15 × textWidth, 1.4 line heights), so it backs or leaves out a text that matplotlib
  places by a hair (the two-line common-mode note at IEEE).
- The session script embeds all data (one file); a very long log makes it large. The Sweep and the settling chart
  are not in it (their own sources; the Sweep's lanes come from the worker).

## For the coordinator to merge

- **modules-export.md**: python.ts K18c: `PyParts` (`intro`, `consts`, `rc`, `uses`, `dataLine`, `data`, `body`,
  `stem`) on every `PythonFile.parts`; `POINT`/`fit_point(t, sides, alts, drop)` for `PyText.around`, corner texts with
  their `alt` forms (`CORNER.append((t, alts))`), and a second pass after the legend (`fit_labels`, corners, points).
  pyparts.ts: `fit_corner(t, alts)` (forms, legend-aware, rerunnable via `t.inl_first`), `fit_point`, `covers(…,
  legends)`, `fit_labels` rerunnable (`lab.inl_first`), the check JSON's `ticks` per axes and `clear`/`backed`/`shown`
  per chart text. pyspec/types.ts `PyText.around` ('sides' | 'stay'), `PyText.drop`, `alt` for corner texts. pyspec:
  more.ts Allan min (`around`, two-line `alt`, `drop` when the legend names the ring), t_ref (`around: 'sides'`),
  compare.ts common-mode note (`alt` two lines), sweep.ts run names (`around: 'stay'`). tikz.ts: `TikzFile.placed`
  (`TextPlace`: panel, id, text, rect in panel fractions, backed, dropped), corner forms, point sides, `xdata` edge
  flip, dropped texts as a `% Left out` comment; tikzLayout.ts exports `fracOf`. New
  [pySession.ts](../../lib/inl/export/pySession.ts): `sessionScript(charts, numbers, stem)`, `SessionChart`,
  `SessionNumbers`; tests `pySession.test.ts`, `textPlace.test.ts`.
- **modules-export-tab.md** (K18c line): catalog.ts `session-python` (data, sources dac and adc, ext py);
  [sessionPy.ts](../../components/Inl/export/sessionPy.ts) `saveSessionPython(entry, se, lang)`, `sessionKinds(entry)`;
  files.ts `pythonFile(f, ctx, stem)`; saving.ts exports `fileFigure`; DataRows.tsx takes `se` and saves the session
  row through sessionPy.ts by `await import` (only sources with a chart); ExportView passes `se`.
- **modules-harness*.md**: check-py's K18c lines (texts against data, tick pairs, y labels in their column, the session
  scripts), check-tex's placed-text check, py-util.mjs `runPy(python, script, cwd, env, limitMs, args)`, new
  `ui-exporttab-f.mjs` (area exporttab part 6).
- **Words**: `inl.xt.kind.session-python` in inlExportTab.ts and Nb (added).
- **Backlog**: BL496 and BL452 done (done-inl.md). BL457: its writer part done here (two lines tried in Python and
  TikZ); narrow it to the drawn chart's note. BL458 unchanged (drawn labels).
- **styles/InlExportTab.module.css:124**: the raw fallback `#b42318` dropped (`var(--pl-danger)`), so check:repo's
  raw-colour rule passes.
