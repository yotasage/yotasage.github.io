# Serial monitor: notes from step U3a (the Logs view's browser)

Step U3a of [feedback-1.md](feedback-1.md)'s U3 (R17, R22, first half): the title bar's **Logs** tab is the Logs view: a
compact file browser on the left and the selected log on the right; the Logs list left the Loggers column. U3b puts the
tabbed reader in the right side's place.

## What was built

- **`components/Serial/LogsView.tsx`** (default `LogsView`, the lazy part `LogsView` in lazy.tsx, its wait over the
  Monitor as the other views'): the browser (head "Logs · N logs", "Reconnect folder" while a folder logger waits,
  the folder line with Choose / Choose another / Stop using or Firefox's words, the pick note, the tree) and the right
  side's slot, plus the delete question (`serial-logdel-*`, as before). The tree is one flat `role="tree"` list with
  `aria-level`: days (newest first, "Today · 2026-12-10", "Yesterday · …", then the date; files and bytes), in each day
  the loggers (by their newest file; the logger's colour dot while it exists), in each logger its files (name, a short
  state chip, size). `TreeRow` is memo'd; a file being written shows its size through `LiveCounts`, the only part that
  follows the loggers' counters (LoggerLive, at most four times a second). The view looks for logs (`scan`) when it opens.
- **`components/Serial/LogDetails.tsx`**: `LogPane` (default; the right side: name, logger or "(no longer a logger)",
  port, format, size, lines, state, where it is saved, started, ended, visit; the actions; on a phone "‹ All logs"),
  `LogFileActions` (Open as a read-only tab on the Monitor, Download, Save to folder where a folder can be picked,
  Delete which asks; each off with its reason), `LiveCounts`, `useRowCounts`, `stampText`.
- **lib `page/logTree.ts`** (`logTree`, `visibleItems`, `treeMove`, `afterRemove`, `openCounts`, `dayOf`, `fileKey`;
  test `logTree.test.ts`, 5 tests).
- **Left column:** `LogsPanel.tsx` is gone. `LoggersPanel.tsx` takes `onLogs` and ends its section with one line,
  "N logs · Open Logs" (`serial-logs-open`, hidden while folded); "Reconnect folder" (`ReconnectBar`) stays under the
  section while a folder logger waits; the toolbar's `FolderAsk` and the delete-a-logger question are unchanged.
- **Words:** `lib/ui/i18n/serialLogView.ts` + `serialLogViewNb.ts`, registered by `lib/ui/i18nRegister/serialLogView.ts`
  from the part (D332's way) and listed in translations.ts. 27 `serialLogs.*` words only the list used and
  `serialFiles.openRow*` moved there; `serialViews.logsSoon` is gone. `serialLogs.ts` gains `serialLogs.open`, `open1`,
  `openN`, `openTitle` (the Loggers line, first load). The words the editor's Saves to, the toolbar's Reconnect folder
  and the waits use stay in serialLogs.ts.
- **Styles:** `styles/SerialLogView.module.css` (the view, loaded with its part); SerialLogs.module.css keeps only the
  folder bar, notes, Saves to and the toolbar button; SerialLoggers.module.css `.logsLink`.
- `SerialViews.tsx` is the Guide's only (`view: 'guide'`); SerialTool passes `LogsView` for `logs` and `onLogs`.
- **Harness:** `scripts/harness/serial/ui-u3a.mjs` (`u3aLogs` in area logs, 8 rows; `u3aPhone` in area phone, 1 row;
  helpers `openLogs`, `toMonitor`, `pickLog`, `logAct`, `seedFive` for other areas). `ui-logs.mjs`, `ui-files.mjs` and
  `ui-u1a.mjs` go through the Logs view now. Five logs of two loggers over two days are an earlier visit's session
  written into OPFS as the journal writes it (`seedFive`: `manifest-0.json` and the journal files), so no clock is faked.

## Decisions

| ID | Decision | Status | Reason |
|---|---|---|---|
| D420 | **The Logs tree: days newest first, in a day the loggers by their newest file, in a logger its files newest first**; every group open at first, a fold kept while the page lives; a day says "Today" or "Yesterday" before its date, with its file count and bytes | Chosen 2026-12-10 (U3a) | The newest log is what a visitor looks for (as the old list's order); "compact" is one line a file, folds for older days |
| D421 | **A file's actions stay with its details, not on its tree row** (Open, Download, Save to folder, Delete in `LogFileActions`); the tree's Delete key asks too | Chosen 2026-12-10 (U3a) | A tree item holds no controls in the WAI-ARIA tree pattern, and one line a file keeps it compact; U3b's tab heads reuse the same component |
| D422 | **A file being written grows from its logger's counters** (`openCounts`: the logger's bytes and lines less its files closed before, never under the entry's), drawn by `LiveCounts` in its row and in the details only, at LoggerLive's four updates a second | Chosen 2026-12-10 (U3a) | Journal entries carry byte counts only at open and close; the worker's files were U4a's this step (BL608 for the exact count) |
| D423 | **The tree follows the WAI-ARIA tree pattern**: one Tab stop (roving tabindex), ↑ ↓ Home End move the focus, → opens a group or enters it, ← closes it or climbs to its parent, Enter or Space selects a file or folds a group, a click selects, Delete asks; the focus is not the selection | Chosen 2026-12-10 (U3a) | The brief: "a tree with arrows, Enter selects, Delete key asks" |
| D424 | **After a delete the next file in the tree's order is selected** (else the one before), with the focus on it; on a phone the list shows again | Chosen 2026-12-10 (U3a) | Deleting several in a row; a phone's details of another file after a delete would mislead |
| D425 | **The view keeps its selection, focus, folds and phone pane while the page lives** (module memory), not in serial.layout | Chosen 2026-12-10 (U3a) | Back from the Monitor the visitor finds the view as left; a reload starts fresh, as the old Logs section's rows did |
| D426 | **The right side is a slot**: `LogPane` (LogDetails.tsx) with `LogPaneProps`; Open opens S5d3's read-only tab and goes to the Monitor, where the tab is | Chosen 2026-12-10 (U3a) | Nothing is lost before U3b, which replaces the slot with its tabs |
| D427 | **The Loggers section ends with "N logs · Open Logs"** (hidden while folded) and keeps "Reconnect folder" under it while a folder logger waits; the Logs view has its own bar and the folder line | Chosen 2026-12-10 (U3a) | R22: the list left the column, but a visitor on the Monitor still finds the logs, and a waiting folder stays in sight |
| D428 | **Phone (< 768 px): one pane at a time**, the browser first; a press shows the log alone with the focus on its name, "‹ All logs" goes back with the focus on its row; rows 40 px | Chosen 2026-12-10 (U3a) | Two panes do not fit 390 px; the studio's 40 px targets |
| D429 | **The Logs view is a part of its own** (lazy.tsx `LogsView`, fetched when idle with the others) with its words (serialLogView.ts) and styles; the tree shows a short state word, the details the full one | Chosen 2026-12-10 (U3a) | BL606; the Guide (U4) will be large, so the two views are separate parts |

## Backlog

- **BL606 closed:** the Logs list (LogsPanel.tsx, its styles and its 29 words) is off the first load, in the Logs
  view's part. LogsFolder.tsx stays on the first load: `FolderAsk` (toolbar) and `RemoveQuestion` (Loggers) need it, and
  `ReconnectBar` is in the column (D427); `DestSection` is the editor's (a lazy part) but shares the module. B-JS: see
  "Measured".
- **BL608** (Serial monitor): the size and lines of a file being written are worked out from its logger's counters
  (D422); the worker's `LoggerInfo` could carry the open file's own bytes and records (`lg.file.bytes`,
  `lg.file.records`) so a logger made again over an open file is never shown short. Source: U3a.
- **BL609** (Serial monitor): the Logs tree draws every shown line; with many hundreds of files it could draw only the
  lines in sight (as the terminal does). Source: U3a.

## Measured

- `npm run verify` passes (1084 of 1087 tests, 3 skipped; check:repo; build:export). `npm run ui` areas logs, files, folder (Edge's native folder dialog ran), recover, loggers, start, phone and bjs:
  131 of 131 rows PASS (`.local/u3a-ui2.log`), with U3a's 9 new rows; `logTree.test.ts` 5 of 5.
- B-JS 119.3 kB (≤ 120), the same as at U2b's end. The Logs view is a lazy chunk of 5.5 kB gzip (plus 1.2 kB of its
  Norwegian), and nothing of it is in the first load's scripts (checked by content in the built chunks); the build
  measured also held U4a's work in progress on first-load files (client.ts, PortsPanel.tsx, usePorts.ts,
  SerialStatusLine.tsx), so the move's own saving is not seen apart from it.

## The seam for U3b

- **Where:** `LogsView.tsx` renders `<div className={v.detail} data-testid="serial-logview-detail"><LogPane … /></div>`
  (the comment "U3b: the tabbed reader takes this place"). Replace `LogPane` with the tabs component; keep the props of
  `LogPaneProps` (`t`, `lo`, `row` the selected log, `onOpen`, `onAsk` for Delete through the view's question, `onBack`
  for the phone, `headRef` for the phone's focus) and add the open tabs (keys of `LogRow`; a press in the tree opens or
  selects a tab; the view's module memory `kept` is where the open tabs can live, D425).
- **Reading a log:** S5d3's path is `lo.logs.openInTab(row)` (useLogs.ts): `journalFile(row.session, row.entry.id)`,
  cut at `keptLength(file, format)`, handed to `logOpener` (useLogFile.ts), which opens a read-only `file-*` mirror on
  the Monitor (find, filters, select and copy work there). `useLogFile`'s `open(file, name, modified)` begins a source
  `file-<n>-<t>` (`D.begin`), opens it in the worker (`c.openSource(id, { kind: 'file', … })`), adds `c.mirror(id)` to
  the page's mirrors and shows the read's progress as a wait. For tabs inside the view, U3b can call the same
  `journalFile` + `keptLength` and the same reader (without `begin`, so no Monitor tab is made), then draw that mirror
  in the right side with the terminal's reading tools.
- **Actions:** `LogFileActions` (LogDetails.tsx) for each tab's head; `LiveCounts` for a tab of a file being written.

## Notes for U4b's Guide (how a visitor finds the logs)

- The title bar's **Logs** tab (on a phone in the title bar's second row) shows every log kept in this browser, from
  this visit and earlier ones, by day and logger; a press shows the log with Open, Download, Save to folder and Delete.
- On the Monitor the Loggers section ends with "N logs · Open Logs"; "Reconnect folder" shows there and on the
  toolbar while a folder logger waits.
- Keys in the tree: ↑ ↓ Home End, → ←, Enter, Delete.

## For the coordinator to merge

- **decisions-build-4.md:** the ten rows D420–D429 above, as they are.
- **plan.md, the U3 row:** `| U3 | The Logs view: file browser and tabbed viewer | U3a done 2026-12-10: the Logs tab is a file browser by day and logger with each log's details, Open, Download, Save to folder and Delete; the Logs list left the Loggers column for one line to the tab (D420–D429, [notes-U3a.md](notes-U3a.md)); U3b (the tabbed reader) — |`
- **modules-page.md**, a new section after "The editor's captures and Port field (U2b)":

  ```
  ## The Logs view (U3a)

  - `LogsView.tsx` (lazy part `LogsView`: the browser with the folder line and the tree `serial-logs-list` of `TreeRow`s, `serial-logtree-day`, `serial-logtree-logger`, `serial-log-row` with `data-row` = `<session>/<journal id>`; the delete question `serial-logdel-*`; module memory `kept`, D425) and `LogDetails.tsx` (`LogPane`, the right side's slot for U3b, `serial-logview-details`; `LogFileActions`; `LiveCounts`, `useRowCounts`, `stampText`); D420–D429.
  - lib `page/logTree.ts` (`logTree`, `visibleItems`, `treeMove`, `afterRemove`, `openCounts`, `dayOf`, `fileKey`; test `logTree.test.ts`).
  - `LoggersPanel.tsx` takes `onLogs` (the line `serial-logs-open`) and shows `ReconnectBar` under its section; `LogsPanel.tsx` is gone; `SerialViews.tsx` is the Guide's only.
  - Words `serialLogView.ts` + `serialLogViewNb.ts` (`lib/ui/i18nRegister/serialLogView.ts`); `serialLogs.open*` in serialLogs.ts. Styles `SerialLogView.module.css`; SerialLoggers.module.css `.logsLink`.
  - Harness `ui-u3a.mjs` (`u3aLogs` in area logs, `u3aPhone` in area phone; `openLogs`, `toMonitor`, `pickLog`, `logAct`, `seedFive`).
  ```

  and in the S5e1 line replace "`LogsPanel.tsx` (Logs folded under Loggers: folder line, rows, Download, Save to folder,
  Delete with its question, `timeText`);" with "the Logs list, since U3a the Logs view (LogsView.tsx, LogDetails.tsx);".
- **design.md** "The shell", the left panel's line: replace "The section *Logs* (saved logs in the browser) folds under
  them." with "The saved logs are the **Logs** tab's (U3a): the Loggers section ends with one line to it." Add to the
  title bar's description (or after the left panel bullet): "- **Logs view** (U3a, R17): over the Monitor, a compact file
  browser on the left (a tree by day, then logger, one line a file with its state and size; the folder line) and the
  selected log on the right (details and Open, Download, Save to folder, Delete; U3b's tabs); on a phone one pane at a
  time with “‹ All logs”." In "One home per control" add the row: `| A saved log's Download, Save to folder, Delete, Open | Logs tab › the log's details | the tree's Delete key asks; "N logs · Open Logs" under Loggers opens the tab |`.
- **ux.md:** add under the logging part: "- **The Logs tab** (U3a, D423): a tree (one Tab stop; ↑ ↓ Home End move, → ← open, enter and close, Enter or a click selects, Delete asks); the selected log's actions are in its details; after a delete the next file is selected; on a phone the list, then the log alone with “‹ All logs”."
- **howto.md**, "Logging": replace "- **Logs**, folded under Loggers, lists the logs kept in this browser, from this visit
  and earlier ones, with **Download**, **Save to folder** and **Delete**." with "- The **Logs** tab in the title bar
  lists the logs kept in this browser, from this visit and earlier ones, by day and logger; press one to see it, with
  **Open**, **Download**, **Save to folder** and **Delete** (which asks). On the Monitor, the Loggers section ends with
  a link to it." And in the tabs paragraph near the top: "The tabs **Logs** and **Guide** … both come in a later step."
  → "The **Logs** tab lists the saved logs; the **Guide** comes in a later step."
- **Backlog:** move BL606 to `docs/backlog/done.md` ("BL606 (Serial monitor: the Logs list off the first load), done
  2026-12-10 in U3a: LogsPanel.tsx and its words are the Logs view's lazy part; notes in
  [serial-monitor/notes-U3a.md](../serial-monitor/notes-U3a.md)."); add BL608 and BL609 (above) to
  `docs/backlog/other.md`; the index's serial-monitor counter goes to next BL610.
