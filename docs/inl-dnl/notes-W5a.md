# Notes from step W5a: the Data tab and remove (R26, D59, D60)

Step W5a of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10. W5b fills the Traces tab.

## What changed

- **The left panel's tabs.** `inl-left` holds [LeftPanel.tsx](../../components/Inl/LeftPanel.tsx): the tab list
  `inl-left-tabs` with `inl-left-tab-data` and `inl-left-tab-traces` (ids the same, `aria-controls` the panels
  `inl-left-panel-data|traces`, roving tabindex, ← → Home End move the choice and the focus), in the right panel's tab
  look (InlShell `.rHead`, `.rTabs`, `.rTab`, the plotter's panel tabs). Both panels stay mounted, the hidden one
  `hidden`. Data is the scrolling `.column` with LogsPanel, as the panel was; Traces has one line of words
  (`inl.left.tracesSoon`, EN and NB). On a phone the tabs are in the Data sheet's head (InlTool's `head(pane, tabs)`).
  The tab is `useLeftTab()` in InlTool (Data on every visit, not kept).
- **Remove** ([LogRemove.tsx](../../components/Inl/LogRemove.tsx)): `removeLog` and `removeFile` commit
  `{ ...edit, edits: [...edit.edits, { kind: 'remove', parts }] }` through `commitWith`, one undo entry each, labelled
  "remove log A" and "remove file A1.CSV" (lower case as every other undo label of the page: "Undo: remove log A";
  NB "fjern loggen A", "fjern filen A1.CSV"). A file that is its log's only one removes the log. Routes
  (LogCards.tsx): the trash button `inl-log-remove` (PlotterToolbar `btn`, named "Remove log A"), "Remove log" in the
  card's ⋯ menu (`inl-log-remove-menu`, shown key Del), "Remove file" in each part's menu (`inl-part-remove`, Del),
  and Delete or Backspace on a focused row: the log's name or buttons remove the log, a part's ⋯ the file (the part's
  `data-part-id`); not while renaming or inside a menu; `preventDefault` keeps the notes' Delete away. After a remove
  the focus goes to the next log's name (the previous one's, else Open files) once the logs have regrouped.
- **The status line** has `RemoveNote` (`inl-remove-note`, `role=status`, always in the DOM, empty unless the remove
  is the last undo entry): "Removed log B. Ctrl+Z brings it back." / "Removed A1.CSV from A. …" (⌘Z on Apple
  devices); it goes after Undo and comes back after Redo.
- **W3's rules.** useInlSession has `view = withoutRemoved(edit, logs.removed)`; `analyse(stored, list, removed)`
  analyses the view (runAdc and `settingsFor`), so a removed log is neither paired nor suggested. `useHeadDoc`
  (HeadlineSlot.tsx) reads `x.view.head`, so the strip's reference to a removed log is left out, never dropped by
  H2c's effect (its `doc.reference` is already gone when the source goes), and Undo brings it back (checked). No other
  page effect cleans the edit when a log disappears (grep `gone`).
- **The start view.** A regroup that leaves no log sets the phase `empty` (the start area, the undo stacks kept);
  Undo sets `ready` again. useInlMemory resets its workspace entry only on Close all (`!x.logs`), so Undo after the
  start view saves into the same entry.
- **B-JS.** The new code put the first load at 117.7 kB (budget 116.3). The pair block and the log cards moved into the
  lazy part `logs` ([LogCards.tsx](../../components/Inl/LogCards.tsx), `git mv` of the old LogsPanel.tsx); LogsPanel
  keeps the head (Open files), the empty and failed lines, `swapPair` and the re-exports, and asks for the part as
  soon as files start opening (also prefetched on idle), showing `PartLoading` ("Loading the logs…") in the cards'
  place until it is there. **B-JS 114.3 kB** (W4d 115.5).
- `InlTool.tsx` 39.3 kB (was 39.1). modules-page.md was split: the results, charts and exports moved to
  [modules-page-results.md](modules-page-results.md).

## Checks

- New area `remove` ([ui-remove.mjs](../../scripts/harness/inl/ui-remove.mjs)), 30 PASS: the tabs; on the example
  pair with the headline comparing with B, B removed by the trash button, the ⋯ menu and Delete, A1.CSV by its menu and
  Delete on its ⋯, each compared (`snap`: logs with files, pair, the rail's text, the headline with its reference, the
  chart) with the other routes, Undo giving the page before back exactly and Redo the removed one; the session file
  after a remove read back the same in a fresh browser; both logs removed → the start view, two Undos back; NB at 390.
- ui-insp.mjs `showLogs` also chooses the Data tab.
- Alone: shell 28, studio 78, memory 13, inventory 6, a11y 53, traceinsp 45, parts 37, bjs; all PASS.
- The whole `npm run ui`: **1603 PASS**, 0 FAIL (W4d left 1574). B-JS **114.3 kB** (budget for the step 116.3).

## Shots

`scripts/harness/inl/out/w5a-remove-1440.png` (Dark, 1000 px): log B removed, the Data tab with log A, its trash and
⋯ buttons, the pair gone, the rail of A, the status line "Removed log B. Ctrl+Z brings it back." beside "Undo: remove
log B". `w5a-data-390.png`: NB, the Data sheet with the tabs Data · Spor in its head, the pair block and log A with
its P badge, trash and ⋯.

## For W5b

- The Traces tab's slot is the second panel of LeftPanel.tsx (`inl-left-panel-traces`); replace its line of words with
  the traces list (a part `traces`, per milestones-5). The toolbar's Traces button sets the tab with InlTool's
  `setLtab('traces')` (from `useLeftTab`) and shows the left panel (useInlLayout has no `showLeft` yet: `L.toggle('left')` when `!L.leftShown`, which on a phone opens the Data sheet; a `showLeft` like `showRight` would be cleaner).
- The row rule (`SKIP`, `pressed`) and the Delete handling are in LogCards.tsx now; W5b's rows can copy them (a trace
  is hidden, never removed: no Delete there).
- BL470 (left out): Paste, Example and the recent logs in the Data tab (W5a kept the panel to what it held).
