# Serial monitor: notes from S3b (engine: storage, 2026-12-09)

What S4, S5c and S5e need. Files: [modules.md](modules.md) (`lib/serial/logger/`); rules D7, D47–D50.

## Where each part runs

- **Worker:** `Journal` (OPFS sync handles exist only there) and `DiskCopy` (the journal locks its open files, so
  only the worker can read them; `createWritable()` on a picked folder works in Edge's worker, measured).
- **Page:** downloads (`download.ts`, needs the document), the folder picker and `requestPermission()` (need a
  gesture), recovery on load (`recover.ts`; works in either, uses `getFile`/`createWritable` only).

## Using it

- S4, once per worker: `const journal = await Journal.start(await serialRoot(), { dest })` (takes the session's Web
  Lock), `new LoggerSet({ sink: journal })`. `journal.listen(e => …)` posts `open`, `close`, `released` (the file
  can now be read with `getFile()`) and `error` (a full disk: `entry.error`; that file stops, others go on) to the
  page with the batched updates. `journal.dispose()` when the worker ends cleanly (open files stay "open", so the next
  visit offers them).
- Folder (S5e posts the picked handle to the worker): `journal.dest = 'folder'` for new files (`setDest(entry, d)`
  for one), `const copy = new DiskCopy(journal, asDir(handle), { onProgress, onError, onJoined })`, `copy.start()`.
  Progress `{ entry, phase: 'part' | 'join', done, total }` is the join's wait. `NotAllowedError` in `onError`
  (permission back to `prompt` after a restart) means "Reconnect folder"; after it, post the handle again and call
  `copy.resume()`: closed files are joined and open ones catch up in one part (several of ≤ 32 MiB).
- Firefox ("this browser + downloads"): `dest = 'download'`; on `released` the page calls
  `downloadEntry(sessionDir, entry)` and the worker `journal.markDone(entry)`. `canPickFolder()` tells the two apart.
- Recovery (page, on load): `recoverable(await serialRoot(), s => held.has(s))` with `held = await heldSessions()` →
  `FoundLog`s with `status` (interrupted or unsaved), `keep` bytes, the entry's D10 name and clock pair. "Save what
  was kept": `saveKept(folder, log.entry, await logFile(log), log.keep, onProgress)`, or
  `offerDownload(logBlob(file, format, keep), downloadName(entry))`; then `settle(log, 'done')`. "Keep in browser":
  `settle(log, 'keep')`; "Discard": `settle(log, 'discard')`. `scanLogs` also lists `browser` logs for the Logs panel.
  `prune(root, alive)` once per load tidies (saved journals after a day, orphans, empty sessions).

## Measured (Edge 158, the workstation, `node check.mjs --storage`, about 25 s)

| Row | Result | Budget |
|---|---|---|
| Recovery: B-RATE through a raw and a CSV logger, every renderer killed 4.1 s in | both logs found "interrupted", 60 810–61 035 lines intact, ≥ the last batch the page heard, ≤ 4–10 ms of stream lost (kill latency included) | ≤ 100 ms |
| Flush per batch at B-RATE | median 0.3, p95 0.6–0.7, longest 0.8–1.4 ms; 6 manifest writes in 4 s | ≤ 2 ms |
| A part on E: at 1, 10, 100 MB (three runs) | 56–67, 69–79, 57–73 ms; p95 63–71 ms over 102 copies; a 10 MB part 85 ms | ≤ 150 ms |
| The join, 109 MB from 102 parts | 541–578 ms (496–531 ms per 100 MB), SHA-256 equal to the journal, the folder holds only the joined file | ≤ 2 s per 100 MB |

In two of three runs one sync `write()` in about 460 took 35–105 ms (5 ms in the third; cause not found); the worker
stalls that long while the port's buffer holds the data. S4's B-RATE run should show the backlog stays under 1 s.

## Left for later steps

- S4: wire the journal into the worker and post its events; give the page the session name (for `prune`'s `alive`).
- S5e: the picker and its IndexedDB handle, "Reconnect folder", Logs (from `scanLogs` plus the live session), the
  recovery offer, the words of research-storage-view §1.4; storage manager size and clear (S5d).
- Rotation's journal of a joined file stays in OPFS until `prune` (a day); the Logs panel may offer "Keep".
