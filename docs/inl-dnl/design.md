# INL & DNL analyser: design

**The analyser uses the plotter's studio design language, not Design System v2** (D14, owner, 2026-12-07). The source
of truth is [docs/plotter/design.md](../plotter/design.md) (§1 principles, §2 tokens, §3 shell, §4 toolbar, §6
Inspector, §7 plot, §8 motion, §9 phone, §10 states, §11 icons) and [docs/plotter/ux.md](../plotter/ux.md); this file
says only how the analyser applies them and what it adds. Like the plotter it follows the site's theme choice (Light,
Dark, High Contrast) and language choice (EN/NB) and the site rules (PageHead, home link, footer, phone width).

## Tokens

- `pages/inl-dnl/main.tsx` imports **`styles/PlotterTokens.module.css` as it is** and sets its root class on the
  analyser's root element, exactly as `pages/plotter/main.tsx` does. Do not move or rename the file: the FFT branch
  moves it into a shared studio-token module in its step U1b, and whichever branch reaches `main` first does the move
  (the other follows with an import change only).
- Every analyser style (`styles/Inl*.module.css`) uses only `--pl-*` tokens: no `--ds-*` and no raw colour values. L6
  extends the plotter's token check (`scripts/harness/plotter/check-tokens.mjs`, run by `npm run check:repo`) to the
  `Inl*` files, or adds the same check for them.
- Density, type and motion: the plotter's tokens (`--pl-ctrl-h` 28 px, `--pl-space-1…4`, `--pl-text-s`/`-m`/`-head`,
  `--pl-mono` with tabular figures for every number that can change, `--pl-toolbar-h` 40, `--pl-status-h` 24,
  `--pl-dur-*`). The accent is the analyser's own home-card colour, set as `--pl-accent` on its root (D1's card).

## The shell (plotter design.md §3, applied)

```
+--------------------------------------------------------------------------------+
| title bar 36: home · "INL & DNL analyser" · session name · theme · EN/NB · help |
+--------------------------------------------------------------------------------+
| toolbar 40: [file] [view: INL · DNL · Transfer · Runs · Drift · Settling ·     |
|             Overview] [line: end-point/best fit/ideal] [units: LSB/V/%FS]      |
|             ... [undo redo] [export] [fullscreen]                              |
+------------+-----------------------------------------------+-------------------+
| Logs       |                                               | Inspector         |
| 240–360    |    canvas: the chosen chart (overview with    | (contextual)      |
| (parts,    |    step bands on top when the view needs it)  | 280–400           |
| pairs,     |                                               |                   |
| clocks)    +-----------------------------------------------+                   |
|            | summary strip: LSB · offset · gain · max|DNL| · max|INL| · runs  |
+------------+-----------------------------------------------+-------------------+
| dock: Codes table · Visits · Runs · Levels · Notes      (0–50 %, collapsible)   |
+--------------------------------------------------------------------------------+
| status line 24: waits with progress and time left · assumption chips · undo     |
+--------------------------------------------------------------------------------+
```

- **Left panel, Logs** (the plotter's Data & Layers): the logs in order with their parts (continuation reasons,
  move/split/join), each log's colour, the **clock chip** (D19: "B's clock is 8 h 02 min 53 s ahead of A's"), the
  **pair** (D18: P and N marked, swap), the range and exclusions as a list.
- **Inspector, right** (one home per control, plotter design.md §5): what is selected decides the content: a log
  (flags filter, clock offset, its part list), the steps stage (detection values with their automatic marks, settling,
  schedule), the codes stage (first code, step, direction), the result (line, LSB source, combine runs, dwell classes,
  matched or pooled separately for a pair), a code (its level, visits, uncertainty, per-run values), a visit, a run.
  Sections in a fixed order, collapsible: **Data**, **Steps**, **Levels and codes**, **Linearity**, **Advanced**.
- **Canvas:** one chart at a time, chosen in the toolbar's view control, the overview strip (whole log, step bands,
  runs, flagged readings; drag sets the range) shown above the INL, DNL and Drift views; the summary strip along the
  bottom of the canvas as chips (plotter design.md §7 readouts), each opening its value's home in the Inspector.
- **Dock:** the per-code table (virtualised, sortable, copy as TSV), the visits table, the runs table (direction,
  full or partial, dwell class, start and end), the levels (clustering view), notes (warnings with links).
- **Status line:** the waits (stage, share done, time left; plotter's StatusWait pattern), the **assumption chips**
  ("64 levels · settling 1 reading (auto) · B clock +8 h 02 min 53 s · pair A − B · end-point line"), each opening its
  home in the Inspector; the undo status.

Breakpoints, splitters, fullscreen and the phone layout (Logs, Inspector and dock as bottom sheets, the chart first and
full width, 40 px targets) follow plotter design.md §3 and §9. Panel sizes are kept in `inl.layout.v1` (D17's prefix).

## Charts

- One look for every chart, the plotter's plot rules (design.md §7): SI prefixes in axis labels, the fewest decimals,
  minor ticks, thinned labels, half-pixel lines, Inter for labels and JetBrains Mono with tabular figures for ticks and
  readouts, the Okabe–Ito palette in the plotter's order (A, B, … and for a pair P, N, the differential and the common
  mode), High Contrast's own set.
- INL and DNL: zero line emphasised, uncertainty as a light band (INL) or thin error bars (DNL), ±0.5 LSB and ±1 LSB
  guide lines and datasheet limit lines as toggles; the crosshair reads code, level, INL, DNL and their uncertainty in
  badges on the axes (plotter D18).
- Charts are display lists (D12) drawn by the plotter's canvas writer, exported by its SVG and PDF writers in a
  publication look (white background, 8 pt minimum text).

## States, motion, icons

As plotter design.md §8, §10, §11: the start screen when nothing is open (drop zone, Open, Paste, the example, "Files
stay on this device"), a progress card with file name, bytes and Cancel while reading, errors that say what and where,
no spinner without a number; motion only as the plotter's tokens allow, none with reduced motion; the plotter's icon
set and one stroke weight. Tiles and chips state facts (monotonic yes/no, codes never visited), never a judgement of
the device.
