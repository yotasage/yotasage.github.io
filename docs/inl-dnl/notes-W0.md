# Notes from step W0: research for phase 8 (R23, R25, R26)

The owner's test of phase 7 (2026-12-10) asked for R23, R25 and R26 ([plan.md](plan.md)); R24 waits. Decisions D57–D64 in [decisions-2.md](decisions-2.md), steps in
[milestones-5.md](milestones-5.md). Shots (dev server, 1440 × 900 at 0.7 scale, git-ignored) in
`scripts/harness/inl/out/`: `w0-inl-inl-1440.png`, `w0-inl-sweep-1440.png`, `w0-inl-trace-1440.png`, `w0-inl-390.png`,
`w0-plotter-1440.png`, `w0-plotter-inspector-1440.png`, `w0-plotter-data-1440.png`, `w0-plotter-undo-remove.png`.

## 1. The toolbar (R25)

**What moves.** The view tools (`ViewTools`: Select, Pan, Zoom box, Notes ▾, Back, Forward, Fit, Traces ▾) and the
chart's export (`FigureButton`) are rendered in four strips: ResultCharts' (two places: before the first result and
with a result), AdcBox's and InlTool's no-DAC strip. Every strip is `.chartBar` (flex, wrap); only where the chart note
(`.chartNote`, `flex: 1 1 0`) is drawn does it push the tools to the right end. The note is absent on the **Sweep** (all
three strips), the no-DAC strip and before the first result, so there the tools sit on the left after the tabs and
Show ▾ (measured at 1440: tools x 704–948 on the Sweep, 898–1142 on INL). Even left-aligned they would move, as the
tabs before them differ (ADC two tabs, DAC five plus an extra, More ▾ and Show ▾), and the strip wraps on a phone
(the tools fall to a second line after Show ▾ and the note). The ADC export is left out while no result (`data &&`).

**Proposal (D57).** One fixed group in the **toolbar row**, where the plotter (PlotStageToolbar's View and Tools groups)
and the FFT (its plot's part of `fft-toolbar-row`) keep them: `[◧] File ▾ · Export ▾ | Select · Pan · Zoom box ·
Notes ▾ | Back · Forward · Fit | Traces · Export chart ▾ | Showing [source ▾] ······ Undo · Redo · ? · headline · [◨]`.
Only fixed-width items stand before the group, so nothing moves it: the source switch (its width follows the source's
name, hidden below two sources) comes after it, and Undo and Redo go to the right end as in the plotter and the FFT.
Every button is always there: one a chart cannot use is disabled with its reason as tooltip (the ADC export before a
result, a marker note on a chart without codes), never hidden. `ViewTools` already reads the active chart from its
store, so it is rendered once by InlTool; the export's slot (`overview`, `chart`, `adc`) is chosen there from the
shown tab. The stage's strip keeps what belongs to its chart: tabs, More ▾, Show ▾ and the note. The Sweep's own row
(Range, Leave out, Pan, From/To) stays in the Sweep: it chooses what a drag does to the range.
At 1024 px the row needs about 800 px; the source switch shrinks with an ellipsis first. **Phone** (< 768): the toolbar
row keeps File, Export, the source, Undo, Redo and the toggle; the tool group is a second toolbar line of its own in
the same order (as wide as today's second strip line, which goes: the strip is one line that scrolls, the note hidden
there and kept as the strip's description), so the chart keeps its 300 px.

## 2. A row's press opens the inspector (R23)

Today (LogsPanel `LogCard`) the swatch selects the log and opens its trace (`onLook` → `openTrace(null, '*',
'log:<id>', name, true)`), the name selects only, and a double-click renames. The column then scrolls to the
Inspector, so the logs leave the screen (`w0-inl-trace-1440.png`). In the plotter a trace row's click selects the trace
and the Inspector shows it (the pencil also opens a collapsed Inspector); its swatch is a plain mark.
**Proposal (D58).** A press anywhere on a row's box (log, the pair, a trace in the Traces view; not its ⋯ menu, P/N
badge, eye or remove) selects it and opens it in the Inspector, opening the panel that holds it when closed (W2: the
left panel's Inspector; from W4 the right panel's Inspector tab). The colour square is a plain mark (a `span`, like the
plotter's), drawn dimmed while the trace is hidden; colour is edited in the Inspector only (one home), focus goes to
the Inspector's head. The name is the row's button (Enter, Space); double-click still renames (its first click opens,
which makes no undo entry). The **pair** box opens "Pair · A − B": the Pair section and the look of the Sweep's
differential trace (`diff`). Supersedes P0's Q3 default (the swatch opening the properties).

## 3. The left panel as the plotter's Data & Layers (R26)

The plotter's left panel has tabs **Data** (open, paste, examples, precision, each dataset with info, plot all and a
trash button, its channels) and **Traces** (rows: grip, eye with Alt-click solo, swatch, name, Y1/Y2 tag, the pencil;
then its markers, annotations and spans). INL today: Logs (open, pair block, logs with parts) over the Inspector in one
column. **Proposal (D60)**, panel "Data" (`inl-left`):
- **Data tab**: Open files, Paste, Example; the recent logs while nothing is open (StartArea's list); the pair block
  (suggest, accept, swap, unpair, the clock chip: pairing and clocks stay here, as they are about the files); each log
  as a dataset card (mark, name, P/N, readings, times, flagged; its parts with their reasons: groups as today through
  the ⋯ menus join, move, split) with a **remove** button (trash, as the plotter's) and "Remove log" in its menu, each
  part "Remove file" in its menu. The ADC test is a log's setting: Inspector › Test, opened by the row.
- **Traces tab**: the shown chart's traces (`kindTraces`, today's Traces ▾ rows): eye (Alt-click solo), mark, name,
  inspect; a press opens it in the Inspector. Today's Traces ▾ becomes a button that opens this tab (one home, the
  plotter's rule), same place and icon. A chart's trace is computed, so it is hidden, never removed; a log is removed.
- **Remove (D59)**: one undo entry "Remove log A" / "Remove file A1.CSV", Delete on a focused row, no dialog (as the
  plotter). Engine: a grouping edit `{ kind: 'remove', parts }` applied after join, move and split; the parts stay in
  the worker so Undo is instant, freed by Close all (BL463 for earlier). A pair with a removed log is not shown, links
  to it drop, a headline reference to it drops (BL449's path). **The plotter** removes a dataset in one undo entry
  "Remove file …" that takes its traces, but the dataset list is outside its history: Undo brings the four trace rows
  back without the dataset (measured: 3 datasets, remove, undo → 2 datasets, 4 rows). BL462; INL must not copy that.

## 4. The right panel: Results and Inspector (R26)

**Options** for the Results rail once the Inspector is on the right: (a) two tabs in the right panel, (b) the rail
under the Inspector, (c) a third tab on the left, (d) a tab of the bottom dock, (e) a column of its own. (b) leaves
each about 400 px at 1280 × 800, where the rail's common rows need about 580 (R14). (c) puts results among the
inputs. (d) is closed by default and wide and short, where the rail is a list. (e) leaves the chart 640 px at 1440.
**Proposal (D61): (a)**, tabs **Results · Inspector** in the right panel's head (the plotter's panel-tab look), Results
first and shown on a first visit; the chosen tab kept in `inl.layout.v3`. A row's press shows Inspector; a headline
tile's press opens the panel at Results and flashes its row (as today; rail ids `inl-rail`, `data-k` unchanged); a
rail row's "i" goes to the Theory tab as now. The headline strip keeps the figures on screen while the Inspector shows.
**The Inspector** (`inl-inspector`, moved): the plotter's anatomy, a head naming the target with its colour dot
("Log · A", "Pair · A − B", "Trace · INL (INL chart)", "Analysis" with nothing opened) and × back to Analysis; the
target's own sections first (log: Trace, Data, Test, Links, Remove log; pair: Pair, Trace; trace: Trace), then the
analysis-wide sections (Steps, Levels and codes, Linearity, Drift, Advanced), whose open state is kept, as the
plotter's Figure holds what applies to the whole plot. A collapsed right panel is the plotter's narrow rail with a
vertical label.
**Widths (D62)**: ≥ 1440 Data 280, right 300 (240–420); 1280–1439 260/280; 1024–1279 the right panel stays in the grid
and Data overlays (D28 kept); 768–1023 both overlay with the headline strip. **Phone**: bottom bar Data, Results,
Inspector, Tables (the dock); Results and Inspector open the right sheet at that tab (sheet head with the tabs), a
row's press opens the Inspector sheet, a tile's press the Results sheet (the plotter's PhoneSheet behaviour).

## 5. Reuse and B-JS

| Plotter file | Imports | Verdict |
|---|---|---|
| TracesPanel.tsx | TraceConfig, DatasetShell, FileLoader, FigureConfig, drag reorder, English aria labels | mirrored (INL rows, same look and tokens) |
| DataSidebarPanel.tsx | presets, precision, FileLoader, channels | mirrored |
| Inspector.tsx | InspectorProps, `resolveTarget`, plotter words, the lazy InspectorBody | **seam**: its frame split into `inspector/Frame.tsx` |
| inspector/Field.tsx | `Section` typed to `InspectorSectionId` with plotter words and test ids; Field, Row, Hint generic | **seam** on `Section`; Field, Row, Hint imported unchanged |
| inspector/TraceParts, InspectorBody | PageTrace, InspectorProps | mirrored (P5b's TraceInspector stays) |
| PlotterShell, PlotterRegions, PlotStageToolbar | the controller `c` | mirrored (order and groups) |
| PhoneSheet.tsx | plotter words and test ids in SheetHead, PhoneNav | INL's own sheets kept |
| useShellLayout, lib/plotter/shellLayout.ts | | not touched (INL keeps useInlLayout; the spec is FFT's) |

**The seam (D63)**, made on `inl-dnl-2` in step W4a, before any INL use, sent to the FFT coordinator first:
`Section` takes optional `title` and `testId` and an id of type `string` (defaults as now); a new
`inspector/Frame.tsx` `InspectorFrame` (collapsed rail, head with dot, kind · name and hide; words, test ids and the
chevrons passed in, no PlotterIcons import) that Inspector.tsx renders through; the rail's three classes copied into
`PlotterInspector.module.css` (3.7 kB) so the frame imports nothing else. The plotter's DOM, words and test ids stay
the same. It touches neither the studio tokens nor `useShellLayout`'s spec.
**B-JS** (116.6 of 120 kB): W1 ±0.1 (moved), W2 +0.05, W4b −1.5 net (InlInspector and its eager Data and Test
sections become the part `inspector`, loaded when the Inspector tab first shows, by a row's press and at idle, about
−3 kB; the tabs, head and frame +1 kB), W5a +0.5, W5b +0.3 (the Traces tab its own part with Traces ▾'s rows, from the
part `look`). End about 116 kB.

## 6. Agreement with the FFT

Same in all three tools (the spec, D60–D62): the left panel with Data and Traces tabs, rows pressed to inspect, a
dataset's trash with one undo entry; the right panel's Inspector with the plotter's head and sections, and in the two
analysers a Results tab beside it (Results first); the view tools in one fixed group of the toolbar row, Undo and Redo
at its right end; tables in the bottom dock; phone sheets per panel. Shared code: only the seam above (plus what is
already imported: ToolbarMenu, ColorSwatchPicker, PlSelect, the export setup). The FFT's view tabs stay in its toolbar
row; INL's chart tabs stay in its stage strip (too many for the row at 1280). R25's rule for the FFT: its PlotViewBar
hides Zoom to tone and band on views without a frequency axis, which moves Back and Forward; disabled, they would not.
A shared studio kit (panel tabs, rows) is BL464, after both branches are merged.

## 7. Questions for the owner (answered 2026-12-10: yes to all five defaults; the toolbar equal to the plotter's, D57)

- **Q1** Results as a tab beside the Inspector (default), or in the bottom dock, or a column of its own?
- **Q2** The view tools in the toolbar row like the plotter and the FFT (default), or at the right end of the chart
  strip?
- **Q3** A removed log stays in memory until Close all so Undo can bring it back (default), or freed at once?
- **Q4** A row's press switches the right panel from Results to the Inspector (default), or only fills the Inspector
  when its tab already shows?
- **Q5** With nothing opened the Inspector shows the analysis-wide settings, as the plotter's Figure (default).
