# Serial monitor: notes from step U3b (the Logs view's tabbed reader)

Step U3b of [feedback-1.md](feedback-1.md)'s U3 (R17, second half): the Logs view's right side is a tabbed reader.
Several saved logs are open at once, each read-only in its own tab with the Monitor's terminal, find, filters,
selection and copy. U3a's details are a toggle in each tab's head.

## What was built

- **`components/Serial/LogTabs.tsx`** (default `LogTabs`, in the lazy `LogsView` part): the tab strip (the Monitor
  terminal's tab look, `serial-logtab` with `data-key` = the row key, `data-preview` on the preview tab, × as
  `serial-logtab-close`) and the shown tab's panel `serial-logtab-body`. The panel has a head (`serial-logview-details`
  with `data-key`, `data-status` and `data-phase`). The head holds the phone's row (`serial-logview-back`, the picker
  `serial-logtab-pick`, `serial-logtab-close-phone`) and the name `serial-logview-name` (italic while a preview). It also
  holds the state chip, the count `serial-logtab-count` ("N lines · size"), Details `serial-logtab-details` (opens
  `serial-logtab-facts`), Keep open `serial-logtab-keep`, Download, Save to folder and Delete. Under the head come the
  notes: tabs closed to make room `serial-logtab-note`, being written `serial-logtab-writing` (`data-still`) with
  Reload `serial-logtab-reload`, `serial-logtab-stopped`, `serial-logtab-cut`, `serial-logtab-failed`,
  `serial-logtab-emptylog` and `serial-logtab-raw`. Then come the read's progress `serial-logtab-progress` (what, share,
  bytes, time left, Stop `serial-logtab-stop`), the Monitor's FindBar and FilterBar, and the Monitor's `Terminal` (its view's
  `picks` set false, so no "Log this value"). Ctrl+F and Ctrl+Shift+F work anywhere in the view, and Escape in the panel closes find, then the
  filter bar. Escape needs a native listener here, because the shell stops Escape before React in this view (D349).
- **`components/Serial/logViewer.ts`** is the tabs' store outside React (`viewer.subscribe/get/client`). It holds
  `openLog`, `reloadLog`, `keepLog`, `showLog`, `closeLog`, `stopLog`, `setFilters`, `setTop`, `setDetails` and
  `clearNote`, plus `TabRun` (the phase, the progress, the mirror, the lines, the cut, the bytes, when it was read,
  whether the log was being written, the filters and where the view was). Each read is a worker source
  `log-<n>-<t>`. A read that is replaced or closed is dropped by its source id.
- **`components/Serial/useLogReading.ts`**: find (D127) and filters (D128) for the view's own terminal, as
  `FindHost & FilterHost` (FindBar.tsx's new narrow prop types, which the Monitor's `Reading` also satisfies).
- **lib `page/logTabs.ts`** (`openTab`, `keepTab`, `showTab`, `sizeTab`, `closeTab`, `tabMove`, `MAX_TABS`,
  `MAX_BYTES`, `NO_TABS`; test `logTabs.test.ts`, 6 tests).
- **lib `worker/openRead.ts`** reads a log while its logger still writes it. On the page side, `openReadHello` (posted
  first to each new worker by `spawn.ts`), `readOpen` and `canReadOpen`. On the worker side, `serveOpenRead` and
  `copyOpen` (installed by `serial.worker.ts`), which copy 4 MiB slices through the journal's handle, yielding between
  slices.
- **`useLogFile.ts`** is a thin hook now: types, `logReader` and `open`. The reading moved to **`logRead.ts`**
  (`readLog`, `openFile`), loaded on first use, which takes about 0.7 kB off the first load. The Monitor's `open` (Save
  ▾ › Open a saved log…) and the view's `logReader.read` share it. `logOpener` is gone (nothing calls it). **`useLogs.ts`**: `openInTab` becomes `kept(row)`, which returns what was kept of a closed log as
  a Blob.
- **`LogDetails.tsx`**: `LogPane` is gone. It now has `LogFacts` (U3a's facts), `LogFileActions` (Download, Save to
  folder and Delete; Open left), `rowName`, `LiveCounts`, `useRowCounts` and `stampText`. **`LogsView.tsx`** takes `rd`
  and `wrap`. Its selection is the shown tab, a press previews, a double-click keeps, and Delete closes the tab and
  shows the next file. **`Terminal.tsx`**: the menu offers "Log this value" only where the
  view's `picks` is on. **`FindBar.tsx`** exports `FindHost` and
  `FilterHost`. Its filter field's Escape focuses the terminal of its own tab.
- **Words:** 27 `serialLogView.tab.*` and `serialLogView.downloadWriting` in `serialLogView.ts` + `serialLogViewNb.ts`.
  `serialLogView.open`, `openTitle`, `openWriting` and `openRaw` are gone, and `serialLogView.pick` says how preview
  and keep work.
- **Styles:** `SerialLogView.module.css` gains `.reader`, `.tabWrap`, `.preview`, `.panel`, `.tabHead`, `.headRow`,
  `.picker`, `.srOnly`, `.phoneClose`, `.factsBox`, `.tabNote`, `.reading*` and `.term`. The tab strip is
  SerialTerminal.module.css's `.tabs`, `.tab`, `.tabName`, `.tabClose` and `.dot`.
- **Harness:** `scripts/harness/serial/ui-u3b.mjs` (`u3bLogs` in area logs, 6 rows; `u3bPhone` in area phone, 1 row).
  `ui-u3a.mjs` lost row 8 (Open on the Monitor) and the Open check of row 7. Row 2 of `ui-files.mjs` opens the CSV in
  the view (a `log-` source) and then goes back to the Monitor. `lib.mjs`'s `installFakeSerial` route ignores a request
  still in flight when its context closes ("Response has been disposed" once ended a run).

### Lines touched in shared files

- `components/Serial/SerialTool.tsx`, one line: `<LogsView … rd={rd} wrap={wrap} />`.
- `scripts/harness/serial/ui.mjs`, three lines: the `ui-u3b.mjs` import, `u3bLogs` in `logs` and `u3bPhone` in `phone`.

## Decisions

| ID | Decision | Status | Reason |
|---|---|---|---|
| D460 | **A press previews, a double-click keeps.** A click or Enter on a file in the tree shows it in one reused preview tab, its name in italics. A double-click on the row or the tab, Enter on the tab, Keep open, a find or a filter keeps it. A kept tab stays until it is closed, and a log already open is brought forward, never opened twice | Chosen 2026-12-10 (U3b) | As in code editors: going through logs with clicks does not pile up tabs, and the ones to compare are kept on purpose |
| D461 | **The tab list follows the WAI-ARIA tabs pattern with automatic activation.** It is one Tab stop: ← → (wrapping), Home and End show a tab and move the focus to it, Delete closes the focused tab (the focus goes to the next), and Enter or Space keeps it. × (outside the Tab order) and a middle-click close a tab. Ctrl+W is not taken. Deleting a log closes its tab after the question, and the next file in the tree shows in its place (D424) | Chosen 2026-12-10 (U3b) | A tab's lines are already read, so showing one is instant. Ctrl+W closes the browser tab, and pages cannot stop it |
| D462 | **The open tabs last for the visit, not across a reload.** A store outside React (logViewer.ts) keeps the tabs, the shown one, each tab's filters and place, and the Details choice. A read goes on while the visitor is on the Monitor. A reload starts with none | Chosen 2026-12-10 (U3b) | D425's rule for the view. Reading up to 8 logs (maybe 100 MB each) unasked at load would be a wait the visitor did not ask for |
| D463 | **Each tab is a worker source of its own (`log-<n>-<t>`), read by S5d3's reader without a Monitor tab** (useLogFile's `read` through `logReader`). Only the view draws it: no logger, value, session or Monitor tab sees it. One terminal shows the shown tab, with the page's view settings and colour rules. "Since the start" counts from the log's start. "Log this value" is off (D253, BL601) | Chosen 2026-12-10 (U3b) | One reader for both places. The Monitor's state stays the ports' |
| D464 | **What a tab holds:** its lines in the worker's store, up to the scrollback (past it the newest are kept and the tab says so), and the page's window of them. At most 8 tabs and 512 MB of read logs are open. Past either limit, the tabs shown longest ago close first (the preview before kept ones, never the one being opened), and a note names them. Closing a tab closes its source and frees both | Chosen 2026-12-10 (U3b) | Eight full scrollbacks could take gigabytes. The visitor sees what closed |
| D465 | **A log being written opens with its lines up to the moment it was opened, and does not follow live.** The worker copies it through its journal handle (openRead.ts; the file is locked to the worker, D49), and the copy is cut at its last whole record. The tab says "Being written: these are its lines up to HH:MM:SS" with Reload, or "finished since" once its logger closed it. A log written in another browser tab says it can be read once that logger stops | Chosen 2026-12-10 (U3b) | The brief's recommendation. A log that follows live is the Monitor's job. Reload is one press |
| D466 | **A tab's head and tools:** the name, the state chip, "N lines · size", Details (U3a's facts; one choice for every tab, kept for the visit), Keep open (on a preview), Download, Save to folder and Delete. Find (Ctrl+F) and filters (Ctrl+Shift+F) are the Monitor's bars; each tab has its own filters, which are not page settings and not undo entries. Selection and copy are the terminal's (Ctrl+A, Ctrl+C, the menu). Escape closes find, then the filter bar | Chosen 2026-12-10 (U3b) | U3a's details are kept, folded, so the lines have the room |
| D467 | **Open on the Monitor left the Logs view: the view is a saved log's home.** The Monitor's read-only tabs stay for Save ▾ › Open a saved log… (a file from disk) and a session link's opened file. `useLogs.openInTab` became `kept` | Chosen 2026-12-10 (U3b) | The brief's recommendation. One place per thing (design.md "One home per control") |
| D468 | **The read shows in the tab and on the status line.** The tab shows "Reading <name>" or "Taking <name> from its logger", the share, the bytes, the time left and Stop. The status line shows the same wait (`files.read`). Stop keeps what came, with "Read it all". A raw log is not read as lines: the tab says to download it | Chosen 2026-12-10 (U3b) | Every wait is shown (CLAUDE.md), where the eye is |
| D469 | **Phone (< 768 px): one log at a time.** The tab strip gives way to a row with "‹ All logs", a picker of the open logs (a native select) and the shown log's close, all 40 px. A press in the tree previews the log and shows it alone (D428) | Chosen 2026-12-10 (U3b) | A strip of tabs does not fit 390 px. A native picker is what a phone does best |

## Backlog

- **BL612** (Serial monitor): the read of a log being written (D465) goes over a channel of its own
  (lib/serial/worker/openRead.ts, set up by spawn.ts and serial.worker.ts). The channel reaches the core's private
  `journal` through a cast, because core.ts, protocol.ts and client.ts were U4a's during U3b. A `readOpen` command in
  the protocol, with its progress as events, would replace both ends. Source: U3b.
- **BL613** (Serial monitor): useLogReading.ts repeats the find and filter logic of useReading.ts (D127, D128) for the
  Logs view's terminal. One shared hook, with the filters' store given to it, would serve both. Source: U3b.

## Measured

- `npm run ui` areas logs, files, recover, phone and bjs: **77 of 77 rows PASS** (`.local/u3b-ui5.log`), with U3b's 7
  new rows. Among them, five logs in five tabs, and in each tab an exact copy, find, a filter and Download. The tab keys
  and close pass, and so does Delete after its question. A log being written opened with 2 lines, and Reload gave 5. A
  100.7 MB log (1,725,021 lines) was read in 5.4 s; the share, the size and the time left showed in the tab, frames were
  p95 16.9 ms and the longest 18.1 ms, and the newest 1,000,000 lines were kept and said. At 390 px every target was
  40 px or more, with no sideways scroll. The shots are `u3b-logs-1440-five`, `-writing`, `-big` and `u3b-logs-390`. The
  contrast row of ui-logs.mjs (Light, Dark, High Contrast ≥ 4.5) now covers the tab head too.
- **B-JS 119.8 kB** (≤ 120). The same build held another step's work in progress on first-load files (ValuesStrip,
  useValues, translations; U4b). Before `logRead.ts` moved out, that build measured 120.4 kB. U3b's own first-load
  change is about −0.75 kB gzip by a per-file estimate (useLogFile −0.73, useLogs −0.04, Terminal +0.01). The reader,
  the store, the tabs and the hook are in the lazy `LogsView` chunk; openRead.ts is in the worker-spawn chunk and in
  the worker.
- `npm run verify`: typecheck passes, and 1089 of 1093 tests pass with 3 skipped. The one failure is
  `lib/plotter/worker/sliced.test.ts` ("every analysis job on 10M samples yields within 10 ms"): a wall-clock budget
  (slice 23–28 ms) on a loaded machine. It also fails when run alone, it touches no U3b file, and it is a warning
  under CI=true (b2d0858c). `check:repo` (9 checks) and `build:export` (69 routes) pass. No failures in U4a's files.
- `logTabs.test.ts`: 6 of 6.

## Notes for U4b's Guide (how a visitor reads logs)

- **Logs** tab: a click on a file shows it on the right in a preview tab, its name in italics, which the next click
  replaces. A double-click, or **Keep open**, keeps it in a tab of its own. Several logs can be open side by side as
  tabs.
- In a tab: **Ctrl+F** finds, **Ctrl+Shift+F** filters, a drag or **Ctrl+A** selects and **Ctrl+C** copies, and the
  right-click menu has the copies. **Details** shows where the log is saved, its logger, port, size, lines and times.
  **Download**, **Save to folder** and **Delete** (asks) are there too.
- The tab keys: ← → Home End go through the tabs, **Delete** closes one and **Enter** keeps a preview. × or a
  middle-click also closes a tab.
- A log still being written shows its lines up to when it was opened. **Reload** brings the lines since.
- A large log shows how far it is read and the time left, with **Stop**. A tab holds up to the scrollback's lines (the
  newest), and up to 8 tabs or 512 MB stay open.
- On a phone: one log at a time, with a picker of the open logs and "‹ All logs".

## For the coordinator to merge

- **decisions-build-4.md:** the ten rows D460–D469 above, as they are.
- **plan.md, the U3 row:** `| U3 | The Logs view: file browser and tabbed viewer | **Done** 2026-12-10: U3a, the Logs tab is a file browser by day and logger with each log's details, Download, Save to folder and Delete; the Logs list left the Loggers column for one line to the tab (D420–D429, [notes-U3a.md](notes-U3a.md)). U3b, the right side is a tabbed reader: a press previews a log, a double-click keeps it; each tab has find, filters, selection, copy, Download, Save to folder, Delete and Details; a log being written opens up to then with Reload; a 100 MB log opens with its progress; on a phone one log at a time with a picker (D460–D469, [notes-U3b.md](notes-U3b.md)) |`
- **modules-page.md**, in "The Logs view (U3a)" (rename it "The Logs view (U3a, U3b)"): replace the `LogDetails.tsx` part of the first bullet with "`LogDetails.tsx` (`LogFacts`, `LogFileActions`, `rowName`, `LiveCounts`, `useRowCounts`, `stampText`)", and add:

  ```
  - U3b, the tabbed reader (D460–D469): `LogTabs.tsx` (the tab strip `serial-logtab` / `serial-logtab-close`, the panel `serial-logtab-body` with the head `serial-logview-details` (`data-key`, `data-status`, `data-phase`), the phone's picker `serial-logtab-pick`, Details `serial-logtab-facts`, Keep open, the notes `serial-logtab-writing` / `-stopped` / `-cut` / `-failed` / `-note`, Reload `serial-logtab-reload`, the progress `serial-logtab-progress`, the Monitor's FindBar, FilterBar and Terminal), `logViewer.ts` (the tabs' store outside React: `viewer`, `openLog`, `reloadLog`, `keepLog`, `showLog`, `closeLog`, `stopLog`, `setFilters`, `setTop`, `setDetails`, `TabRun`; sources `log-<n>-<t>`), `useLogReading.ts` (find and filters of the shown tab as `FindHost & FilterHost`), `logRead.ts` (`readLog`, `openFile`: S5d3's reader, loaded on first use by `useLogFile.ts`, which keeps `logReader` and `open`).
  - lib `page/logTabs.ts` (`openTab`, `keepTab`, `showTab`, `sizeTab`, `closeTab`, `tabMove`, `MAX_TABS`, `MAX_BYTES`; test `logTabs.test.ts`); lib `worker/openRead.ts` (a log being written: `openReadHello` posted by `spawn.ts` to each new worker, `readOpen`, `canReadOpen`; `serveOpenRead`, `copyOpen` in `serial.worker.ts`; BL612).
  - `useLogs.ts` `kept(row)` (was `openInTab`); `FindBar.tsx` exports `FindHost`, `FilterHost`; `Terminal.tsx`'s menu offers "Log this value" only where the view's `picks` is on; `LogsView.tsx` takes `rd`, `wrap`.
  - Harness `ui-u3b.mjs` (`u3bLogs` in area logs, `u3bPhone` in area phone).
  ```

  In the S5d3 bullet, replace "`useLogFile.ts` (`useLogFile().open`, `logOpener`); `useLogs.ts` gains `openInTab`" with "`useLogFile.ts` (`useLogFile().open`; since U3b the reading is `logRead.ts`); `useLogs.ts` gains `openInTab` (since U3b `kept`)".
- **design.md**, the "Logs view" bullet: replace "and the selected log on the right (details and Open, Download, Save to folder, Delete; U3b's tabs); on a phone one pane at a time with “‹ All logs”." with "and a tabbed reader on the right (U3b): several logs open at once in the Monitor terminal's tab look, a preview tab in italics that the next press replaces; each tab's head has the name, state, “N lines · size”, Details (the facts), Keep open, Download, Save to folder and Delete, then the notes (being written with Reload, the newest lines kept) and the read's progress, then the find and filter bars and the terminal; on a phone one pane at a time with “‹ All logs”, the open logs in a picker." In "One home per control", replace the row with `| A saved log's lines, find, filters, copy, Download, Save to folder, Delete | Logs tab › the log's tab | the tree's Delete key asks; "N logs · Open Logs" under Loggers opens the tab; a file from disk (Save ▾ › Open a saved log…) still opens as a read-only Monitor tab (D467) |`.
- **ux.md**, after the Logs tab bullet: "- **The Logs view's tabs** (U3b, D460, D461): a press in the tree previews a log in one reused tab, a double-click (or Enter on the tab, Keep open, a find or a filter) keeps it; the tab list is one Tab stop (← → Home End show a tab, Delete closes it, Enter keeps it), × and a middle-click close; Ctrl+F finds and Ctrl+Shift+F filters in the shown tab, Escape closes them; Ctrl+W stays the browser's. A log being written shows its lines up to when it was opened, with Reload (D465). At most 8 tabs and 512 MB; past them the tabs shown longest ago close, said in a note (D464)." And in the U3a bullet replace "the selected log's actions are in its details; after a delete the next file is selected" with "a press shows the log in the reader (U3b); after a delete the next file shows".
- **howto.md**, "Logging": replace the Logs tab line with "- The **Logs** tab in the title bar lists the logs kept in this browser, from this visit and earlier ones, by day and logger. A click shows a log on the right in a preview tab, which the next click replaces; a double-click or **Keep open** keeps it in a tab of its own, so several logs can be read side by side. In a tab, **Ctrl+F** finds, **Ctrl+Shift+F** filters, **Ctrl+A** and **Ctrl+C** copy; **Details** shows where it is saved and its times, with **Download**, **Save to folder** and **Delete** (which asks). A log still being written shows its lines up to when it was opened; **Reload** brings the rest. On the Monitor, the Loggers section ends with a link to the tab."
- **Backlog:** add BL612 and BL613 (above) to `docs/backlog/other.md`; the index's serial-monitor counter goes to next BL614.
