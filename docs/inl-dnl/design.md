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

## The shell (plotter design.md §3, applied; the studio of phase 5, as built through V6a)

```
+--------------------------------------------------------------------------------+
| title bar: home · "INL & DNL analyser" · ( Analyser | Theory ) · theme · EN/NB |
+--------------------------------------------------------------------------------+
| status note (what works, what is checked; dismissable)                          |
+--------------------------------------------------------------------------------+
| toolbar row (the plotter's): [◧] | File ▾ Export ▾ | Fit ← → | V H Z Notes ▾ |  |
|   Traces ▾ [export] | source (pair, A, B, ADC) ······ undo redo · ? · head · [◨] |
+------------+-----------------------------------------------+-------------------+
| Data       | strip (32 px): Sweep Transfer INL DNL DNL     | [Results|Insp.]   |
| 260–280    |   histogram [extra] More ▾ Show ▾ note …      | 280–300 (240–420) |
| (Logs:     |                                               | Results: groups   |
| the pair,  |-----------------------------------------------| per source, ...   |
| the logs   |  stage: one chart, filling the stage, its     | Inspector: head   |
| and parts) |  legend inside it; the Sweep tab is the       | "Log · A" ×, the  |
|            |  overview with its own row above the lanes    | target's sections |
+------------+-----------------------------------------------+-------------------+
| dock: Codes · Visits · Runs · Levels · Notes                (collapsible)       |
+--------------------------------------------------------------------------------+
| status line: waits with progress and time left · assumption chips · undo label  |
+--------------------------------------------------------------------------------+
```

- **Data, left** (`inl-left`; W4b-1, D61, D62; W5a–W5d, D60): the tabs **Data · Traces** in the right panel's tab look
  (a well with the chosen tab raised). Data: the head "Logs", the row Open files · Paste text · Try an example (the
  plotter's buttons; Open files the accent one while nothing is open), the pair block, the log cards with their parts,
  colours, clock chip, trash and ⋯ in the toolbar's button look; with nothing open "No logs open yet." and the recent
  logs without the start area's card look. Traces: the plotter's trace rows (`.traceRow`, compact; the marked row
  `.traceRowSelected`), its hint, Default looks and Legend back in the corner. 280 px from 1440, 260 below; between 1024 and 1279 px it is closed and opens over the stage.
- **Right panel** (`inl-results`; W4b-1, D61, D62): tabs **Results · Inspector** in its head, the plotter's panel tabs
  (Plotter.module.css `.sidebarTabs`: a well with the chosen tab raised), Results first and shown on a first visit, the
  tab kept in `inl.layout.v3`; 300 px from 1440 (240–420), 280 below; in the grid from 1024 px, over the stage below.
  Closed at 1024 px and up it is the plotter's narrow rail (38 px, the shown tab's name as a vertical label; its chevron
  or label opens it again). The Inspector tab is the plotter's InspectorFrame (`components/Plotter/inspector/Frame.tsx`,
  D63): a head with the colour dot and "Log · A", "Pair · A − B", "Trace · INL (INL)", or "Analysis" with nothing
  opened, its × back to Analysis (with nothing opened it hides the panel); the target's sections first (a log: Trace,
  Data, Test, Links; the pair: Pair, Trace; a chart's trace: Trace), then Steps, Levels and codes, Linearity, Drift,
  Advanced. W4b-2 (BL466): the sections are the plotter's `Section` (components/Plotter/inspector/Field.tsx: a full-width
  head button with the › chevron turned when open, `--pl-panel-head-h` tall, the body padded as the plotter's); Trace is
  one of them, with no head or × of its own, so the Inspector has one head and one × (a phone's sheet adds its own ×).
  W4c (BL467): every field is the plotter's row, label left (38 %, at least 64 px) and control right, centred on one
  line at every width down to the panel's least 240 px, as the plotter's never wraps: SettingFields.tsx's `Line` on the
  plotter's `.field`/`.label`/`.ctrl` classes with a `<label for>` (the automatic value under the label's words, a bad
  value spanning the row under both), a unit after the control (px, %), a tick box on the right; read-only facts (Data,
  the Steps and Codes facts, the links' facts) are the plotter's info rows (label and a mono readout); the colour and
  the scope are the plotter's `Field` with `group`, lone buttons (Reset this trace, Swap, the links' buttons) in its
  `Row`. Choices are still native selects in the page's font where the plotter has its PlSelect, and INL's buttons
  keep their own look (BL468).
- **Stage:** one chart at a time, filling the stage under the strip. **The strip** holds the tabs (Sweep, Transfer,
  INL, DNL, DNL histogram and the extra chart chosen last; ADC: Sweep, Code histogram, Transition levels), More ▾ (the
  other charts the source offers), Show ▾ (the chart's options; on the Sweep its band colours) and the chart's note in
  the free width. W1 (D57): the view tools are one fixed part of the **toolbar row**, right after File ▾ and
  Export ▾ (only fixed-width items before them), the same place on every tab and chart kind, drawn as the plotter's
  toolbar (owner, 2026-12-10: the studio tools look as one): its groups and order, View (Fit, Back, Forward) | Tools
  (Select, Pan, Zoom box as a radio group, Notes ▾ with Text, Arrow and Marker) | Traces ▾ and the figure export, its
  28 px buttons, 16 px icons, hairlines and pressed look; the source switch follows and gives way first (its name cut
  with an ellipsis), Undo and Redo sit at the row's right end, the Logs toggle at its start as the plotter's. A button a chart cannot use stays, disabled, its reason as tooltip. Below 768 px the group is a
  second toolbar line of its own and the strip one line that scrolls sideways, its note hidden (kept as the strip's
  description); from 768 px the strip wraps where it must (V6a). The Sweep's own row above its lanes
  keeps drag mode, Whole log, From and To, flagged readings and fullscreen on one line at 1280 px.
- **Legend:** inside each chart, in the corner with the least data or where it was dragged, at most half the chart's
  height: more traces fold into a last "+ n more" row that opens Traces ▾ (V6a). The hover readout sits at the top of
  the chart beside the pointer and moves under the legend where the two would meet (V6a).
- **Results tab of the right panel** (`inl-rail` in `inl-results`): a group per source (the shown one open, the others one line each) with the
  common figures (max |INL| and |DNL| with code and bar, missing codes, monotonic, offset, gain, LSB, effective
  resolution), the limits verdict, the selected code, More figures, What stands out; each value opens its chart at its
  code, each "i" the Theory tab at its topic.
- **Theory tab** (P3, D49; the panel of D33 before): the title bar's centred tabs "Analyser · Theory" (the site's
  PillTabs, small, 24 px in the 36 px bar, the chosen one with an accent border as the chart tabs (D50); 32 px on a phone, where the title shortens to "INL & DNL" below 420 px).
  Theory is a full-width view under the title bar: "← Back to the analyser" and the title, then a 200 px contents list
  sticky on the left (the topic in view marked with an accent bar) beside one text column of at most 760 px in 14 px
  type, the topics open, the references at the end; below 1024 px the contents are a row of chips under the title. The
  analyser stays laid out under it, hidden, so coming back finds it as it was.
- **Dock:** the per-code table, the visits, the runs, the levels and the notes (warnings with links).
- **Status line:** the waits (stage, share done, time left), the **assumption chips**, each opening its home, the
  undo label and the plain wheel's hint.

H2a (D40, D42): the **headline strip** is the stage's first row at every width, 76 px (73 on a phone): tiles on the
canvas colour in a panel-coloured row, the label 12 px in ink-2, the value's leading number 1.3 rem mono semibold
with the rest (± bar, unit) 11 px, the sub-line 11 px; each tile as wide as its value (at least 104 px; from H2c as
wide as its label and sub-line too, never cut, the row scrolling instead); "—" in ink-3; pass and fail as a
3 px bar in the good/bad colour (fail also colours the value); a fade and a "›" where more tiles follow; a flashed
rail row gets the accent tint and a 3 px accent bar for 1.4 s (held without motion when reduced motion is asked).
H2b: a tile's ⋮ (14 × 18 px, ink-2) sits in its label's line without widening it; Customize… is a 28 px sliders
button at the strip's end, outside the scrolling row, so DAC static's six tiles still fit 832 px at 1440; a limit's
verdict is a word ("Pass", "Fail") before the limit in the sub-line, in the good/bad colour mixed with the ink
(≥ 4.5:1 on the tile in Light, Dark and High Contrast); the editors are raised panels (`--pl-panel-raised`,
`--pl-shadow-pop`) under their button, Customize… 360 px wide; a pin is a 12 px outline, filled in the accent when
pressed.
H2c (D45): each tile is as wide as its label, value and sub-line (no ellipsis; the sub-line's short forms keep it near
the value's width); the meter button (four squares, a ✕ while open, focus-coloured border when pressed) sits above
Customize… in one 28 px column at the strip's end (side by side, 34 px each, in the meter view's header), so DAC static's
six still fit 868 px at 1440; a reference adds a 26 px pill "Δ B ✕" before them. The meter view is the strip on the
canvas colour over the whole stage (a spacer of the strip's height keeps the chart still under it): a 15 px semibold
header with the source's name (and "Δ to B" in ink-2), tiles in a grid with 8 px gaps and 8 px radius, the value at
`--fs` (the stage and the longest value decide, measured in the mono font; the ± part and unit at 0.42 em beside the
number, or under it when that makes the number a tenth larger), the label at 0.24 em and the sub-line at 0.2 em of it
(13–26 px and 12–22 px), the sub-line wrapping with the whole words.
H3: a limit the shown value rounds onto is never shown beside a verdict it seems to contradict: the sub-line then
compares the value, with the digits that decide it, and the limit ("Fail · 0.4771 > 0.477 LSB"), in the same 11 px.
On a phone the strip (one swiped row, a snap per tile) and then the chart at full width, filling the stage (at least
300–360 px of plot), and Setup, Results, Dock
are sheets from the bottom bar (40 px targets); Theory is the top bar's tab (P3). In the status line a long chip ends in an ellipsis with its
text in its title. Panel sizes are kept in `inl.layout.v2`.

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
- Trace looks (P5a, P5b; D52, D53): each trace's colour, width (0.5–6 px), dash, markers and their size, opacity and
  name are set in the Inspector's Trace section, drawn the same on screen, in the exports, the report and the Python
  figure; a log's look is shared by every chart that draws the log unless one chart keeps its own.
- Notes: a code marker's leader is dashed while its label sits in its automatic place and solid once dragged (P7, as
  the FFT and the plotter).
- **Figure for publication…** (P6c-2, D54): a dialog over the page (`styles/InlExport.module.css`) with the plotter's
  preset fields on the left and the preview on the right (one column under 720 px, a bottom sheet under 560 px), the
  preview the PNG's own drawing at 96 DPI at its printed size, shrunk to fit with the percentage said; the format
  buttons in one row at the bottom; the subtitle names the source and the chart as its tab does ("A − B · INL"). At the
  journal presets the figure is redrawn at the column's size with the preset's text and line sizes; the Default keeps
  the chart's own size (608 × 352 pt, PNG at 180 DPI), as the one-click exports do, and says so under the size line.

## States, motion, icons

As plotter design.md §8, §10, §11: the start screen when nothing is open (drop zone, Open, Paste, the example, "Files
stay on this device"), a progress card with file name, bytes and Cancel while reading, errors that say what and where,
no spinner without a number; motion only as the plotter's tokens allow, none with reduced motion; the plotter's icon
set and one stroke weight. Tiles and chips state facts (monotonic yes/no, codes never visited), never a judgement of
the device.

**Contrast in phase 8** (W6, area `contrast`): every text and icon of the panels' tabs, the Data and Traces tabs and
the Inspector is 4.5:1 or more in Light, Dark and High Contrast (lowest in notes-W6.md); the marked trace row is told
from the list at 3:1 or more. The plotter's shared look, fixed by W7 (BL473) for all three studio tools: the chosen
panel tab is ringed inside in the accent (5.63 / 6.90 / 14.78:1 against its well in INL), and a field's or a choice's
border is 3:1 or more against the panel (Light 3.59, Dark 4.06; High Contrast keeps --pl-line-strong); notes-W7.md.
