# Notes from step W5c: the Data tab's start and the focus after a remove (BL470, D60)

Step W5c of [milestones-5.md](milestones-5.md), on `inl-dnl-2`, 2026-12-10.

## What changed

- **The Data tab** ([LogsPanel.tsx](../../components/Inl/LogsPanel.tsx)): under the head "Logs", the row
  `inl-data-actions` holds Open files (`inl-logs-open`, the accent button while no log is open), Paste
  (`inl-data-paste`, `aria-expanded`) and Example (`inl-data-example`), in the order of the plotter's Data tab and the
  start area. Paste opens the start area's form ([StartArea.tsx](../../components/Inl/StartArea.tsx)' `PasteForm`, now
  exported) with its text box focused (`inl-data-paste-text`); Open reads the text through `x.openText` and closes
  the box. Paste and Example are disabled while files are opening, as in the start area. No new words.
- **The recent logs** in the Data tab while no log is open: [RecentLogs.tsx](../../components/Inl/RecentLogs.tsx)
  takes `place` (`start` by default, `data` in the tab). In the tab every test id and the heading's id start
  `inl-data-mem` (`inl-data-mem-head`, `-item`, `-continue`, `-open`, `-forget`, `-usage`, `-clear`), so the start
  area's `inl-mem-head` stays one copy on the page. The ids are written out in `IDS` (area inventory looks for the
  start area's in the source). `.recentTab` in InlPanels.module.css drops the card look in the panel.
- **The focus after a remove** (LogCards.tsx, LogsPanel.tsx): a log's remove (trash, menu, Delete) still goes to the
  next log's name, else the one before. A file's remove now goes to the ⋯ of the log's next file, else the one before
  (`refocus.part`, found by `data-part-id`). The last log's remove calls `onLastGone`. LogsPanel's effect then focuses
  Open files once the logs have changed, only when it is on screen (`getClientRects`), so a phone's closed Data sheet
  stays closed. LogCards is unmounted with the last log, so it cannot do this itself.
- InlTool.tsx gives LogsPanel `mem` (39 363 B).

## Numbers

- B-JS **115.9 kB** gzip (114.6 before; budget for the step 116.3). The raw code grew about 1.9 kB, and Turbopack now
  splits the first load into 6 chunks instead of 5, which costs some gzip.

## Checks

- Area `remove` (ui-remove.mjs): checks the focus after each kind of remove. The trash on the first log goes to B's
  name. The menu and Delete on the last row go to A's name. "Remove file" and Delete on A's second file go to the ⋯ of
  A's first file, and Delete on A's first file goes to the ⋯ of its second. The last log's remove, by trash and by
  menu, goes to Open files, and so does the same at 390 in the open Data sheet. It also checks the Data tab with nothing
  open (Open files, Paste, Example, the same recent logs as the start area, each heading id once) and Paste there (a
  focused box, the text read as `pasted-1.csv`). The phone's pair is now opened by the Data sheet's Example.
- Area `memory`: after the second reload the Data tab lists the same two entries as the start area (one
  `inl-mem-head`, one `inl-data-mem-head`), and Continue is pressed there.
- Alone: remove, memory, shell, studio, a11y and bjs all PASS. The whole `npm run ui`: **1623 PASS**, 0 FAIL (W5b
  left 1613). `npm run typecheck` and `npm run verify` pass.

## Shots

`scripts/harness/inl/out/w5c-empty-1440.png` (Dark, 1000 px wide), after the last log's remove: the Data tab with
Open files, "Paste text" and "Try an example", "No logs open yet.", then "Continue where you left off" with its entry,
Continue, Forget, the usage line and Clear all. The start area beside it shows the same list and its drop zone, and
the status line says "Removed log A. Ctrl+Z brings it back.". `w5c-empty-390.png` (NB, Dark): the Data sheet over the
start area, Data · Spor in its head, "Åpne filer", "Lim inn tekst" and "Prøv et eksempel" on one row, then "Fortsett
der du slapp" with Fortsett and Glem. No sideways overflow.

## Left over

- **BL472** (found here): files opened after every log was removed are grouped with the removed parts still in the
  core. Opening the example again gives four one-file logs, A (2), A (3), B (2), B (3). This happens from the start
  area and from the Data tab alike. Area `remove` opens Example in the Data tab only on a fresh page.
