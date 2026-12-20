# Notes of step G10: folder copy, quota guard, index file (2026-12-19)

Step G10 of [plan.md](plan.md) ("Keeping faults on long runs"; the owner's brief in [retention.md](retention.md)).
Branch `debug-log`.

## What changed

- **Folder copy** (`lib/bench/worker/debugfolder.ts`, `DebugFolderCopy`, owned by `FolderCopy.debugCopy`, wired in
  `tools.ts`). The compression table's folder cell of debug logs is a choice now: Not copied (default, as before),
  Plain, Compressed (.gz) (`compressPolicy.ts`: `DEBUG_FOLDER_MODES` `none`/`parts`/`gz`, `folderModes(k)`,
  `copiesToFolder`; own words, so a table stored before G10, which said `plain` for debug logs, still means not copied).
  Each **closed** part and ended capture of this worker's sessions goes to `<picked>/<session folder>/<same name>[.gz]`,
  never the part being written; through a writable, then read back (size, and a compressed one unpacked to the same
  hash). A part kept `.gz` in the browser is copied as its own bytes; with `gz` and the browser compressing, a plain
  part waits up to 2 min (`PACK_WAIT_MS`) for that compress (not at the worker's end). While copied, the log's parts
  roll every 10 min (`ROLL_MS`), else the events' 50 MB parts would arrive only at Stop. The folder keeps parts the
  browser's cap later removes. Failures: one problem line, retried 10 s later (`RETRY_MS`). The Files rows show it
  (`toFolder`, `target` = the session folder, `copied`, `saved` once every part is there) through
  `BenchDebug.folderState`.
- **Quota guard** (`debugquota.ts`, `QuotaGuard`, one per start). `estimate()` at start and every 5 min: the three caps
  together within **a quarter** (`QUOTA_SHARE`) of (free quota + what the debug log holds), scaled by one factor, each
  ≥ 256 kB; the events' cap never below what they hold plus a part (the guard drops no events); back to the asked caps
  with room. Why a quarter: three quarters of what is free stay for the measurement logs (a few MB/h) while the debug
  log, 1.7 GB by default, shrinks with the disk; Chromium's quota may count space the disk lacks. A change is a
  `quota action=caps` line. On a `QuotaExceededError` in any debug write or create (`OpfsParts`): the trace's cap
  halved and its oldest parts removed now (`PartsSink.shrink`), else the captures' cap halved (the engine's own budget
  evicts), never the events; the write is tried once more. Lines `quota action=dropped-trace|dropped-captures|full`
  with `why`. A capture's own write never waits for the eviction (it runs inside the engine).
- **Index file** (`debugindex.ts`): `<session>_index.json` per session folder, format in the file's head comment
  (JSON v1: session, folder, written, started, ended, `whole`, `stopped`, `traceEnded`, `events`/`trace` as G5's
  `PartInfo` of closed parts, `captures` as `{stem, file, plain, stored}`). Written whole through a writable when a
  part closes, is compressed or removed, a capture ends or goes, a file of the session is deleted, and at stop
  (`IndexWriter`, one write at a time per folder). `readFound` (moved here with `DebugFile`, `debugFile`) lists names
  only and opens a part only when the index lacks it in that state (`settlePair` on a pair), plus the last part's tail
  unless the index is whole and has that part; a missing, damaged or stale index is rebuilt and written again
  (rebuilt entries have no first/last time).
- `PartsSink` (`lib/debuglog/sink.ts`): `setCap`, `shrink`, `closed(p)`, option `changed(p, 'closed'|'removed')`;
  `capBytes`/`partBytes` are getters (the part size follows the cap unless asked); the cap's removals take parts off
  the list before awaiting their deletes.

## For G8 / the capture engine (no change made to capture*.ts)

- The guard sets `CaptureEngine.capBytes` and starts the eviction by telling a kept capture's `stored` again
  (`evictNow` in debugquota.ts). Cleaner: a public `CaptureEngine.setCap(bytes)` that sets the cap and evicts now; the
  guard would call it instead. Eviction never drops the first capture of a kind and source, so on a full disk those stay.

## Tests and checks

- New `lib/bench/worker/debugretain.test.ts` (8, worker rig): caps within the share of a 40 MB fake quota and back
  with room (lines, no timer after stop); a full disk (a stand-in `debug/` folder throwing `QuotaExceededError` past a
  limit): trace first, then captures (the first kept), no events part removed, no events write failed, quota lines with
  why, the stop line after; folder copy `gz` and `parts`: only closed parts mid-run, every part and the capture byte
  for byte after Stop, `.gz` copied as the browser's own bytes, Files rows saved; `gz` at the worker's end; `none`
  copies nothing; the index while running and at stop, a load opening **0** parts, a stale part read alone (and 0 the
  next load), a missing index reading every part and rewritten; after a crash only the two last parts read, listed
  interrupted, the index rebuilt, then 0.
- Changed: `settings.test.ts` (debug's folder cell), `compress.test.ts` (the index file in the folder);
  `scripts/harness/bench/ui/check-c9-gz.mjs` and `checks-3.md` (fl15: 11 controls; fl17: debug default `none`).
- Node 22: `lib/bench/worker/*`, `lib/debuglog/*`, `settings.test.ts`: 213 of 213. All of `lib/bench` and
  `lib/debuglog`: 434 of 436, the 2 failures timing budgets of `log/gzip.test.ts` and `log/live.test.ts` (untouched).
  `npm run typecheck`, `npm run check:repo` (10) pass, `npm run build:export` passes (71 routes). `npm run verify` on
  Node 22 stops at `npm test`: 2489 of 2506 pass, 3 skipped, 14 fail, none in G10's code: timing budgets (bench
  gzip/live, captureBudget's slice mean, INL levels, plotter export/sliced/spec/worker, serial logger and core) and
  three that fail alone on files this step does not touch (plotter ticks F52, serial captureMigrate, colorRules).
- Browser harness on the static export (served on 3072): `--g3` 17 of 17, `--c9` 20 of 20 (fl15, fl17 with the
  debug folder cell), `--k4` 11 of 11. No browser check of the debug copy itself yet (BL589).

## For the coordinator to merge

- **modules.md**, bench worker table: add rows
  - `debugindex.ts` | `DebugFile`, `debugFile`, `readFound`, `DebugIndex`, `parseIndex`, `writeIndex`, `indexOf`, `IndexWriter`, `INDEX_SUFFIX`, `PART_RE`, `ID_PREFIX`, `TRACE_SUFFIX` | G10: the session folder's index file `<session>_index.json` (format in its head), written by `IndexWriter` as parts close or go, captures end or go, and at stop; `readFound` takes parts from it and opens only what it lacks (rebuilt when missing or stale).
  - `debugquota.ts` | `QuotaGuard`, `capsWithin`, `QUOTA_SHARE` (0.25), `QUOTA_CHECK_MS`, `QUOTA_MIN_CAP` | G10: caps within a quarter of free quota + held; on QuotaExceededError the trace, then captures, never events; `quota` lines.
  - `debugfolder.ts` | `DebugFolderCopy`, `DebugCopyItem`, `PACK_WAIT_MS`, `ROLL_MS`, `RETRY_MS` | G10: closed parts and captures copied to `<picked>/<session folder>/`, plain or `.gz` as the debug folder cell says, read back.
  - In the `debuglog.ts` row add: "G10: `OpfsParts` asks the quota guard on a full disk; `index` (`IndexWriter`), `guard`, `folderState`, `copyItems()`, `opfsDir()`; `readFound` and `DebugFile` moved to debugindex.ts." In the `sink.ts` row: "G10: `setCap`, `shrink`, `closed`, option `changed`." In `folder.ts`: "`debugCopy`". In `log/compressPolicy.ts`: "G10: `DEBUG_FOLDER_MODES`, `folderModes`, `copiesToFolder`; debug's folder default `none`." Line 119's "Debug files never go to the live-copy folder" becomes "Debug files go to the folder only as their folder cell says (debugfolder.ts)".
- **plan.md** G10 row: "**Done 2026-12-19** ([notes-G10.md](notes-G10.md)): debug folder cell Not copied / Plain / Compressed (.gz), closed parts and captures copied to `<picked>/<session folder>/`, read back byte for byte; caps within a quarter of free quota + held, on a full disk the trace then captures, never the events (`quota` lines); `<session>_index.json` so a load opens no part (rebuilt when missing or stale)."
- **Backlog** BL588: the measurement logs' own `QuotaExceededError` (BenchStore's writes) could ask the debug log's guard to free its trace and captures; today only the debug log's writes and the estimate share protect them.
  BL589: the page's words for G10 (G9): the `quota` lines and the shrunk caps in the chip's panel, the folder cell's meaning in howto.md, a browser check of the debug folder copy (fl-style, OPFS stand-in folder), and the folder copy's own index file.
