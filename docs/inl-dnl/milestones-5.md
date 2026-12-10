# INL & DNL analyser: milestones, part 5 (phase 8)

Part 5 of [milestones.md](milestones.md) (L0–L15 and R1; the rules for every step at its top hold here too),
[milestones-2.md](milestones-2.md) (phase 5), [milestones-3.md](milestones-3.md) (phase 6) and
[milestones-4.md](milestones-4.md) (phase 7).

## Phase 8: the studio tools' common layout

The owner tested phase 7 on 2026-12-10 and asked for R23 (a row's press opens the inspector), R25 (the chart's buttons
in one place) and R26 (the plotter's Data and Traces views on the left, the Inspector on the right, the same in every
studio tool, with a clear remove) ([plan.md](plan.md)). R24 waits for the owner. The research is in
[notes-W0.md](notes-W0.md), the decisions D57–D64 in [decisions-2.md](decisions-2.md). Branch `inl-dnl-2`.

Agreed with the FFT plan (coordinators, 2026-12-10): **`inl-dnl-2` makes the one shared seam** in the plotter's panel
files (W4a, D63), after the coordinator has sent it to the FFT coordinator; the FFT changes none of those files until
the merge and plans its own adoption from notes-W0.md. The studio tokens and `useShellLayout`'s spec stay the FFT's and
are not touched. Every other plotter file is imported unchanged or mirrored. Each step is sized under about 130k
tokens; page steps get less than seems to fit. Every page step keeps the whole of `npm run ui` passing, B-JS (area
`bjs`) included, updates the areas whose selectors it moves, the module maps of the files it touches, its
`notes-<step>.md` and its row in plan.md. The cheap, visible wins come first (W1, W2); neither is redone by the layout
steps (W2's opener only changes which panel it shows).

### W0 Research and decisions (done 2026-12-10)
The toolbar's two places, a row's press, the plotter's Data & Layers and Inspector against Logs, Inspector and the
Results rail, remove, reuse and the seam, the FFT's side ([notes-W0.md](notes-W0.md)); D57–D64.

### W1 The view tools in one place (page; about 70k tokens; D57)
InlTool.tsx renders `ViewTools` and the chart's `FigureButton` once in the toolbar row, after File ▾ and Export ▾ and
before the source switch, the export's slot from the shown tab (Sweep `overview` with `inl-sweep-export`, a chart
`chart`, the ADC box `adc` with `inl-adc-export`); Undo and Redo move to the row's right end; ResultCharts.tsx (both
strips), AdcBox.tsx and InlTool's no-DAC strip drop them. A button a chart cannot use is disabled with its reason as
tooltip (the ADC export before a result). The source switch shrinks with an ellipsis. Phone: the tool group is a second
toolbar line; the strip is one sideways-scrolling line, the note hidden there (kept as the strip's description).
Styles in InlShell.module.css and InlResults.module.css; words only for new tooltips (`inl.view.*`).
**Done when** a new check in area `strip` passes: on the example pair, an ADC log and before the first result, every
tool's rectangle (`inl-tool-v|h|z`, `inl-tool-notes`, `inl-view-back|fwd`, `inl-fit`, `inl-chart-traces`, the export)
is the same within 0.5 px on every tab (Sweep, Transfer, INL, DNL, DNL histogram, each More ▾ chart, ADC histogram and
transfer) at 1440, 1280 and 1024 in EN and NB, and at 390 in the same order on its own line without sideways
overflow; areas `studio`, `studio-narrow`, `plotview`, `dragzoom`, `annotate`, `plotlooks`, `traceinsp`, `exports`,
`contrast` and `a11y` pass with their selectors updated; B-JS ≤ 116.8 kB; one shot of the toolbar per theme looked at.

### W2 A row's press opens the Inspector (page; about 50k tokens; D58)
LogsPanel.tsx: the log card's head is the press target (not its ⋯ menu or P/N badge), selecting the log and opening
its trace in the Inspector's Trace section (InlTool's `openTrace(null, '*', 'log:<id>', …)`), showing the left panel
(phone: the Setup sheet) and scrolling the section into view; the swatch becomes a plain mark (dimmed when the log's
trace is hidden); the name stays the row's button (Enter, Space; double-click renames); the pair block's press opens
the Pair section and the Sweep's `diff` trace. The focus goes to the Inspector's head; × gives it back to the row.
**Done when** area `traceinsp` (ui-traceinsp.mjs) opens a log by a press on its box (name, empty space and mark) and
the pair by its box, checks the swatch is no longer a button, the keyboard path (Tab to the name, Enter), the focus
return, no undo entry made by an opening, a double-click still renaming, and a phone opening the sheet; areas
`studio`, `inventory` (the swatch's test id kept on the mark), `a11y` and `bjs` pass; B-JS ≤ 116.9 kB.

### W3 Remove a log or a file (engine; about 70k tokens; D59)
`lib/inl/worker/protocol.ts`: the grouping edit `{ kind: 'remove'; parts: string[] }` with its check and limit;
`lib/inl/logs.ts` `removeParts(logs, parts)` (a log whose parts all go is gone; a log keeping some is joined again
from the rest), applied in core.ts `group` after the other edits (one branch: core.ts is at the 40 kB budget, so the
work stays in logs.ts); the parts stay in the worker until `close`; `lib/inl/export/session.ts` reads and writes the
edit (an old file reads as before; a file naming parts that are not open is refused as today). Page-free rules in a
pure helper for W5a: an accepted pair, typed clocks, links and selections naming a removed log are left out of the
settings (kept in the edit, so Undo brings them back), `settingsFor` does not suggest a removed log.
**Done when** unit tests in `lib/inl/logs.test.ts`, `worker/core.test.ts`, `worker/protocol.test.ts` and the session's
tests show: remove of one part, of a whole log, of a joined log's middle part, remove then undo (the edit list without
it) giving the same `LogsPayload` byte for byte, a pair with a removed side unpaired, a session round trip; the
harness's `npm run check` and `npm test` pass; core.ts under 40 kB; no page file changed.

### W3b The plotter's Undo of "Remove file" (plotter file; about 60k tokens; BL462)
The owner's rule that the studio tools work as one (CLAUDE.md, 2026-12-10) and the FFT coordinator's word (BL462
stays with INL): in the plotter, Undo of "Remove file …" brings the trace rows back but not the dataset, because
`handleRemoveDataset` (components/Plotter/usePlotterData.ts) drops it with `setDatasets` outside the history. Keep a
removed dataset until its entry leaves the history (as W3 keeps a removed log's parts until Close all) and bring it
back with Undo, removed again with Redo; the plotter's DOM, words and test ids unchanged; the fix is made in
usePlotterData.ts (fft has changed neither it nor lib/plotter/history.ts since b2d0858). **FFT's condition (-28,
2026-12-10):** fft's whole undo is built on lib/plotter/history.ts (lib/fft/state/history.ts re-exports
createUndoStack, pushEdit, undoEdit, redoEdit, undoLabel, redoLabel, sameData, the gesture functions and the types
HistoryLabel, UndoEntry, UndoStack); adding to it (an optional field, a new function such as a hook when an entry
leaves the stack) is fine, changing those names' signatures or the stack's behaviour (when entries drop, the size cap,
gesture merging) is not without the FFT coordinator's word first.
**Done when** a check in the plotter's harness (scripts/harness/plotter/) shows on the first example: 3 datasets,
remove one, Undo gives 3 datasets with their trace rows drawing data, Redo gives 2, Undo again 3, a removed file's
dataset freed once its entry falls off the history; the plotter's data, shell, a11y and autosave areas pass;
`npm run typecheck` passes; B-JS of the plotter unchanged (± 0.2 kB); BL462 moved to done.md.

### W4a The shared seam (plotter files; about 60k tokens; D63)
Only after the coordinator has the FFT coordinator's yes. `components/Plotter/inspector/Field.tsx`: `Section` takes
optional `title` and `testId`, its id a `string` (defaults unchanged); a new `components/Plotter/inspector/Frame.tsx`
`InspectorFrame` (collapsed rail with its vertical label, head with dot, kind · name and the hide button; words,
test ids and the two chevrons passed in) through which Inspector.tsx renders; the rail's three classes copied into
`styles/PlotterInspector.module.css` so the frame imports nothing else. No INL file changes.
**Done when** the plotter's Inspector's DOM (outerHTML with class hashes removed) on its first example, with a trace, a
marker and nothing selected, collapsed and open, is the same before and after; the plotter harness areas for the
Inspector, a11y, phone and its shots pass; `npm run typecheck` (both configs) passes; `git diff --stat` shows only
those plotter files and docs; docs/plotter/modules-page.md gains the frame's line; B-JS of the plotter unchanged
(± 0.1 kB).

### W4b The right panel: Results and Inspector (page; about 120k tokens; D61, D62, D64)
InlTool.tsx: the right panel `inl-results` gets tabs **Results · Inspector** (`inl-right-tab-results|inspector`,
WAI-ARIA tabs, the left panel's look), Results first; InlInspector moves into the Inspector tab inside
`InspectorFrame` with its head ("Log · A", "Pair · A − B", "Trace · …", "Analysis"; × back to Analysis), the target's
sections first, then the analysis-wide ones; InlInspector with its eager Data and Test sections becomes the part
`inspector` (lazy, prefetched at idle after the first files, at once on an opening, its wait in the tab); the left
panel holds LogsPanel alone for now. A row's press (W2) shows the Inspector tab; a headline tile opens Results and
flashes its row; `useInlLayout` → `inl.layout.v3` (v2 read, the right tab kept), widths of D62; phone bar Data,
Results, Inspector, Tables, the right sheet with the tabs in its head. Styles in InlShell.module.css and
InlPanels.module.css; words `inl.shell.*` in EN and NB.
**Done when** areas `studio` (R14's no-scroll check with the Results tab at 1280 × 800), `studio-narrow` (1024, 900,
390), `settings` (every section reached through the Inspector tab), `traceinsp`, `plotlooks`, `headline`,
`headhome`, `results`, `memory` (v2 → v3), `parts` (the part `inspector` and its slowed wait), `inventory`, `a11y`
(tabs, Tab walk in every theme), `contrast` and `bjs` pass; B-JS ≤ 115.8 kB; shots at 1440, 1024 and 390 in Dark
looked at.

**Split (coordinator, 2026-12-10)** into **W4b-1** (layout: the tabs, InlInspector inside `InspectorFrame` with its
head and targets, the row press and the tile's press, `inl.layout.v3`, D62's widths, the phone bar and the right sheet
with its tabs; InlInspector still loaded as today; B-JS ≤ 117.6 kB for now; areas as above but `parts`) and **W4b-2**
(the part `inspector`: lazy, prefetched at idle after the first files, at once on an opening, its wait in the tab;
B-JS ≤ 115.8 kB; areas `parts`, `bjs`, `settings`, `traceinsp`, `a11y`, then the whole `npm run ui`). Added by the
coordinator after W4b-1's shots: the Inspector's sections in the plotter's look through the shared `Section` (BL466),
and one head only: the trace inspector inside the Inspector is a plain section "Trace" (no second "Trace · A" head
and × under "Log · A"; on the phone the sheet's × and the head's × are the only two).

### W4c The Inspector's fields in the plotter's rows (page; about 70k tokens; BL467)
Added by the coordinator after W4b-2's shots, by the owner's rule that the studio tools look as one: the Inspector's
fields (every section: Trace, Data, Test, Links, Pair, Steps, Levels and codes, Linearity, Drift, Advanced) drawn as
the plotter's Inspector draws them, label on the left and control on the right in one row, through `Field`, `Row` and
`Hint` of components/Plotter/inspector/Field.tsx imported unchanged; read-only facts (the Data section) as the
plotter's info rows; long hints under their row as the plotter's `Hint`. Test ids, words and behaviour unchanged.
**Done when** areas `settings`, `traceinsp`, `plotlooks`, `a11y` (labels tied to their controls), `contrast`,
`studio` and `bjs` pass and then the whole `npm run ui`; at 1440 with a log open a check finds each field's label and
control on one line (their boxes' vertical centres within 4 px) in the right panel at 300 px and at 240 px (D62's
least width; a control may then wrap under its label only as the plotter's does at that width); B-JS ≤ 115.8 kB; shots
of the INL and plotter Inspectors side by side in Dark looked at; BL467 moved to done.md.

### W4d The Inspector's choices and buttons in the plotter's look (page; about 60k tokens; BL468)
Added by the coordinator after W4c's shot `scripts/harness/inl/out/w4c-vs-plotter.png`, by the owner's rule that the
studio tools look as one: every choice in the Inspector (SettingFields.tsx `ChoiceField`, the Trace section's line
style and markers `inl-look-dash|marker`) is the plotter's `PlSelect` (components/Plotter/PlSelect.tsx, imported
unchanged), and the Inspector's buttons (Auto, Default, Clear, Reset this trace, Swap, the links' buttons: `.back` of
InlSettings.module.css) have the plotter's `toolBtn` look (weight 600, its border, radius and hover; the reset
buttons beside a field may stay compact, as the plotter's own small buttons). Test ids, words, values and behaviour
unchanged; selects outside the Inspector (the dock, the codes' source, the headline editor, the overview's colour) are
left for a backlog row. The harness's `selectOption` on those test ids goes through one helper (pick an option of a
PlSelect by value) shared by the INL areas.
**Done when** at 1440 with a log open and every section open, a check in ui-rows.mjs finds no native `select` in the
Inspector and every choice a `role=combobox` whose chosen text equals the old select's; the Inspector's buttons'
computed font weight, border width and colour and height equal the plotter's `toolBtn` (± 1 px); a choice set with the
keyboard (Down, Enter) and with the mouse makes one undo entry each; areas `settings`, `traceinsp`, `plotlooks`, `a11y`,
`contrast`, `studio`, `drift`, `codesel`, `adc` and `bjs` pass, then the whole `npm run ui`; B-JS ≤ 115.8 kB; the
shot of both Inspectors in Dark redone and looked at; BL468 moved to done.md.

### W5a The Data tab and remove (page; about 90k tokens; D59, D60)
The left panel `inl-left` gets tabs **Data · Traces** (`inl-left-tab-data|traces`; Traces empty until W5b); the Data
tab: Open files, Paste, Example, the recent logs while nothing is open, the pair block, the log cards with a trash
button (`inl-log-remove`), "Remove log" in the ⋯ menu and "Remove file" in each part's menu (`inl-part-remove`),
Delete on a focused row; each one undo entry ("Remove log A", "Remove file A1.CSV") through W3's edit; the status line
says what went with Undo's key; a removed log's selection, pair and headline reference follow W3's rules.
**Done when** a new area `remove` (ui-remove.mjs) passes: remove a log, a file, the last log (the start view), each
by button, menu and Delete, each undone and redone with the rail, the charts, the pair and the headline as before
(values compared), a session file saved after a remove read back the same, NB at 390 in the Data sheet; areas
`shell`, `studio`, `memory`, `inventory`, `a11y` and `bjs` pass; B-JS ≤ 116.3 kB.

### W5b The Traces tab (page; about 80k tokens; D60)
The Traces tab lists the shown chart's traces (Traces ▾'s rows, moved from the part `look` into a part `traces`):
eye (Alt-click solo), mark, name, inspect; a press opens the trace in the Inspector; the toolbar's Traces button opens
this tab (phone: the Data sheet at Traces) instead of its menu; the legend's popover stays as the canvas's shortcut.
**Done when** areas `plotlooks` and `traceinsp` run through the tab instead of Traces ▾ (hide, solo, colour through
the Inspector, undo and redo, kept settings, session), the tab follows the chart kind, the toolbar button opens and
focuses it, `parts` checks the part's slowed wait, `a11y` and `bjs` pass; B-JS ≤ 116.6 kB.

### W5c The Data tab's start and the focus after a remove (page; about 50k tokens; BL470)
Added by the coordinator after W5a's report, which kept the Data tab to what the left panel held: as D60 says and the
plotter's Data tab does, the Data tab also holds Paste and Example beside Open files, and the recent logs while nothing
is open (RecentLogs' test ids and `inl-mem-head` made per place, or the list moved there from the start view, keeping
one copy on the page); after the last log is removed the focus goes to the Data tab's Open files (not the page body),
after any other remove to the next row (or the one before).
**Done when** area `remove` checks the focus after each kind of remove (by button, menu and Delete; the last log), area
`memory` finds the recent logs in the Data tab with nothing open and opens one from there, areas `shell`, `studio`,
`a11y` and `bjs` pass and then the whole `npm run ui`; B-JS ≤ 116.3 kB; a shot at 1440 and 390 with nothing open
looked at; BL470 moved to done.md.

### W5d One copy of the recent logs, and files opened again after a remove (engine and page; about 80k tokens; BL472)
Added by the coordinator after W5c, whose shot `out/w5c-empty-1440.png` shows "Continue where you left off" twice with
nothing open (the Data tab and the start area). **One copy at every width:** the recent logs show in the Data tab
whenever the tab is on screen (docked, overlaying or the phone's open Data sheet, D60), otherwise in the start area,
so a visitor with the left panel closed still finds them; the switch follows the panel's opening and closing.
**BL472:** `applyEdits` (lib/inl/logs.ts) groups every part, removed ones included, and takes the removed parts out
afterwards, so files opened after every log was removed (the example again) overlap their removed twins and split into
A (2), A (3), B (2), B (3). Files opened while parts are removed group as if the removed parts were not open: the
example again gives two logs of two files each, named A and B if that can be done without a removed log's settings
(pair, clocks, selection, links, headline reference) attaching to a new log of the same id, else with the next free
names. W3's rules hold: remove then Undo with nothing opened between gives the same `LogsPayload` byte for byte, a
partial remove keeps the log's id, name and clock. Undo of the remove after files were opened gives a defined state
(every part back, grouped as if all were opened together), tested. The work stays in logs.ts (core.ts is at the
40 kB budget).
**Done when** unit tests in `lib/inl/logs.test.ts` (and `worker/core.test.ts` where the payload is compared) show the
reopened example grouped in two logs, W3's cases unchanged, Undo after the reopening; area `remove` opens the example
again after the last log's remove and finds two logs of two files with sound charts, the recent logs once on the page
with nothing open at 1440 (panel open, then closed), 1024 and 390 (sheet closed, then open); area `memory` checks the
one copy; areas `shell`, `studio`, `a11y` and `bjs` pass and then the whole `npm run ui`; B-JS ≤ 116.3 kB; shots with
nothing open at 1440 and 390 looked at; BL472 moved to done.md.

### W6 Checks (harness and docs; about 100k tokens)
The whole `npm run ui` with its count; area `shots` gains sheets of the new layout (Data and Traces tabs, Results and
Inspector tabs, the toolbar) in Light, Dark and High Contrast at 1440, 1024 and 390 in EN and NB, looked at; area
`contrast` over the new parts; B-JS; `npm run verify`; the docs (howto.md, ux.md, design.md, the module maps, the
status note at the top of the page, plan.md's "State at the end of phase 8").
**Done when** the whole `npm run ui` passes, `shots` is looked at, B-JS ≤ 120 kB with the number recorded, `npm run
verify` passes, and plan.md's state paragraph names what waits for the owner (notes-W0.md §7's five questions).

### W7 The studio's shared controls at 3:1, and long choices readable (plotter files; about 80k tokens; BL473, BL474)
Added by the coordinator after W6, agreed with the FFT coordinator (-28, 2026-12-10): a WCAG 1.4.11 fault in the look
all three studio tools share. On `inl-dnl-2`, plotter files only where the rule lives (fft has not changed
`components/Plotter/PlSelect.tsx` or `styles/Plotter.module.css` since b2d0858): PlSelect's trigger gets the whole
value as its `title` (BL474); the chosen `.sidebarTabs` tab gets a visible edge and the Inspector's fields and
PlSelect's trigger stronger borders, each at ≥ 3:1 against what is next to it in Light and Dark (High Contrast already
passes), with INL's mirrored rules (InlShell's `.rTabs`, the Inspector's Field CSS) alike. Existing tokens first
(`--pl-line-strong`, the accent); if none reaches 3:1, the rules use `var(--pl-line-control, var(--pl-line-strong))`
and the measured values go to -28, who adds the token in StudioTokens on fft; no token value changes on `inl-dnl-2`.
**Done when** INL's area `contrast` passes those parts as checks, not NOTEs, with the ratios recorded; the plotter's
harness areas that cover the tabs, the Inspector and PlSelect (shell, inspector, phone, a11y, axe, with NB) pass and
its shots of the Inspector are looked at in Light and Dark; INL's areas `studio`, `a11y`, `bjs` pass and then the whole
`npm run ui`; the plotter's B-JS within +0.1 kB; `npm run verify` passes; BL473 and BL474 moved to done.md.
