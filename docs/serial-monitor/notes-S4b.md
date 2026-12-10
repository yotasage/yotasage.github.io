# Serial monitor: notes from S4b (the worker, 2026-12-09)

What S5a–S5e need. Rules D60–D67; files in "For the coordinator to merge".

## The client (page)

- `const c = await openSerialClient()` (worker/spawn.ts; the page core when no worker: `c.kind`). `c.session` (for
  `prune`'s `alive`), `c.storage` (null = journal open, else why not).
- Sources: `openSource(id, { kind: 'device', device } | { kind: 'port', usbVendorId, usbProductId, settings, dtr, rts,
  confirmTouch, connectCommands, connectDelay, pacing }, { line, limits, deviceTime })` → `SourceMirror`; reopening a
  closed id goes on in its store. `closeSource`, `removeSource`, `choose` (state `ask`), `rescan` (after Reconnect),
  `reopen(entries)` (D27), `send(id, data, echo = true)`, `setSignals`, `sendBreak`, `clearQueue`, `setOptions`,
  `clear`, `setFlag` (bookmarks), `note`.
- The mirror is S2b's `RowSource` (D62) plus `partial`, `state`, `counters` (D29 counts, lastRx/lastTx, queued,
  DTR/RTS/break, marks, escapes, line end, store bytes) and `styles`.
- Loggers: `addLogger(spec)` → key (a bad regex rejects with SyntaxError); `logger(key, op)`; `c.loggers`;
  `c.values` (key → `ValueTrack`: latest, a 512-sample ring per column, `series(col)`).
- Storage: `setFolder(handle | null)`, `resumeFolder()`, `setDest`; `storage` events (journal open/close/released/
  error, copy progress, copyError, joined).
- `find(id, query)` / `filter(id, filters)` → `QueryHandle` (`list`, progress, `version`); `nearest`; `endQuery`.
- Events: `batch`, `loggers`, `values`, `storage`, `events`, `state`, `query`, `stall`, `answer`, `restart`.
  `frame(ms)` follows the page's frames. `restart()` after `stall` (D65; the page offers it), `dispose()`.

## Measured (Edge 158 headless, in `npm run check`: 60 s runs; the worker rows take about 5 min)

| Row | Result | Budget |
|---|---|---|
| B-RATE (fire hose through the fake port, 899 911 lines) | every line read back equal; backlog max 15.6 ms (each batch's oldest line against its due time, the fire hose's 10 ms chunks included); page 0.05 ms mean, p95 0.1 ms per batch; frames p95 17.0 ms | no loss, < 1 s, ≤ 20 ms |
| B-RATE 4× (page by CDP, worker spun ×4–5) | no loss; backlog max 15.6 ms; page p95 0.4 ms; frames p95 17.0 ms | < 1 s, ≤ 33 ms |
| B-RATE-LOG, 1× and 4× | four journals complete record by record (raw 60.3, text 87.3, CSV 45, JSON 9.7 MB); writes p95 0.5–2.2 ms, longest 9.5–30 ms; flush ≤ 0.1 ms; backlog max 42 / 61 ms | complete, < 1 s |
| Chunk to page | p95 11.9–12.5 ms at B-RATE (18.8 ms at 4× with loggers); 1 line/s p50 0.3 ms, max 14.1 ms | ≤ 20 ms |
| D45 watchdog | stall seen 1.98 s after the runaway line was sent; restart 19 ms; gap line "No lines were read for 2.0 s"; regex logger held | ≤ 2 s |
| D64 page core | 75 016 lines intact; no journal (no sync handles) | — |
| Mirror, 1 M lines of 80 characters (Node) | window 28.3 MB, full mirror 103.3 MB; apply 250 lines p99 0.1 ms either way | page + worker ≤ 400 MB |

**S3b's stall:** the longest chunk always equals the longest journal write (223 ms once in a 5 s run, write 189; 10–12 ms
in the 60 s runs), flushes stay ≤ 0.1 ms and B-RATE without loggers never gaps over 18 ms: it is one OPFS sync
`write()` (file growth), not GC or the flush timer. The fire hose catches up after it; backlog ≤ 2.4 ms. Under load
(a `npm run check` beside other work) writes reached 100 ms and D45's share check, which timed the sink with the rule,
paused three of the four loggers: fixed in logger.ts (D67), with a unit test.

## Left for later

- S5: the view calls `want` for rows it lacks; `frame(ms)` with the measured frame; restart button on `stall`.
- The fake serial keeps a terminated worker's port busy, so the watchdog row uses a simulated device in the worker; a
  real port is released by the browser when the worker ends (S6 checks on hardware).
- History of the old worker's store is lost on restart (the journal keeps the logs; recovery lists them).

## For the coordinator to merge

**modules.md**, new part "lib/serial/worker/ — the worker (S4b)":
- [protocol.ts](../../lib/serial/worker/protocol.ts) (12 kB): `Command`, `WorkerEvent`, `Batch`, `SourceBatch`, `Rows`, `SourceSpec`, `SourceCounters`, `LoggerInfo`, `ValueInfo`, `StorageEvent`, `QueryUpdate`, `WorkerStats`, `ReopenKind`, `WORKER_MARKER`, `TAIL_ROWS`, `FRAME_MS` (D60–D63).
- [core.ts](../../lib/serial/worker/core.ts) (25 kB): `SerialCore` (`handle`; sources, LoggerSet, journal, disk copy, batches with backpressure, stats).
- [sources.ts](../../lib/serial/worker/sources.ts) (9 kB): `DeviceSource`, `PortSource` (over S4a's PortManager), `Source`, `SourceHost`.
- [rows.ts](../../lib/serial/worker/rows.ts) (6 kB): `packRows`, `appendRows`, `mergeRows`, `emptyRows`, `rowsMemory`.
- [queries.ts](../../lib/serial/worker/queries.ts) (5 kB): `Queries` (find and filter in slices, list deltas, `nearest`).
- [serial.worker.ts](../../lib/serial/worker/serial.worker.ts) (1 kB): the worker entry (holds `__SERIAL_WORKER__`).
- [spawn.ts](../../lib/serial/worker/spawn.ts) (1 kB): `openSerialClient`, `spawnSerialWorker`, `loadPageCore` (import.meta; never in the harness bundle).
- [../client.ts](../../lib/serial/client.ts) (21 kB): `SerialClient`, `QueryHandle`, `WorkerLike`, `ClientOptions` (D45 watchdog, D64).
- [../mirror.ts](../../lib/serial/mirror.ts) (13 kB): `SourceMirror` (RowSource), `ValueTrack`.
- Tests: [core.test.ts](../../lib/serial/worker/core.test.ts), [rows.test.ts](../../lib/serial/worker/rows.test.ts).
- Harness: [check-worker.mjs](../../scripts/harness/serial/check-worker.mjs) (port 3052; `--seconds`, `--long`, `--only`) and [page/worker-check.js](../../scripts/harness/serial/page/worker-check.js); `node check.mjs --worker`. logger.ts gained the pause reason `restart` and times only the rule in D45's checks (D67).

**decisions.md** rows:

| D60 | **Batches (S4b):** at most one per frame (16 ms, or the page's `frame`), posted at once when the last is older, with every dirty source's new rows in the store's layout (transferred), counters, the open line, new styles, logger states, values, storage events and query deltas | Chosen 2026-12-09 (S4b) | Chunk to page p95 ≤ 13 ms at B-RATE, 0.5 ms at 1 line/s |
| D61 | **Backpressure:** one batch in flight; the page acks on receipt; the store is the buffer; past 4096 new lines only the newest 4096 rows ride, with every line's flags | Chosen 2026-12-09 (S4b) | A lagging page never makes the worker queue copies |
| D62 | **The page mirror is a window:** every line's flags (2 B) plus row blocks the batches bring and `want` fetches (block-aligned, one round trip), at most 64 blocks, least recently drawn dropped first, the tail kept | Chosen 2026-12-09 (S4b) | 1 M lines: 28 MB against 103 MB for a full mirror, same apply cost; architecture §1 |
| D63 | **Find and filter run in the worker** in 6 ms slices, growing; the page gets list deltas per batch, `nearest` by request | Chosen 2026-12-09 (S4b) | One exec cannot be cut; the watchdog covers it |
| D64 | **Page core:** without a worker the same SerialCore runs on the page over a MessageChannel; the journal cannot open there (no sync handles), so loggers feed values only until S5e decides | Chosen 2026-12-09 (S4b) | Measured: 75 016 lines intact |
| D65 | **Watchdog (D45):** ping every 250 ms; stalled when no answer for 1.5 s while the page's own timer ran on time; `restart()` makes a new worker with the same sources (a NOTE+GAP line "No lines were read for N s"), loggers (those with a regex that were running held `restart`), queries and folder; the old session's files are left for recovery; the page offers Restart | Chosen 2026-12-09 (S4b) | Seen 1.97 s after a runaway regex; restart 26 ms |
| D66 | **4× in the harness:** CDP throttles only the page ("only supported for pages"), so the core spins to stretch its own work 4× (`cpuFactor`, harness only); B-LATENCY's 20 ms is checked at full speed, the 4× latency is a measurement | Chosen 2026-12-09 (S4b) | ×3.95 measured on worker ms per line |
| D67 | **D45 times the rule, not the sink:** the set's batch and share checks measure `process`, then `flush` writes; a slow journal write no longer pauses a logger | Chosen 2026-12-09 (S4b) | Under load one OPFS write took 100 ms and the share check paused text, CSV and JSON loggers at B-RATE-LOG |

**plan.md / milestones.md:** S4b done 2026-12-09 (notes-S4b.md); milestones' S4b done-when met (B-RATE, 4×, B-RATE-LOG in the worker).
