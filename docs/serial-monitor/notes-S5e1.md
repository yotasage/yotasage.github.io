# Serial monitor: notes from S5e1 (folder, Logs, Firefox's downloads, 2026-12-09)

What S5e2 and S5d need. Decisions D180–D191 (below, for decisions-build-2.md).

## What changed

- **Engine.** `Journal.destOf` gives a new file its logger's destination (the worker's per-logger map; `adding` covers
  a logger whose file opens inside `LoggerSet.add`); `Journal.entry(id)`, `Journal.forget(entry)` (a closed, released
  file and its journal file). Protocol: `logger add` carries `dest`; new commands `loggerDest {key, dest}` (the open
  file follows unless it has parts in the folder, D180) and `entry {op: 'done' | 'forget', id, target}`. `core.folder`
  no longer turns every open file into a folder file once per-logger destinations are given (S4b's callers without
  them keep the old behaviour). Client: `addLogger(spec, dest)`, `loggerDest`, `entryDone`, `forgetEntry`; a restarted
  worker gets each logger's destination again.
- **Page logic (framework-free).** `lib/serial/page/loggers.ts`: `LoggerDest = 'browser' | 'folder' | 'download'`,
  `LOGGER_DESTS`, `effectiveDest` (a folder logger where no folder can be picked downloads), `readLoggers` keeps the
  destination, `Placed.dest`, `planLoggers(…, destOf)` with a `dest` op (never a new file). `lib/serial/page/logs.ts`:
  `liveStatus`, `logRows` (this visit's files and earlier ones, newest first), `rowActions`, `unsavedLines`.
  `lib/serial/page/folder.ts`: the handle in IndexedDB (`yotasage_serial_v1` / `handles` / `folder`),
  `folderPermission` (query, or request inside a click), `pickFolder` (why not: cancel, gesture, error).
- **Page.** `useLogs.ts` (called by `useLoggers`, exposed as `lo.logs`): folder state (`none`, `ready`, `ask`),
  posting the handle to the worker while granted, the copy's part and join progress as waits, Firefox's automatic
  downloads on `released`, a lost permission (`NotAllowedError` in `copyError`) back to `ask`, the Logs list (scan with
  `prune` once per load, Download, Save to folder, Delete), `window.__serialLogs` (`api`, `live()`, `useFolder(h)` for
  an OPFS stand-in). `LogsPanel.tsx`: the Logs section folded under Loggers (open state `serial.logsOpen`), the folder
  line, the rows and the delete question. `LogsFolder.tsx`: the editor's Saves to (`DestSection`, radio choices so the
  picker gets the click), `ReconnectBar`, the toolbar's `FolderAsk` (in `RecordTools`, every width), `NoteText`,
  `RemoveQuestion` (deleting a logger with lines kept only in this browser). `useLoggers`: `setDest` (one undo entry),
  `remove(id, force)` with `asking`/`cancelRemove`, the draft takes an undone destination. `LoggersPanel.tsx` renders
  Logs and the question after the Loggers section; the file line's title says where it saves. `SerialWait.tsx` words
  the `logs.*` waits. Styles `styles/SerialLogs.module.css`; words `lib/ui/i18n/serialLogs.ts` (EN, NB), registered in
  `lib/ui/i18nRegister/serial.ts` and `lib/ui/translations.ts`; `serialLoggers.ed.destLater` and
  `serialLoggers.dest.browser` removed.
- **Tests.** `lib/serial/worker/dest.test.ts` (per-logger destinations through SerialCore on fakefs, a change on an
  open file, only folder files copied, a file with parts ends in the folder, done and forget), `lib/serial/page/logs.test.ts`,
  a destination test in `page/loggers.test.ts`. Harness areas `logs` (`ui-logs.mjs`, headless) and `folder`
  (`ui-folder.mjs`, Edge by path with storage.mjs's now exported `launch`, `dialog`, `close`, `DISK`, `MARKER`);
  `openArea` takes an `init` script; ui-loggers' delete row answers the new question.

## Measured (`UI_ONLY=folder,logs npm run ui`, Edge 158; folder by path, headed; 23 rows PASS)

| Row | Result |
|---|---|
| The real folder `E:\…\.local\serial-disk-test` picked from "In a folder…" | native dialog filled by Win32 messages, Edge's sheet "Allow" pressed by UI Automation |
| A part within the 10 s copy | `record-….parts/000001.txt` at once (the copy starts with a part) |
| Joined at stop = journal | 932 B equal byte for byte, 1 part before the stop, joined 243 ms after Stop, no parts folder left (other runs 813, 1170, 1289 B, all equal) |
| Edge closed and started again, same profile | one bar, the toolbar button, state `ask`, the logger running with 1 file waiting; one click on Reconnect folder and "Allow this time": ready, a part of the waiting file at once |
| A reload after Reconnect | no question (permission kept for the browser session) |
| The next file after the restart | 1513 B equal to its journal, joined 233 ms after Stop |
| Delete a logger with 3 unsaved lines | asks; Keep it keeps it; Delete logger deletes; Undo brings it back |
| Logs: this visit's closed files, Download, Delete | status, size, time shown; the download 456 B equal to the journal file; Delete asks ("cannot be undone") and removes the row and the OPFS file |
| A reload | the earlier visit's file listed as "earlier visit" |
| Firefox (picker hidden) | browser / downloads with §1.4's words; undo and redo of the destination reach the worker, the open file goes on; 3 downloads (at the Apply, at rotation at ~1 KB, at stop) 99, 932, 218 B each equal to its journal; Logs shows all as downloaded |
| Contrast of Logs | worst 7.58 Light, 7.24 Dark, 19.26 High Contrast |
| 390 px | Record runs, scroll width 390 px |

Found on the way: **after a restart Edge 158 offers "Allow this time", "Allow on every visit" and "Don't allow"** for
`requestPermission()` on a folder kept in IndexedDB (research-storage-view §1.3 recorded only "Allow" and "Don't
Allow"; that run was a fresh profile's first visit). "Allow on every visit" would stop the question at later restarts
(not tried; the harness presses "Allow this time"). Edge also holds the prompt back while its window is not in front:
the harness brings the restarted window forward (`folder-dialog.ps1 -mode front`). Two files closed in the same second
share a D10 name (an Apply restarts the logger): the folder copy numbers the second (`-2`), a download gets the
browser's own number. A restart with a folder logger on leaves the earlier session's file interrupted with its
`.parts` folder in the folder (S5e2's recovery).

## For S5e2 and S5d

- **Recovery (S5e2):** `lo.logs.rows` already lists earlier visits' files with status `interrupted` and `unsaved`, and
  `lo.logs.save(row)` is "save what was kept" (saveKept, then `settle(…, 'done')`); S5e2's offer on load can call it
  and `download(row)`, and should rescan (`lo.logs.scan()`) after settling. A restart with a folder logger on leaves
  the earlier session's open file interrupted, with a `.parts` folder in the folder (seen in area `folder`).
- **Session file (S5e2):** `LoggerEntry.dest` is kept; the folder handle cannot go in a file, so a session file opened
  elsewhere makes folder loggers wait for "Choose folder…" (their lines wait in this browser).
- **Phone (S5d):** the Logs section lives in the left column, hidden below 768 px like Loggers; the toolbar's
  "Reconnect folder" works at every width. S5d's sheet for the left column should host Logs too.
- **Storage size (S5d, D19):** `lo.logs.rows` sizes give the browser's share; a "clear" can use `remove` per row.
- Not done: "browser and one file" (ux.md) — one folder covers it (D183).

## For the coordinator to merge

### modules.md (the page part, after S5c2's line)

- S5e1, storage: `useLogs.ts` (the folder kept in IndexedDB and posted to the worker while granted, Reconnect, the
  copy's waits, Firefox's downloads, the Logs list, `window.__serialLogs`; D180–D191; used by `useLoggers` as
  `lo.logs`); `LogsPanel.tsx` (Logs folded under Loggers: folder line, rows, Download, Save to folder, Delete with its
  question, `timeText`); `LogsFolder.tsx` (`DestSection` for the editor's Saves to, `ReconnectBar`, `FolderAsk` on the
  toolbar, `NoteText`, `RemoveQuestion`); `styles/SerialLogs.module.css`; `lib/ui/i18n/serialLogs.ts`. lib:
  `page/folder.ts` (`loadFolder`, `saveFolder`, `folderPermission`, `pickFolder`, `FOLDER_DB`), `page/logs.ts`
  (`LogRow`, `LogStatus`, `liveStatus`, `logRows`, `rowActions`, `unsavedLines`); `page/loggers.ts` gains `LoggerDest`
  with folder and download, `LOGGER_DESTS`, `effectiveDest`, `Placed.dest`, the plan's `dest` op. Engine:
  `Journal.destOf`, `entry`, `forget`; protocol `logger add … dest`, `loggerDest`, `entry`; `SerialClient.addLogger(spec,
  dest)`, `loggerDest`, `entryDone`, `forgetEntry`. Tests `worker/dest.test.ts`, `page/logs.test.ts`. Harness
  `ui-logs.mjs` (area `logs`), `ui-folder.mjs` (area `folder`, Edge by path; storage.mjs exports `launch`, `dialog`,
  `close`, `DISK`, `MARKER`; folder-dialog.ps1 gains mode `front` and lists the buttons it saw on NO_BUTTON).

### decisions-build-2.md

| D180 | **Saves to per logger, at once:** the destination is changed in the editor and applied at once as its own undo entry (as the colour, D163), never a new file; the worker's `loggerDest` moves the open file too, unless it already has parts in the folder (then it is finished there, so no parts folder is left behind) | Chosen 2026-12-09 (S5e1) | One home per control; a new file per change would scatter a run over files |
| D181 | **One folder for the page:** every folder logger copies into the one picked folder, its handle kept in IndexedDB (`yotasage_serial_v1`, store `handles`, key `folder`); the page posts it to the worker only while its permission is granted; "Stop using" forgets it and folder loggers' lines wait in the browser | Chosen 2026-12-09 (S5e1) | D10, D19; several loggers and rotation share the folder |
| D182 | **Reconnect folder asks once:** while the kept folder's permission is `prompt` and a logger saves to the folder, one bar in the Logs section (and the same button on the toolbar, reachable at every width, and in the editor) offers "Reconnect folder"; one click calls `requestPermission()`, then the handle is posted again and the copy catches up (`DiskCopy.resume`); a refusal says so and offers another folder. A copy that fails with NotAllowedError turns the state back to `ask` | Chosen 2026-12-09 (S5e1) | D10; Edge asks again after each restart (research-storage-view §1.3) |
| D183 | **The choices:** with a folder picker, "In this browser" and "In the folder …" ("In a folder…" opens the picker); without one (Firefox), "In this browser" and "In this browser and downloads", with research-storage-view §1.4's words. A kept `folder` entry downloads where there is no picker (`effectiveDest`) and stays `folder` in the kept setup. ux.md's "browser and one file" is left out: one folder covers it | Chosen 2026-12-09 (S5e1) | ux.md "Saves to", D12 |
| D184 | **The system-folder refusal in words:** Edge's "Can't open this folder" sheet rejects the picker with AbortError, the same as Cancel, so the words ("Browsers do not allow system folders …; choose a folder of your own, such as one in Documents") stand under the button before a pick and after any pick that gave no folder | Chosen 2026-12-09 (S5e1) | The page cannot tell the two apart (research-storage-view §1.2) |
| D185 | **Deleting a logger asks** only when its lines are kept only in this browser (destination browser, records written): "Its n lines are saved only in this browser. They stay in Logs …; Undo brings the logger back", Keep it / Delete logger. A folder or download logger's file closes and is saved, so it goes without the question | Chosen 2026-12-09 (S5e1) | ux.md; S5c2 left the question open |
| D186 | **Logs:** this visit's files from the storage events and earlier visits' from `scanLogs` (sessions whose lock is held by another tab left out), newest first, each with its status (writing, in this browser, saved to the folder, downloaded, waiting for the folder, cut off, not in the folder yet), size and times; Download (the journal file up to its last whole record), Save to folder (`saveKept`, then `entryDone` or `settle(…, 'done')`), Delete with a confirmation (an open file cannot be deleted); `prune` once per load at the first look | Chosen 2026-12-09 (S5e1) | D7, S3b's recover.ts |
| D187 | **Where Logs sits:** a section folded under Loggers in the left column (design.md), folded at first, its open state kept in `serial.logsOpen`; the Reconnect bar shows above it even when folded | Chosen 2026-12-09 (S5e1) | design.md "The shell" |
| D188 | **Firefox's downloads:** when a download logger's file is released (rotation, stop, an edit that restarts the logger) the page downloads it from its journal and tells the worker it is done (`entry done`); Logs shows it as downloaded | Chosen 2026-12-09 (S5e1) | D12, research-storage-view §1.4 |
| D189 | **A Download from Logs does not mark a file done:** it stays "In this browser" (and is not pruned after a day); Save to folder does mark it | Chosen 2026-12-09 (S5e1) | A download may be a look, not the keeping copy |
| D190 | **The waits of storage:** the copy's parts and the join (bytes done of bytes, from the worker's progress), Save to folder, a download's preparation and the look for logs are `logs.*` waits on the status line (shown past 150 ms as every wait) | Chosen 2026-12-09 (S5e1) | Every wait is shown |
| D191 | **A logger's destination at add:** the worker reads the destination given with `add` while the logger is added (`adding`), so a logger that starts at once opens its first file with it | Chosen 2026-12-09 (S5e1) | The file opens inside `LoggerSet.add`, before the logger's id is known |

### plan.md

| S5e1 | Page: folder picker and permissions (Reconnect folder), Saves to per logger, Logs (download, save, delete), Firefox's downloads, the delete question (D180–D191) | **Done** 2026-12-09 ([notes-S5e1.md](notes-S5e1.md)) |
