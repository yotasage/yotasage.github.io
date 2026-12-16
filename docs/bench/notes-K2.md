# Instrument control, step K2: the live copy to a folder (engine)

Step K2 of [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) §3, built on branch `bench` on 2026-12-16. Engine only: no page
change, nothing sent to an instrument, no real port or folder opened. The API is in [modules.md](modules.md)
(`store.ts`) and [modules-worker.md](modules-worker.md) (`folder`, `folderSave`, `FolderView`, `worker/folder.ts`).

## What was built

- **`worker/folder.ts` `FolderCopy`** (D43, D68), reached from `tools.ts` by two `case` lines. It starts the serial
  monitor's `DiskCopy` (`lib/serial/logger/copy.ts`, unchanged, D32) on the core's clock with the folder and stops it
  without one. Every file created while a folder is set goes to it (`BenchStore.toFolder` sets the journal's `dest`):
  a part every 10 s, joined at the file's close into its D50 name (`pickTarget` adds `-2`… on a clash), the
  `.parts` folder removed.
- **Commands** (`PROTOCOL` stays 4: additive, D79): `folder { handle | null }` and `folderSave { session, id }`;
  `BenchClient.folder(handle)`, `folderSave(session, id)`.
- **State:** `Snapshot.folder: FolderView | null` (`name`, `state` `copying`/`refused`/`failed`, `error`, `since`,
  `last`, `files`, `behind`); `StoredFile` (so `FileView`) gains `toFolder`, `target`, `copied`, `saved`; busy kind
  `copy` (D78) with bytes.
- **Errors:** a refused folder (NotAllowedError or SecurityError) or another error sets the state and adds one line
  to `problems` per change of state (not one every 10 s). The copy goes on trying every 10 s; the first copy that
  works joins the files that closed meanwhile. "Reconnect folder" is the page posting the same handle again.
- **Saving:** `folderSave` writes a finished file whole: a released file of this session, or a file found on load
  (an interrupted one up to its last whole line; one a dead session was copying to this same folder is joined from
  its parts there and the rest of its journal file, under its old name). The dead session's manifest records it as
  saved with its name, so later visits list it so.
- **Shutdown:** `core.ts` awaits `tools.end()` after closing the files and before closing the store, so the files
  closed at shutdown are joined in the folder. `core.ts` grew by 122 bytes (31 387): the host's `store`/`recovered`,
  that line and `folder` in the snapshot.

## Choices made (proposed, for the owner to confirm)

1. **Files created before the folder was set stay in the browser** (as the brief says), also the open ones; they
   can be saved by hand once finished. The serial monitor moves open files to the folder; the bench does not, so a
   file is either copied from its first byte or not at all.
2. **OPFS stays the source (D49): `tidy` never prunes saved files.** The serial monitor drops a saved file's journal
   after a day; the bench keeps every file until the visitor deletes it, so the file list and Download do not
   change when a folder is used (`prune(…, Infinity)`).
3. **Another folder:** the files not yet whole in the old folder have their parts there removed and start again from
   their first byte in the new one, under a name free there. **No folder:** those files stay in the browser only and
   their parts are removed, so the old folder holds only whole files. Files already joined stay where they are.
4. **The same folder** is recognised by `isSameEntry` (the same object in the tests), so a reconnect resets nothing.
5. **A routine part every 10 s is no wait** (no `copy` busy, no state churn); a catch-up in several parts, a join of
   several parts or 8 MiB chunks, and every save (begun before the first byte) are. A single write that is the whole
   job cannot be counted inside, so it shows no progress.
6. **Saving a file again** writes another copy (`-2`…) and `target` names the newest.
7. **No events-file lines for the folder** (set, refused, saves): left for BL515 with Delete during a join.

## Tests (`lib/bench/worker/folder.test.ts`, 4)

- A 25-minute run of the four simulated instruments with the folder set before connecting: each data file gets
  exactly one more part every 10 s for all 150 ticks, the parts are the OPFS file's first bytes, `behind` stays under
  20 kB and no `copy` wait appears; at stop the four files are joined into `HMC8012_<serial>_1.CSV` /
  `HMC8042_<serial>_1.CSV` byte-equal to the OPFS files, `saved`, `copied` = `size`; Download gives the same bytes;
  the run's events file and the one the shutdown writes are joined too; a new worker lists all six as saved; no
  `.parts` folder is left.
- A folder whose permission goes (every call and write throws NotAllowedError; writes take 40 ms on the fake clock):
  state `refused`, one problem line, OPFS goes on; a file stopped meanwhile waits; when the permission returns the
  next tick catches the open file up in one part and joins the stopped one (a `copy` wait with bytes is seen);
  refused again with everything stopped, a second problem line, then the same folder posted again joins the rest;
  every file byte-equal, no parts left.
- Files made before the folder (events file, M1) stay out of it; `folderSave` refuses without a folder, for an open
  file (both texts) and an unknown id; another folder removes the old parts and restarts M2/S1 from their first byte;
  M1 saved by hand once stopped (byte-equal; again gives `_1-2.CSV`); no folder: M2/S1 stay in the browser
  (`copied` 0), a new file too, nothing more joined; Download unchanged.
- A tab that dies while copying to a folder: the next worker lists the interrupted file with `toFolder`, `target`
  and `copied`; saved to the same folder it is joined from its parts plus the rest of its journal file (equal to its
  Download), the parts folder gone; the events file (made before the folder) saved whole; both `saved` and `ready`;
  two days later both are still listed as saved with their names (not pruned) and Download still works.

## Results

- Bench unit tests: 162 of 162 on Node 26.8.1 and on Node 22.24.0 (158 before). The serial monitor's logger tests
  pass 83 of 83 (no serial file changed).
- `npm run typecheck` passes; `npm run check:repo` 9 of 9; `npm run build:export` passes (71 routes). The browser
  harness was not run (K4/K5 do).

## For K4 (the page)

- **Picker:** `showDirectoryPicker({ id: 'bench-logs', mode: 'readwrite' })` on a click; keep the handle in IndexedDB
  `yotasage_bench_v1` (the page's own ~100 lines after `lib/serial/page/folder.ts`); on load post it with
  `client.folder(handle)` only when `queryPermission({ mode: 'readwrite' })` is `granted`, else show "Reconnect
  folder". Hide everything where `canPickFolder()` (`lib/serial/logger/download.ts`) is false. Default: no folder.
- **Commands:** `client.folder(handle)` (set, change, or the same handle again = reconnect, after
  `requestPermission` on a click), `client.folder(null)` (stop copying), `client.folderSave(session, id)`.
- **State:** `Snapshot.folder` (null: none): show its `name`; `refused` → the "Reconnect folder" bar; `failed` →
  `error` and Reconnect; `files`/`behind` for "N files, X kB to copy"; `last` for "copied 4 s ago". Per file:
  `toFolder` (going to the folder), `target`, `copied`/`size` while written, `saved` ("in the folder as …"); offer
  "Save to folder" for `ready`/`interrupted` files not `saved` while a folder is set.
- **Waits:** busy `copy`, `key` = the file's id (`FileView.id`; a recovered file may share an id with one of this
  session), `done`/`total` bytes; show after 150 ms with time left.
- **Errors (English, as every worker message):** "No folder is set: pick one first.", "<name> is still being written:
  stop its log first.", "<name> is being copied: it is joined in the folder when its log stops.", "No such file.",
  "<target> could not be saved to the folder: …"; in `problems`: "The folder "<name>" can no longer be written (the
  browser took its permission away). …" and "Copying to the folder "<name>" failed: … ".
- The honest note should say the folder copy is checked on an in-memory file system only until K5's harness runs.
