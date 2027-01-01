# Step L6: the saved logs and the storage manager, per tool (2027-01-01)

Built on `logging-engine` from `44bb0f53`. The page logic of the saved logs (their list, the tree, the offer after a crash, the picked folder) and the
tool's entry in the site's storage manager moved from `lib/serial/page/` to [`lib/logging/page/`](../logging/modules.md#its-saved-logs). A second tool with a
folder of its own can now list, keep, recover, clear and copy its logs, and appear in the storage manager. The serial monitor looks and works as before.
With this step the engine move is done, but for L4 (value frames) and L8b (the journal for the remote link), which wait.

## How a tool's storage fits together

A tool has one `LogRoot`: its folder in the browser's private storage, the prefix of its locks, its database and its folder picker's id. Everything that names storage
takes it, and there is no default.

| What | Who uses it |
| --- | --- |
| `scanRoot(root, own, pruned)` in `recover.ts` | The page's look at its own folder: what earlier visits left, which sessions another tab holds. The first look tidies |
| `loadFolder(root)`, `saveFolder(root, …)`, `pickFolder(root)` | The folder the visitor picked |
| `setKeptHook(root, …)`, `keptHook(root)` | What the tool's open page adds to "Clear logs" |
| `keptStore({ root, id, title, keysTitle, keyPrefix, keyMeaning })` | The tool's entry in the storage manager. The serial monitor's is the 20 lines of `lib/serial/page/logStore.ts`; `lib/ui/storageExtras.ts` has the list |

Nothing on visitors' devices has a new name, and `oldData.test.ts` is as it was.

**What moved:** `logs.ts`, `logTree.ts`, `keptLogs.ts`, `keptHook.ts`, `recoverOffer.ts`, `folder.ts`, `keptStore.ts`, with `logs.test.ts`, `logTree.test.ts` and
`keptLogs.test.ts` (imports only). The two tests of the recovery offer were cut out of `sessionApply.test.ts`, unchanged, into `recoverOffer.test.ts`. `root.test.ts` takes
its stand-in for the browser from the new `fakebrowser.ts`, where it grew a database and a folder picker; its checks are the same.

## Decisions (the Log hub's numbers)

- **D149.** The look at a tool's folder is one function, `scanRoot`, and not five calls in the page, as it was in `useLogs.ts`. The danger is a folder tidied with another tool's lock
  prefix: then live sessions look dead. Folder and prefix now come from the same `LogRoot`, and the tests try the very code the page runs. `own` is a function, asked
  after the locks: this tab's session may begin while the locks are asked for, and an answer from before would leave it out of both (a first version had this fault; no check in
  a browser saw it, a unit test does now).
- **D150.** `localStorage` keys stay with the tool: `serial.recoverSeen` is in `useSession.ts` now.
- **D151.** The default prefix of `heldSessions()`, `sessionLock()` and `Journal.start()` stays, as Instrument control relies on it (its locks must keep the serial monitor's prefix). No
  code of this step uses it, and [the map's rule 2](../logging/modules.md#rules) says that a new tool never does.
- **D152.** In the storage manager a tool brings its title, the heading over its settings and what each setting keeps; the other sentences are shared, under the keys they
  had (`serialFilesStore.store.*`). They say "logger", "logs" and "folder" and name no tool.
- **D153.** The hook of a page (`keptHook`) is kept per folder. There was one for the whole site: the second tool's would have taken the first one's place, and
  "Clear logs" of one tool would have asked, and emptied, the other.

## Results

| | Before | After |
| --- | --- | --- |
| Unit tests | 3,156, 3 skipped, 0 failed | 3,165 (9 new), 3 skipped, 0 failed (Node 22: 4 skipped); `verify` passed |
| First load (B-JS) | 116.4 kB in 5 files | 116.3 kB in 5 files |
| First load of the other 71 pages | | The same: 1 or 2 bytes differ, from the files' names |
| What the storage manager loads when it opens | 9.5 kB | 9.6 kB |
| `npm run check` | 184 rows | 185 rows: 182 PASS, 0 FAIL, 3 SKIP (the one more came with BL854) |
| `npm run ui` | 466 rows | 470 rows (4 new): one full run: 467 PASS, 3 FAIL (below) |
| `check:pages`, the home page, the serial monitor and Instrument control | | 26 passed, 0 failed |

- **Styles:** `cssorder.mjs`: no two stylesheets of any page load in another order.
- **Two tools side by side, unit tests** (`twoRoots.test.ts`, 8): the serial monitor's folder, one with its lock prefix (as Instrument control) and one with everything of its own, each with a closed
  tab's logs and three live sessions. Looking, pruning, counting, clearing, offering and the kept folder of one leave the files of the others byte for byte, and no live session is touched.
  `storageExtras.test.ts` does it with the stores the site loads and logs written by Instrument control's own code.
- **In Edge** (4 rows, area `files`): the serial monitor and Instrument control open in two tabs, beside planted logs of closed tabs, two of them under the same session name. The home page, the serial
  monitor and Instrument control show the same size, that of `serial/` alone. "Clear logs" on the home page takes the closed tab's logs and keeps the live tab's; on the serial monitor also its own. The
  files of `bench/` and of a third folder have the same SHA-256 before and after, also when the serial monitor is opened again.
- **Old and new version side by side** (by hand, both builds on one address): a tab of the build before the step writes a log, one of the new build opens beside it, and the other way round. Each sees the
  other's session as live, lists none of its logs, and "Clear logs" is refused with the logger's name. Once the first tab is closed, its log is found and offered by the other.
- **Faults put in, one at a time,** each caught by a unit test: the serial folder for every root; the locks asked for without the root's prefix, in the store and in the look; the prefix dropped, in the
  store and in the journal; a prune and a clear that forget live sessions; a prune at every look; this tab's session asked for too early; one hook, one database, one picker id for all; the store on
  Instrument control's folder; the store made twice. And one in the page, a wrong prefix in `useLogs.ts`: caught in Edge by the row of BL841. The first version of the test missed the prune that
  forgets live sessions; it has a session without logs now, which is what such a prune takes.

**The rows that failed,** each once in the full run (load of the PC 3 to 59 %, mostly under 30) and passed alone right after:

- *The terminal's latency at full speed:* 20.5 ms of 20; 18.6 alone (BL776).
- *"?" in Type in terminal* (`keys`): the check waits 300 ms for a count that takes up to 315 ms. Measured 40 times each: 29 over 300 ms in the build before the step and 29 in this one (now BL863).
- *A logger that meets a line that runs away* (`values`): the search was over after 1.74 s, just before the page would have said that the engine stands still; it takes 1.7 to 2.0 s (now BL864).

## For the hub's page (plan step 3)

**Ready to use.** Everything above with a `LogRoot` of the hub's own (`fileIds: true`, a lock prefix no other begins with). One small file like `logStore.ts` and one line in
`storageExtras.ts` put it in the storage manager. `logRows` and `logTree` give the list, `offerRows`, `lateRows` and `offerKind` the offers. The engine, the loggers and the
captures came with the steps before.

**What it must make itself, or move first:**

- **`components/Serial/useLogs.ts`** (17.5 kB) is what ties these together on a page: the folder's state and its permission, handing it to the worker, the downloads in Firefox, the waits, Download, Save to
  the folder, Delete, and the hook. Nothing in it is about ports. It needs a client with `session`, `storage`, `setFolder`, `entryDone`, `forgetEntry` and the event `storage` (`SerialClient` has these; a `LogClient`
  has the calls and tells the news, and the tool's own client keeps the session and why there is no storage), a registry of waits, a `LogRoot` in `SERIAL_ROOT`'s place, and a name for its harness handle (`__serialLogs`). Move it whole rather than copy it: it deletes files.
- **The offer on load** is some 45 lines in `useSession.ts` ("Recovery on load"): the further looks while another tab holds a session, which were hard to get right (BL841), the files finished in the
  folder by themselves, each log offered once. Cut them out as a hook that takes what `useLogs` gives and the tool's `localStorage` key.
- `lib/serial/page/logPick.ts` (several logs selected at once) knows nothing serial and can move as it is. `LogsView.tsx`, `LogDetails.tsx` and `LogSelection.tsx` show the list with the serial monitor's
  words and styles; `LogTabs.tsx` and `logViewer.ts` open a log in its terminal and stay.
- A page must set its hook (`setKeptHook(root, …)`) while it is open, and take it away when it closes. Without it "Clear logs" keeps the open tab's own logs, as another tab's.
- The check of Edge in `ui-l6.mjs` expects one entry in the storage manager; the hub's makes it two.

## Found on the way, not changed

- BL861: a tab that opens has its folder some milliseconds before its lock, so another tab that clears right then could take the folder for a dead session's. Seen in the code, never seen to happen.
- BL862: Instrument control has no entry in the storage manager, and its `folder.ts` is a copy of the shared one.

## Not checked

`npm run perf`, `soak`, `background`, the real board, `npm run test:timing`, Safari; Firefox only where the area `logs` takes the folder picker away.

## After the step (coordinator, 2027-01-01)

"Clear logs" took every session for dead when the browser failed to say which are live (also before L6). It now clears nothing then and says
why; `twoRoots.test.ts` holds it.

**The release checks on `8f6ec0d9`** (L5, L10, BL854 and L6 together):

- Unit tests 3,166 (3 skipped, 0 failed; Node 22: 4 skipped). First load 116.3 kB. Every page of the site: 590 of 590. Speed tests 27 of 27. Instrument
  control: the known BL840, and all over serial. `npm run check`: 185 rows, 181 PASS, 1 FAIL, 3 SKIP; the failure is the harness's 4× calibration (BL844).
- `npm run ui`: 470 rows, 464 PASS, 6 FAIL, all time limits in the areas files, find, values and wrap, while another program took the processor from about
  20 to 100 %. They could not be run again: the PC was not quiet for the next two hours. The same six passed in the run on `90523f68` above, and
  between the two only "Clear logs" changed.
