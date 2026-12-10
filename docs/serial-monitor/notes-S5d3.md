# Serial monitor: notes from S5d3 (settings in a link, the storage manager, open a saved log, 2026-12-09)

The third part of milestones.md §S5d (S5d1: phone sheets, offline message, B-JS; S5d2: home card, OG image, howto,
status note, Norwegian). Decisions D245–D256 (below, for decisions-build-2.md).

## What changed

- **Settings in a link** (D33, D108, D245–D249). `lib/serial/page/linkApply.ts`: `linkOf(parts, shown)` (the shown
  tab's example or port profile, the loggers of that port, its macro set and view filters, every colour rule, the
  tiles of those loggers) and `sessionOfLink(setup, fallbackKey)` (a decoded link as a `Session`). `useSession.ts`:
  the trial and review of `openText` are lifted into `trialReview(seq, ap, session, problems, name)`, which both a file
  and a link go through (sessionPatterns, the trial worker, withoutRunaways, the review naming what would start and be
  sent, then `confirm`: planOpen as one undo entry); `openLink(hash)` (decodeLink's errors said with the length,
  nothing opened), `copyLink()` (Save ▾ › Copy settings link: the clipboard, else the address bar; "too long" with the
  length); a `#cfg=` hash on load or pasted later (`hashchange`) opens the review; the hash is cleared when the review
  closes (Open or Cancel) or the link cannot be read. `window.__serialSession.copyLink()` / `.openLink(hash)` for the
  harness. Unit test `page/linkApply.test.ts` (4: an example link and a profile link round-trip deep-equal through
  encode, decode, sessionOfLink, planOpen and linkOf again; a runaway goes to the trial and is left out; a setup over
  8000 characters is refused with its length).
- **Storage manager** (D19, D254–D256). `lib/ui/storageManager.ts` groups the `serial.` keys under "Serial monitor".
  `lib/ui/storageExtras.ts` (new, site-wide): stores outside localStorage, each a module loaded only when the Data tab
  opens (`EXTRA_STORES`), shown by `components/UI/StorageExtras.tsx` under the localStorage groups in
  `SettingsModal.tsx` (one added line): size, the tool's keys with their meaning (folded), notes, "Clear logs" with its
  question, the result. `lib/serial/page/keptStore.ts`: the serial store (registers its own words, so it works on
  every page): `SERIAL_KEYS` with meanings, the logs' size, the folder kept in IndexedDB, clear.
  `lib/serial/page/keptLogs.ts` (framework-free): `keptSize(root, held)`, `clearKept(root, held, hook)`;
  `lib/serial/page/keptHook.ts` (`setKeptHook`/`keptHook`, no imports, so the page's first load does not take
  recover.ts and journal.ts: importing it from keptLogs.ts had cost 3.7 kB of B-JS); `useLogs.ts` registers the page's hook (its running loggers, forgetting this tab's closed
  files through the worker, dropping its folder). Unit test `page/keptLogs.test.ts` (2, on fakefs).
- **Open a saved log** (D250–D253). `lib/serial/logfile.ts`: `LogTimes` (a line's time and the characters taken off
  it), `logKindOf`, `splitFields`, `LOG_EXTENSIONS`; test `logfile.test.ts` (5). `lib/serial/worker/fileSource.ts`:
  `FileSource` (1 MiB slices, a chunk per line with its time, `rxBytes` = bytes read, closed once read); protocol
  `SourceSpec` `{ kind: 'file', file, name, modified }`; core.ts makes it (2 lines). `components/Serial/useLogFile.ts`:
  `useLogFile(...).open(blob, name, modified)` (the tab, the wait `files.read` with its share from `rxBytes`, cancel,
  the message) and `logOpener` for Logs; `SessionUi.tsx`'s `SaveMenu` gains Copy settings link and Open a saved log…
  (`onOpenLog`, a second hidden file input); `LogsPanel.tsx` rows gain Open (`useLogs.openInTab`: what was kept);
  `types.ts` `SourceEntry.kind` gains `'file'` with `file`; `readingSettings.portKey` gives `file:<name>`;
  `lib/serial/view/time.ts` shows no time for a NaN time; `SerialWait.tsx` words `files.read`.
- **Words** `lib/ui/i18n/serialFiles.ts` (EN, NB: the link and the saved log), registered in
  `lib/ui/i18nRegister/serial.ts` and `lib/ui/translations.ts`; `lib/ui/i18n/serialFilesStore.ts` (the Data tab's
  words and the keys' meanings) is in `translations.ts` for its keys and registered by
  `lib/ui/i18nRegister/serialFilesStore.ts`, which keptStore.ts imports, so it is not in the page's first load (1.5 kB
  of B-JS). No CSS module changed (StorageExtras reuses SettingsModal.module.css with a few inline
  layout styles).
- **Harness** areas `link` (`ui-link.mjs`) and `files` (`ui-files.mjs`), registered in `ui.mjs`.

## Measured

`UI_ONLY=link,files npm run ui` (Edge headless, next start on 3050, other agents' runs beside): `link` 6 of 6 PASS;
`files` 6 of 6 PASS on the rerun (the first run had two rows of the harness's own making: only 3 CSV rows in 3 s
against a bar of 5, and the editor's draft read before React rendered it; both fixed in the script, not the page).

| Row | Result |
|---|---|
| Copy settings link (lab board, a recorded logger, a colour rule, a macro, a filter turned off) | 349 characters in the hash, the URL (395) on the clipboard |
| The link in a fresh profile | the review "Start when their port is open: record", 0 loggers and 0 placed before Open; after Open loggers, rules, macros, filters and tiles deep-equal |
| Linked again in the fresh profile | the same link (349 = 349 characters, equal strings) |
| After the import | hash "", a reload shows no review, Ctrl+Z gives 0 loggers, Ctrl+Y the opened setup |
| A link with `^(?<x>(.+)+Z)$` in a logger's capture | trial 1.19 s, named in Left out (over 1001 ms), the other logger opens and is placed, the runaway never |
| Too long | copy: 16 290 characters, "too long … 16,290 characters, at most 8,000"; a 9002-character link: said with its length, no review, hash cleared |
| The Data tab | "7 files in 2 sessions · 2.4 KB" (an earlier visit's log and this visit's running one), the `serial.` keys each with a meaning |
| Clear logs while Record writes | asks ("… cannot be undone"), then "A logger is writing: record. Stop it first, then clear."; nothing removed |
| Clear logs once stopped | "Freed 2.0 KB (4 files)": 2628 → 604 B measured (the live session's manifests stay), Logs list empty, the folder forgotten |
| A logger's CSV opened from Logs | 6 rows, every row's time against the lab tab's own line time: worst 1.3 ms, none without a time |
| 50 MB generated CSV (849 334 lines) from disk | read in 2.5–2.7 s, the wait "Reading s5d3-big.csv" sampled at 2–60 %, the last line's time exact |
| Frames while reading | 149–162 frames, p50 16.7, p99 17.1, longest 17.1 ms |
| Find "MARK" in it | "85 of 85 lines" in 121–529 ms; Log this value opens the editor on `file:s5d3-big.csv` |

Unit tests: `linkApply.test.ts` 4 of 4, `keptLogs.test.ts` 2 of 2, `logfile.test.ts` 5 of 5. `npm run verify` passes on the final code
(1034 unit tests, check:repo, build:export). Earlier runs under other agents' load failed once each in timing-guarded
tests I did not touch (`logger/history.test.ts`, the D45 stall pause; `colorRules.test.ts`'s brute force with a
stalling rule; the FFT's O3c progress and the plotter's F52); each passed alone and on the next run.

## For S6

- A logger made on a saved log's tab (Log this value, Record) does not run over its lines: the file is read before
  the logger exists and D152's history starts "with the port's next batch", which a finished file never sends. Log
  this value opens the editor with its preview over the file's lines; running it over the file needs the core to
  feed a history logger without new lines (BL candidate).
- A worker restart (D65) reopens every source with its spec: a saved log is read again into the same store (its lines
  twice). Rare (the watchdog); the tab could be reopened fresh instead.
- `sessionOfLink` names an example logger's port by the device id (`lab-board`), as the review shows it.
- `terminalView.ts` was not touched.
- **B-JS** (area `bjs`, S5d1's): 123.0 kB with S5d1's and S5d2's work in progress beside mine, over the 120 kB bar.
  My first-load share is the Save ▾ items, `useLogFile.ts`, the link code in `useSession.ts` (its modules load on
  use) and `serialFiles.ts`'s words (about 1–2 kB); the storage code and its words load only with the Data tab.

## For the coordinator to merge

### modules.md (the page part, after S5e2's line)

- S5d3, links, storage and saved logs: `useSession.ts` gains `openLink`, `copyLink`, `trialReview` (a file and a link
  share the session's checks), the `#cfg=` hash on load and on `hashchange`, cleared when the review closes;
  `SessionUi.tsx`'s `SaveMenu` gains Copy settings link and Open a saved log…; `useLogFile.ts` (`useLogFile().open`,
  `logOpener`); `useLogs.ts` gains `openInTab` and registers the storage manager's hook (`setKeptHook`);
  `LogsPanel.tsx` rows gain Open; `types.ts` `SourceEntry.kind` `'file'`; `SerialWait.tsx` `files.read`;
  `components/UI/StorageExtras.tsx` in `SettingsModal.tsx`'s Data tab; `lib/ui/storageExtras.ts` (`EXTRA_STORES`,
  `ExtraStore`, `ExtraStoreView`); `lib/ui/storageManager.ts` groups `serial.`; words `lib/ui/i18n/serialFiles.ts` and
  `serialFilesStore.ts` (registered by `i18nRegister/serialFilesStore.ts`, imported by keptStore.ts).
  lib: `page/linkApply.ts` (`linkOf`, `sessionOfLink`, `LinkShown`), `page/keptLogs.ts` (`keptSize`, `clearKept`),
  `page/keptHook.ts` (`setKeptHook`, `keptHook`, `KeptHook`), `page/keptStore.ts` (`store`, `SERIAL_KEYS`), `logfile.ts` (`LogTimes`,
  `logKindOf`, `splitFields`, `LOG_EXTENSIONS`), `worker/fileSource.ts` (`FileSource`, `FILE_SLICE`); protocol
  `SourceSpec` `file`; `readingSettings.portKey` `file:`; `view/time.ts` NaN times blank. Tests
  `page/linkApply.test.ts`, `page/keptLogs.test.ts`, `logfile.test.ts`. Harness `ui-link.mjs` (area `link`),
  `ui-files.mjs` (area `files`).

### decisions-build-2.md

| D245 | **Copy settings link** (Save ▾): the shown tab's setup: its example or port profile (with its device IDs, or for any port), the loggers of that port, its macro set and view filters, every colour rule and the tiles of those loggers; written to the clipboard (the address bar when the clipboard refuses); over 8000 characters it says "too long" with the length and suggests a session file | Chosen 2026-12-09 (S5d3) | D33, D108; a link is for one board's setup, a session file for the whole page |
| D246 | **A link goes through the session's checks:** decoded into a Session (`sessionOfLink`): the example as a source; a profile as a port profile (its id from its device IDs, `link:any` without) applied when such a port connects, never opened by the link; loggers "on" on the example's or profile's port, else the shown port at Open; then the trial worker, withoutRunaways, the review and planOpen as one undo entry "Open session settings link" | Chosen 2026-12-09 (S5d3) | notes-S5e2 "For S5d"; nothing runs before Open, a runaway never starts |
| D247 | **The hash after a link:** cleared (replaceState, the other `&` parts kept) when the review closes, Open or Cancel, or when the link cannot be read, so a reload does not ask again; a link pasted into an open page's address (`hashchange`) is read the same way | Chosen 2026-12-09 (S5d3) | A reload during the review asks again; after it, never |
| D248 | **A link that cannot be read** says why and opens nothing: too long (with its length and the limit), damaged, too large, from a newer page, or not readable in this browser | Chosen 2026-12-09 (S5d3) | link.ts's LinkError |
| D249 | **The review of a link** is the session's dialog named "settings link", without a save time | Chosen 2026-12-09 (S5d3) | One review for files and links |
| D250 | **Open a saved log:** Save ▾ › Open a saved log… (.txt, .log, .csv, .tsv, .jsonl) and Open on a closed Logs row (what was kept, up to its last whole record) open a read-only tab of their own (port key `file:<name>`, its own filters, macros and loggers); the send bar is off, since the source is closed once read | Chosen 2026-12-09 (S5d3) | milestones §S5d |
| D251 | **A saved log's times** come from each line where the file has one: the logger's text rows (`<time> <line>`; the time is taken off the line and shown in the time column), CSV with a `time` (or timestamp) column found by the header (`,`, `;` or tab), JSON lines' `"time"`, the D8 clock pair line, `since` seconds from the clock pair, Unix seconds; the page's saved terminal (`HH:MM:SS.mmm` on the file's modified day, rolling over midnight, or with the date); any line starting with ISO 8601; other lines have no time (NaN, shown blank in every time form) | Chosen 2026-12-09 (S5d3) | "times taken from the line where the file has them, else none" |
| D252 | **Reading a large log:** the worker reads the file in 1 MiB slices (never the whole file), a chunk per line with its time, yielding between slices; the page shows the wait "Reading <name>" with its share and time left from the bytes read (`rxBytes`) and can cancel it; past the scrollback the newest lines are kept and the message says so | Chosen 2026-12-09 (S5d3) | A 50 MB file must not freeze the page; every wait is shown |
| D253 | **Loggers on a saved log** (not done): Log this value opens the editor with its preview over the file's lines, but a logger does not run over a finished file (D152's history waits for the next batch); recorded for S6 | Chosen 2026-12-09 (S5d3) | The core's history feed would need a change |
| D254 | **Stores outside localStorage in the storage manager:** `lib/ui/storageExtras.ts` lists each tool's store as a module loaded only when the Data tab opens; the Data tab shows its size, the tool's keys with their meaning (folded) and a clear action that asks first and says what it freed or why nothing; the serial monitor's `serial.` keys are a group of their own | Chosen 2026-12-09 (S5d3) | D19's "hook added in S5d"; no tool's code in other pages' first load |
| D255 | **Clear logs** (the logs kept in this browser): the question gives the size and how many are saved nowhere else; refused while a logger writes in any tab (an open file in a live session's manifest, or this tab's own), naming the loggers; else every dead session's folder is removed, this tab's closed files are forgotten through its worker, another open tab's files are kept and said, and the kept folder in IndexedDB is forgotten; "Freed <size> (<n> files)" is measured on disk (before − after) | Chosen 2026-12-09 (S5d3) | D181, D186; a running log must never lose its file |
| D256 | **The size of the logs kept in this browser:** every file of OPFS `serial/` (journals, both manifest slots, the spare), an open journal locked by its worker counted by its manifest's bytes (up to a second old) | Chosen 2026-12-09 (S5d3) | Only the worker can read an open file (S3b) |

### plan.md

| S5d3 | Page: settings in a link (through the session's checks), the storage manager's serial keys and the browser's logs with size and clear, open a saved log (D245–D256) | **Done** 2026-12-09 ([notes-S5d3.md](notes-S5d3.md)) |
