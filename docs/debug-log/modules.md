# Debug log: module map

The shared, framework-free core of the opt-in debug log ([plan.md](plan.md)), in `lib/debuglog/`. No React, no
page words (G3), no tool code (G2). Nothing in it does anything on import or construction: a `DebugLog` or
`DebugRelay` installs no listener, sets no timer and touches no storage before `start`. It has no network access of
any kind.

## Files

| File | Main exports | What |
| --- | --- | --- |
| `index.ts` | everything below | One import for a tool. G9a: also `episode.ts`, `settings.ts`, `rates.ts`, the trigger ids and defs. |
| `categories.ts` | `CATEGORY_IDS`, `CategoryId`, `CATEGORIES` (`id`, `text`, `byDefault`, `permission`, `large`), `DEFAULT_CATEGORIES`, `SELF` (`'log'`), `LineCategory`, `isCategory` | The eleven categories with one English line each; defaults all but `idle` and `scpi`. `log` is the recorder's own, on whenever the log is on, never offered. |
| `clock.ts` | `DebugClock` (`now`, `wall`, `timer`), `realDebugClock()` | Monotonic ms on `performance.timeOrigin + performance.now()`, `Date.now()`, `setTimeout`. |
| `bus.ts` | `TraceBus` (`listen(fn) → off`, `add(tuple)`, `on`, `onChange`, `errors`), `TraceListener`, `TraceMode` (`off`, `faults`, `folded`, `every`), `TRACE_MODES`, `DEFAULT_TRACE_MODE` (`folded`), `isTraceMode`, `traceRolls` | G6b: the SCPI trace's one fan-out. Taps hand tuples to it only while `on` (someone listens); the recorder's writer listens while the log is on, `scpi` ticked and the mode rolls; G7's capture ring listens beside it with no change to the taps. A listener's throw is caught and counted. |
| `format.ts` | `detailsText`, `valueText`, `numText`, `field`, `headerText` (`which`: `events`, `trace`), `commentText`, `Details`, `DetailValue`, `FORMAT_VERSION` (2 since G6b) | The events file's shape: `time<TAB>source<TAB>kind<TAB>details`, `key=value; …`, quoting of values with `;` or `"`. Times and the clock pair come from `lib/serial/logger/format.ts` (`TimeWriter`, `clockLine`). |
| `host.ts` | `DebugRecorder` (G7b: `wants(category)`), `DebugProbe`, `ProbeHost` (G7b: `setWatch`), `unavailable`, `errorText` | What probes record into; starting and stopping probes by category. G7b: a probe also runs while its category is watched for the capture windows' triggers (`watch`); `isOn` stays the ticks (what is written), `wants` is ticked or watched (what runs). |
| `record.ts` | `DebugLog`, `DebugLogOptions`, `DebugTraceOptions`, `DebugStats`, `DebugFileStats`, `DebugMeta` | The recorder that writes the files: header, batches every 3 s (each with the time span of its lines, G5), own writes and flushes timed, the cap's drops said with the span of time they held, a `summary-hour` checkpoint every hour, summary at stop. G6b: with `trace` the SCPI trace comes as tuples from a `TraceBus` through a `Trace2Writer` (fold unless `every`) to a sink of its own (its header at its first line, `# trace end:` at stop); every other line and every file's `dropped`, `slow-write` and `write-failed` lines (with `file=`) go to the events sink; a trace batch that fills its part (`DebugSink.fills`) or follows `roll()` ends the fold's references in that part. G7b: `trace.captures` (`DebugCaptureOptions`): while `capturesOn` (scpi ticked, mode not `off`) a `CaptureEngine` (made once, stopped at `stop`) takes the bus's tuples, every line and own line (ticked or not) is read by `observationOf`, the bus's `timeout` tuples are `link-timeout`; the triggers' categories are watched; the engine's lines go to the events (source `capture`); `mark()`, `captures`, `captureStats()`, `capturing`; a `captures` line at stop; capture lines get the clock pair in effect at their time (`timeAt`). `lag()` counts only with `lag` ticked. G9a: `configureCaptures(CaptureConfig)` (the engine's now, or the options it is made with). G8b: `summary-hour` carries an open episode. |
| `relay.ts` | `DebugRelay`, `RelayBatch`, `RelayOp` | A recorder without the file, for the page: hands lines to the worker's `DebugLog.take`. G7b: `start(categories, watch?)`; lines of watched categories are sent too (the worker's triggers see them). |
| `sink.ts` | `DebugSink` (G6b: optional `fills(bytes)`, `roll()`), `RingSink`, `PartsSink` (`fills`), `PartDir`, `PartFile`, `PartInfo`, `LineSpan`, `storedSize`, `TRACE_CAP_BYTES` (200 MB), `EVENTS_CAP_BYTES` (1 GB), `CAPTURES_CAP_BYTES` (500 MB), `DEFAULT_CAP_BYTES` (= the trace's), `MB` | Memory ring; numbered parts with a total cap in stored bytes (G5: a part compressed after it closed counts at its compressed size, `packed`; oldest but the first removed). `PartInfo` (`name`, `n`, `bytes` plain, `stored` or null, `first`/`last` line in Unix ms) is the one record of a part, for the index file of G10. G10: `setCap`, `shrink`, `closed`, option `changed`. |
| `summary.ts` | `SummaryState`, `summaryLines`, `DebugSummary`, `TraceSummary`, `LagStats`, `PeakStats` | Lines per category, worst lags (over 50/250/1000 ms), worst tracked values; the size line adds `kept_mb` and `stored_mb` (G5; the events file's since G6b); a `trace:` line (G6b: `mode`, `tuples`, `lines`, `folded`, the trace file's `written_mb`, `dropped_mb`, `kept_mb`, `stored_mb`). G8b: `DebugSummary.episode`. |
| `tuple.ts` | `TraceTuple`, `TraceKind` | The SCPI trace as raw tuples (`send`, `reply` with `ms`, `timeout` with `ms`, per instrument `key`): the shape the format-2 writer (G6) and the capture ring (G7) share. |
| `trace2.ts` | `Trace2Writer` (`add`, `tick`, `reset`, `flush`, `drop`), `expand`, `parseDetails`, `CMD_MAX`, `TEXT_MAX` | Format 2's SCPI trace (G6a, [notes-G6a.md](notes-G6a.md)): one line per exchange (`reply`/`timeout`, the send time is the line's time minus `ms`; `send` for a write), repeats of an instrument's last reply folded into `same n; max_ms`, flushed on a change, a reply of 60 ms or more, a command change, a timeout, a write, every 5 s, `reset` and `flush`; a status question's unchanged answers folded on their own (`same n; max_ms; cmd`, every 60 s, [notes-G12.md](notes-G12.md)); `expand` reads the lines back into tuples. |
| `trace2.test.ts` | | An R4-like synthetic trace's round trip, each flush rule, interleaved keys, quoting; sizes and speed as diagnostics. |
| `capture.ts` | `CaptureEngine` | The capture engine (G7a, [notes-G7a.md](notes-G7a.md); G8: `episodes`, the keeper `observe` hands hits to, `episodes: false` for G7's windows only; G9a: `configure(CaptureConfig)` while on (windows from the next one, the trigger table reset and set, the cap, episodes on/off and their timings; the ring's `keepMs` follows), `setCap` (a lower cap evicts now; the quota guard's too), `episodes` a getter): a ring of the trace's tuples, trigger windows (30 s before and after, extended by a trigger inside, at most 10 min), Mark now (the last 5 min), `window` for G8's episodes, formatting in slices of 2 000 lines a task (format 2 without the fold), the budget (the first of each kind and source kept, then lowest severity and oldest first under the cap; 4 an hour a kind and source, the rest counted in `captures-limited` lines). |
| `captureTypes.ts` | `CaptureSink`, capture info, options and stats, `reasonsText` | The engine's types. G8: `CaptureOptions.episodes`, the `episode-*` event kinds, `ObserveResult` `'folded'`, `CaptureStats.episodes`/`episodeOpen`/`folded`. G8b: kind `episode-part-end`. |
| `episode.ts` | `EpisodeKeeper`, `EpisodeSettings`, `EPISODE_DEFAULTS`, `episodeSettings`, `readEpisodeSettings`, `EpisodeHost`, `EpisodeStats` | G8 ([notes-G8.md](notes-G8.md); G9a: `configure` while on, an open fold written when its period changes; `stats()` adds `since` and `faults`): long faults as episodes, made by the engine unless `episodes: false`; every hit of the trigger table comes here. Opening through the engine's trigger windows (a short fault is one capture as before, no episode line); after `openingMs` (10 min) the hits are folded: `episode-begin`, one `episode-minute` line a fold period per kind and source, a 10 s sample every 10 min in the first hour then hourly, a capture of 30 s each side on a change (a new kind or source, a value 2 × the highest captured) with `episode-change`; 60 s quiet ends it with the ring's last 2 min and `episode-end` (at Stop `still_going`). One episode at a time: a fault that starts while another goes joins it. G8b ([notes-G8b.md](notes-G8b.md)): a kind and source that goes quiet inside an episode gets its own recovery (`episode-part-end`, `…-episode-close-<source>`, `sourceSlug`), never a second copy of the episode's closing; `checkpoint()` for `summary-hour`. |
| `episode.test.ts` | | G8 on the fake clock: a week-long timeout (1.49 MB gzip in all, sparse feed), a short fault, Stop, two faults at once and apart, settings. |
| `episodeCut.ts` | `scanEpisodes`, `cutText`, `CHECKPOINT_MARK`, `CutEpisode`, `EpisodeScan` | G8b: the episode a crash left open, found from the last `summary-hour`, and its `episode-end cut=yes; still_going=unknown`; tests in `lib/bench/worker/debugcut.test.ts`. |
| `captureRing.ts` | `TupleRing` | The tuples as a struct of arrays, grown while needed (5 min of 4 meters at 38/s: 4.6 MB). G9a: `keepMs` changes with the windows' settings. |
| `settings.ts` | `DebugSettings` (`trace`, `caps`, `triggers`, `windows`, `episodes`), `DebugCaps`, `DebugWindows`, `debugSettings()`, `readDebugSettings`, `writeDebugSettings`, `captureConfig`, `CaptureConfig`, `settingsDetails`, `DEFAULT_CAPS`, `WINDOW_DEFAULTS`, `CAP_MIN`/`CAP_MAX`, `RING_MAX_MS`, `DEBUG_SETTINGS_VERSION` | G9a ([notes-G9a.md](notes-G9a.md)): the debug log's settings as one shape, what the page keeps and `debugStart` carries; the parser takes any earlier page's (missing fields: defaults) and drops each odd value on its own (caps whole bytes 1 MB–1 TB, windows that read the ring at most 30 min); with episodes on the opening is the trigger window's limit, else `windows.maxMs`. |
| `rates.ts` | `RateMeter` (`sample`, `perHour`, `spanNow`), `holdsMs` | G9a: a store's stored bytes an hour (stored + dropped stored, sampled at most every 10 s, over the last hour, none in the first minute), and how long a cap holds at it. |
| `settings.test.ts` | | G9a: the parser (defaults, an earlier page's, odd values), the engine's options and the settings line, the rate meter on a fake clock, `CaptureEngine.configure` while a long episode goes. |
| `captureTriggers.ts` | `TRIGGERS`, `TriggerTable`, `readTriggerSettings` | The 14 trigger kinds with their defaults, thresholds and severities; a hidden page's lateness is no trigger. |
| `captureTestKit.ts` | | A memory sink and a synthetic trace, for tests only. |
| `captureLog.ts` | `CAPTURE_CATEGORIES`, `capturesOn`, `captureWatch`, `observationOf`, `DebugCaptureOptions` | G7b ([notes-G7.md](notes-G7.md)): which categories the triggers need (lag, links, storage, clocks, errors, page), when captures run (scpi ticked, mode not `off`; also `every`), the page relay's watch, and each probe's line read as an observation (`late` worker/page with `hidden`, `held-up`, `fault` but `timeout`, `rx-error`, `port-*`, storage `slow-*`, the log's `slow-*`/`*-failed` as `log-<file>`, `clock-jump`, `error`/`rejection`, `freeze`, `page-start` discarded). |
| `captureLog.test.ts` | | G8: an episode through the log and the bus (12 min of timeouts, Stop). G7b on the fake clock: each shared trigger kind through its real probe (lag, clocks, errors, the log's slow and failed write, the page's late, frozen and discarded through a relay), a hidden page's lateness, a storm over two hours under a 1-byte cap, Mark now with `capture-slow` lines, off. |
| `capture.test.ts`, `captureBudget.test.ts` | | Windows per trigger kind, hidden lateness, extension, Mark now, a storm, eviction, slices in lines and ring memory. |
| `captureBudget.timing.test.ts` | | A slice's time (a mean under 15 ms), run by `npm run test:timing` only (T2, docs/testing/notes-T2.md). |
| `fakes.ts` | `FakeDebugClock` (`advance`, `stall`, `move`, `shiftWall`, `live`), `FakeTarget`, `MemoryDir` (`slowMs`, `calls`, `all()`), `settle`, `T0` | For tests only (the core's and G2's). |
| `probes/types.ts` | `ListenerTarget`, `Listener`, `listen`, `clip` | The small shapes probes observe. |
| `probes/lag.ts` | `LagProbe({ source, periodMs?, lateMs?, minuteMs?, hidden?, hiddenLateMs? })` | 100 ms heartbeat; `late` lines, `lag-minute` lines. |
| `probes/clocks.ts` | `ClocksProbe({ source, periodMs?, jumpMs?, minuteMs? })` | `clock-jump` lines with a new clock pair; `clocks` each minute. |
| `probes/page.ts` | `PageProbe({ source?, doc, win })` | `page-start`, visibilitychange, freeze, resume, focus, blur, pagehide, pageshow. |
| `probes/computer.ts` | `ComputerProbe({ source, pressure?, getBattery?, memory?, minuteMs? })` | `cpu-pressure` on change, `battery`, `heap` each minute. |
| `probes/otherTabs.ts` | `OtherTabsProbe({ source, locks, everyMs? })`, `lockNames` | `locks` (held, pending names) at start and each minute. |
| `probes/environment.ts` | `EnvironmentProbe({ source, navigator, timeZone?, screen?, pixelRatio?, extra? })`, `windowsName` | `environment`, then `environment-ua` from Client Hints. |
| `probes/errors.ts` | `ErrorsProbe({ source, target, maxPerMinute? })` | `error`, `rejection`, `errors-suppressed`. |
| `probes/idle.ts` | `IdleProbe({ source?, detector, thresholdMs?, abort? })` | `idle-start`, `idle` on change; the detector is one the visitor allowed at a click. |
| `probes/index.ts` | `pageProbes({ source?, idle?, extra? })`, `workerProbes({ source? })`, every probe class | The probes made from the browser's globals (feature-detected). |
| `record.test.ts`, `probes.test.ts`, `retention.test.ts`, `split.test.ts` | | Unit tests on the fake clock (`retention`: G5's stored-byte cap, dropped spans, `summary-hour`; `split`: G6b's two files, `expand` of the trace against the bus's tuples, each trace mode and its change while on, the trace's drops in the events, each trace part read alone, `roll`, off). |

## The API G2 and G3 call

`DebugLog` (one session, one sink; after `stop` make a new one):

- `new DebugLog({ tool, clock, sink, trace?, zone?, flushMs? = 3000, slowMs? = 20, pairMs? = 3 600 000, maxPendingChars? = 1 MB, summaryMs? = 3 600 000 })`;
  G6b `trace: { bus, sink?, mode? = 'folded', writer?: { slowMs, maxFoldMs, holdMs } }` (no `sink`: trace lines in the one file).
- `add(...probes)`: registers; a probe starts only while on and its category ticked.
- `start(categories, meta?) → boolean`: the click. Writes the header (`# <tool> debug log, format 2[, events]`, columns, clock
  pair, categories, one `# meta: k=v` line per meta key) and a `start` line; starts the timers and probes.
- `isOn(category)`: cheap; check it before building a line. `line(t, source, category, kind, details?)`: `t` is
  monotonic (`clock.now()`), details a `{ key: value }` object or free text.
- `track(category, key, value, t)`: a measured value for the summary's worst (G2: `storage`, `flush_ms`). `lag(source,
  lateMs, t)`: used by the lag probe.
- `setCategories(categories)`: change while on; probes follow and a `categories` line says so.
- `take(batch)`: lines from a `DebugRelay` in another thread.
- `flush() → Promise`: write what waits now (pagehide; tests). `stop() → Promise`: probes stop (lag writes its part
  minute), `stop` line, the summary as `# ` lines, the last batch, `sink.close()`.
- `summary()`, `summaryLines()` (Copy debug and the page), `stats()` (`on`, `bytes`, `storedBytes` (what the cap
  counts), `plainBytes` (the text kept: the chip), `droppedBytes` (plain)), `time(t)` (local ISO text).
- G6b: `traceMode`, `setTraceMode(mode)` (a `trace-mode` line, a `# trace: mode=… from …` comment in the trace),
  `traceCounts()`, `roll()` (the events' part closes at once, the trace's after its next batch); `stats().trace` (the
  trace file's numbers, or null); the start line adds `trace` (the mode) and `trace_cap_mb`.
- G5 lines of its own: `dropped` (`bytes` plain, `stored_bytes`, `parts`, `from`, `to`, `span_s` of the parts' lines,
  `total_bytes`, `total_from` where all that was dropped began, `cap_mb`, `why`), written in the next batch (so in the
  one file of format 1 a later drop can take it too; G6's events keep them); `summary-hour` (`n`, `since_s`) every
  `summaryMs`, followed by the summary so far as `# summary-hour: ` lines, written at once (a crash keeps it).

`DebugRelay` (the page): `new DebugRelay({ clock, post, everyMs? = 1000 })`, `add`, `start(categories)`, `stop()`,
`flush()`; `post(batch)` gets plain arrays fit for `postMessage`; `page` and `errors` lines go at once.

Sinks: `write(bytes, span?)` (`span`: Unix ms of the batch's first and last line). `new PartsSink(dir, { capBytes? =
DEFAULT_CAP_BYTES, partBytes? = cap / 20, prefix? = 'part-', suffix? })` over a `PartDir` (`create(name) → PartFile`,
`remove(name)`; `PartFile`: `write`, `flush`, `close`; sync or async), with `parts()` (`PartInfo`s, oldest first: join
them in order to read the file), `packed(name, stored)` (a closed part compressed: it counts at `stored` from then;
false for one removed or being written), `storedBytes` (what the cap counts), `plainBytes`, `droppedBytes` (plain),
`droppedStoredBytes`, `droppedParts` (`PartInfo`s). `new RingSink(capBytes? = 16 MB)` with `bytes()` and `text()`.

## Instrument control's worker (G2)

The bench's side lives in `lib/bench/worker/`; notes and decisions in [notes-G2.md](notes-G2.md).

| File | Main exports | What |
| --- | --- | --- |
| `debuglog.ts` | `BenchDebug`, `DebugEnv` (G6b: `capBytes`/`partBytes` the trace's, `eventsCapBytes`/`eventsPartBytes`, `traceMode`), `DebugHost`, `DEBUG_DIR` (`debug`), `DEBUG_TOOL`, `TRACE_SUFFIX` (`_trace`), `debugFolderName` | G6b: two files per start in one folder: events `<name>.txt` (parts `<session>_part-<n>.txt`, `EVENTS_CAP_BYTES`) and trace `<name>_trace.txt` (parts `<session>_trace-<n>.txt`, `TRACE_CAP_BYTES`, listed from its first part), ids `debug:<name>` and `debug:<name>_trace`; G7b: the session's captures (`debugcaptures.ts`) counted in the events file's row and the view, offered to the compressor with the parts (`packCapture` hands the stored size to `CaptureEngine.stored`), deleted with the events file (or the folder), found by `readFound`; `mark()`; `DebugEnv.captures` (engine options, tests) and `triggers`; each compressed, downloaded and deleted on its own (deleting the last of a session removes its folder); `readFound` gives both of a found folder (ready from the events' `stop` line or the trace's `# trace end:`), a format-1 folder as an events file; `view()` sums both, with `files` and `traceMode`; `traceBus` (the taps' `TraceBus`, for G7's ring). Before G6b (one file): made with the tools (`BenchTools.debug`); nothing until `debugStart`. One `DebugLog` per start: `workerProbes({ source: 'worker' })`, an `EnvironmentProbe` for the worker, the bench probes, the page's relayed lines. The file is `PartsSink` parts (200 MB cap counted in stored bytes: `pack` hands each compressed part's size to `PartsSink.packed`, G5; `parts()` offers the sink's parts with `stored` null) in `bench/debug/<name>/<session>_part-<n>.txt`, the folder made at the first write. Lists, downloads and deletes debug files for the core (`files()`, `owns(id)`, `blob(id)`, `remove(id)`), finds those of earlier workers (`ready` when stopped, else `interrupted`), and gives the snapshot's `debug` (`view()`). Hooks the core calls: `bound(key, session)` (onBound), `event(key, e)` (the drivers' events). `clock.live` counts its timers. G10: `OpfsParts` asks the quota guard on a full disk; `index` (`IndexWriter`), `guard`, `folderState`, `copyItems()`, `opfsDir()`; `readFound` and `DebugFile` moved to debugindex.ts. G9a: `start(categories, meta, trace?, settings?)` (`readDebugSettings`; the caps a test's `DebugEnv` gives win), `configure` while on, a `settings` events line at the start and each change; `blob` of an events file is `eventsDownload`'s one text (`gz`: that text gzipped); `view().retention`. |
| `debugindex.ts` | `DebugFile`, `debugFile`, `readFound`, `DebugIndex`, `parseIndex`, `writeIndex`, `indexOf`, `IndexWriter`, `INDEX_SUFFIX`, `PART_RE`, `ID_PREFIX`, `TRACE_SUFFIX` | G10 ([notes-G10.md](notes-G10.md)): the session folder's index file `<session>_index.json` (format in its head), written by `IndexWriter` as parts close or go, captures end or go, and at stop; `readFound` takes parts from it and opens only what it lacks (rebuilt when missing or stale). G8b: `readFound(dir, wall, cut)` closes an episode a crash left open as a new last part of the events (`episode-end cut=yes`). |
| `debugquota.ts` | `QuotaGuard`, `capsWithin`, `QUOTA_SHARE` (0.25), `QUOTA_CHECK_MS`, `QUOTA_MIN_CAP` | G10: the caps held within a quarter of the free quota plus what the log holds; on a `QuotaExceededError` the trace, then captures, never the events; `quota` lines. G9a: `setWanted` (the settings' caps while on, scaled by the last estimate at once); the engine's cap through `CaptureEngine.setCap`. |
| `debugretention.ts` | `RetentionRates`, `retentionView`, `RetentionInput` | G9a: `DebugLogView.retention`: per store (events, trace, captures) stored bytes, rate, cap in force and asked, how long it holds, whole or kept from; captures' counts, the episode (since in Unix ms), the quota guard's caps, the settings in force. |
| `debugdownload.ts` | `eventsDownload`, `DownloadInput`, `readDownload`, `DOWNLOAD_HEAD`, `SECTION_RE` | G9a: the events file's download: `# … format 2, download`, a contents block (session, both files' parts and spans, what the caps and the budget dropped, each capture with its reasons), the events and each capture between `# ----- begin/end <events\|capture>: <name> -----` lines (`bytes=n`; `newline_added=yes` when a section lacked its last line end); a Blob of the parts' own Blobs, a pause between parts. `readDownload` reads it back (tests). |
| `protocolDebug.ts` | `DebugLogView`, `DebugFileView`, `DebugMarkReply`, `DebugStartMeta`, `DebugRateView`, `DebugRetentionView` | G9a: the debug log's protocol types, moved out of protocol.ts (re-exported there) to keep it under 40 kB. |
| `debugsettings.test.ts` | | G9a on the worker rig: settings at a start and while on (mode, windows, a threshold, caps, episodes off, Mark now's length, the `settings` lines); the retention view's rates against the stores' own bytes, a trace kept from its last drop, an episode's since and faults, the quota; the download read back byte for byte (events, captures, the trace's `.gz`), also after a reload. |
| `debugfolder.ts` | `DebugFolderCopy`, `DebugCopyItem`, `PACK_WAIT_MS`, `ROLL_MS`, `RETRY_MS` | G10: closed parts and captures copied to `<picked>/<session folder>/`, plain or `.gz` as the debug folder cell says (default Not copied), each read back; `folder.ts` `debugCopy`; `log/compressPolicy.ts` `DEBUG_FOLDER_MODES`, `folderModes`, `copiesToFolder`. |
| `debugcaptures.ts` | `OpfsCaptures`, `foundCaptures`, `captureSizes`, `CAPTURE_RE`, `CaptureEntry` | G7b: the capture engine's sink in the session's folder, `<session>_capture-<nnnn>-<trigger>.txt` (closed at its end, then compressed as a closed part to `.txt.gz`), and the captures of a found folder. G8b: `CAPTURE_RE` takes digits (sources such as M3). |
| `debugcaptures.test.ts` | | G7b on the worker rig: the bench's trigger kinds (held-up, timeout, link fault, receive error, slow flush, port) each a capture file with its window and events lines, with only `scpi` ticked; compressed, found after a crash, deleted with the session; off; Mark now through the client with the polls going, no timer later than one slice. |
| `debugprobes.ts` | `StorageProbe`, `LinksProbe`, `PortEventsProbe`, `Taps` (G6b: `bus`, a `TraceBus`; the sessions are tapped while links runs or the bus has a listener), `KeyTap`, `faultLine`, `StorageLike` (G6b: `ScpiProbe` removed; the trace is the log's listener on `Taps.bus`) | storage: sets `Journal.timing` (lib/serial/logger/journal.ts, optional, null by default) while on: `slow-write`, `slow-flush`, `slow-manifest`, `slow-manifest-flush` lines over 20 ms (`file`, `bytes`, `ms`), tracked as `storage <op>_ms` (the summary's count is the slow ones), `storage-minute` (`writes`, `flushes`, `manifests`, `slow`, `worst_ms`, `worst_op`, `worst_file`), `storage-quota` at start and hourly (`usage_mb`, `quota_mb`, `persisted`). links: `KeyTap` on `ScpiSession.tap` (lib/bench/scpi/session.ts, optional) per instrument; `link-minute` per instrument (`sent`, `replies`, `lat_med_ms`, `lat_p95_ms`, `lat_max_ms`, `timeouts`, `bytes_in`, `bytes_out`, `max_read_gap_ms`, `open`); `port-added`/`port-removed` (`usb`) from `navigator.serial`. scpi (G6b): `KeyTap` hands `send`, `reply` (with `ms`) and `timeout` tuples (commands and replies clipped to 512) to `Taps.bus` while it is `on`; their lines are the log's format 2 (trace2.ts) in the trace file. Drivers' faults: `held-up` (lag; the meter's `late`) and `fault` (links: `code`, `fatal`, `command`, `message`). |
| `debuglog.test.ts` | | Through the client on the worker test rig (testrig.ts `makeRig({ debug })`). |

Wiring in `core.ts` (one line each): `CoreConfig.debug?: DebugEnv`; the tools' host gets `pair` and `debugEnv`;
`onBound` calls `tools.debug.bound`, both drivers' `onEvent` call `tools.debug.event`; `download` and `remove` hand a
`debug:` id to the debug log; `snapshot` appends `tools.debug.files()` to `files` and sets `debug`. `tools.end()`
stops the log first at shutdown.

### The protocol the page calls (PROTOCOL 7; 8 since G3 adds `reconnect`; 19 since G6b: `trace`, `traceMode`, `files`; 20 since G7b: `debugMark`, the view's captures; 21 since G9a: `settings`, `retention`, the events download)

| Command | `BenchClient` | What |
| --- | --- | --- |
| `debugStart { categories: CategoryId[]; meta?: DebugStartMeta; trace?: TraceMode; settings?: DebugSettings }` | `debugStart(categories, meta?, trace?, settings?)` | On, a new session (events file; trace file at its first trace line). G6b `trace`: the mode (absent: `folded` at a start, unchanged while on; an unknown one refused). While on: the categories changed (a `categories` line; `meta` as a `meta` line). An unknown category is refused. `meta` (keys plain words, values string, number, boolean or null, clipped at 2000 characters, at most 20) goes in the header as `# meta:` lines; the worker adds `session` and `protocol`. Recommended keys: `page` (URL path), `commit`, `settings`. After `hello` only (the storage must be open). G9a `settings`: the log's at a start; while on, its caps, triggers, windows and episodes (and its `trace` when `trace` is absent); a `settings` line each time. |
| `debugStop {}` | `debugStop()` | Off: probes stop, the summary is written, the file closed; resolves once it is listed `ready`. Nothing when off. |
| `debugRelay { batch: RelayBatch }` | `debugRelay(batch)` (fire and forget) | The page's `DebugRelay` lines; ignored while off. Use it as the relay's `post`. |
| `debugMark {}` | `debugMark()` → `{ id, name } \| null` | G7b Mark now: the last 5 minutes of the trace as a capture of its own (`done.mark`); null while off or without captures (scpi not ticked, mode `off`). The page's button is G9. |

`Snapshot.debug: DebugLogView` (always there): `on`, `categories`, `since` (Unix ms of the start), `bytes` (in the
file now as text: the chip's size), `stored` (what they take stored, what the cap counts; G5), `written` (all bytes
written), `lines`, `dropped` (plain bytes the cap removed), `droppedSpan` (`{ from, to }` Unix ms of the first and last
line removed, or null; G5), `capBytes`, G7b `captures` (kept), `capturesOpen`, `capturesDropped`, `capturesStored` (stored bytes of the kept and open; `bytes` and `stored` include the captures),
`traceMode` (G6b), `file: { session, id, name } | null` (the present or last events file), `files` (G6b: per file
`{ which, id, name, bytes, stored, written, dropped, droppedSpan, capBytes }`; the sizes above are their sums, `capBytes`
the caps'), `summary: string[]` (the summary's lines, for Copy
debug), `error` (the last storage error of the debug file, or null), G9a `retention` (`DebugRetentionView`: `files` per
store with `stored`, `capBytes`, `wantedCap`, `perHour`, `rateSpanMs`, `holdsMs`, `whole`, `keptFrom`, `dropped`,
`droppedSpan`; `captures` kept/open/dropped/limited/stored/droppedBytes; `episode`; `quota`; `settings`; null before any
log). The events file's download (`client.download(session, id[, gz])`) is G9a's one text with its captures; the trace
file's with `gz` true is its own `.gz`. The file is in `Snapshot.files` as a `FileView`
with `kind: 'debug'`, id `debug:<name without .txt>`, `rows` its lines, `state` `writing` (download and delete
refused) or `ready`, or `interrupted` for an earlier worker's that was not stopped; `client.download(session, id)` and
`client.remove(session, id)` work as for the run's files. Debug files go to the folder only as their folder cell says (debugfolder.ts, G10).

## The page (G3, G9b)

Instrument control's page; notes in [notes-G3.md](notes-G3.md) and [notes-G9b.md](notes-G9b.md), visitors' guide in [howto.md](howto.md).

| File | Main exports | What |
| --- | --- | --- |
| `components/Bench/debugLog.ts` | `useDebugLog(client, view, settings)` → `DebugLogControl` (`view`, `ticks`, `idle`, `carried`, `pending`, `error`, `start`, `stop`, `tick`; G9b: `mark`, `marking`, `settings`) and `resume(client)`; `IdleState`; `MarkState`; `capturesRun`; `reloadedHere()` | Held by BenchTool. G9b: every `debugStart` carries `settings.debug` (also the ticks' while on), a change of it while on is sent at once, and `captureWatch(ticks, settings.debug.trace)`; Mark now asks `debugMark` and shows writing until the snapshot counts one finished capture more (BL597). Nothing before Start. Start: `client.debugStart(ticks, { page, commit, settings })`, then a `DebugRelay` (`post` = `client.debugRelay`) with `pageProbes({ source: 'page' })` but idle, plus an `IdleProbe` with the detector the visitor allowed (G7b: started with `captureWatch(ticks, DEFAULT_TRACE_MODE)` as its watch, and `setWatch` on a tick change, so the page's lag, page and errors probes report to the worker's triggers while the SCPI trace is ticked); the on-state in `sessionStorage` (`bench.debugLog`). A tick while on: `debugStart` again and `relay.setCategories`. Stop: the relay stops, `debugStop`, the kept state removed. Idle's tick calls `IdleDetector.requestPermission()` at the click (refused or missing: stays off, says so). `resume` (after `client.start()`, before any connect): only after a reload of the tool's page, the kept categories again (a new file; idle only if the permission is still granted); `carried` then. `pagehide` flushes the relay; leaving the page inside the site removes the kept state. |
| `components/Bench/DebugLogCard.tsx` | `DebugLogCard`, `DebugChip`, `DEBUG_CARD_ID` | Settings' card (the text, the ticks with the words of `lib/ui/i18n/benchDebug.ts`, Start or Stop, the file, size, lines, what the cap removed, the summary so far, Show in Files, the guide) and the run bar's chip ("Debug log on · 2.3 MB", its panel: the file, kept across a reload, Open its settings, Stop). G9b: the card's state adds the retention line and `DebugLogSettings` comes under the buttons; the chip reads "Debug log on · 41 MB · 12 captures" (stored size; captures while they run) and its panel adds the retention line, Mark now with its state (`data-dlog="chip-mark"`), an open episode (`chip-episode`) and the guard's lower caps (`chip-quota`). |
| `components/Bench/FilesList.tsx` (part) | `debug` prop | G9b: a debug session's rows say "Debug log: events" / "Debug log: SCPI trace", the present (or last) session's rows what they keep (`data-dlog-kept`); the trace's Download gives its `.gz`, "Plain" the text. |
| `components/Bench/DebugLogSettings.tsx` | `DebugLogSettings` (default), `retentionWords`, `keptWords`, `capturesWords`, `spanWords` | G9b: the card's settings under its buttons: the SCPI trace's mode (four radios), the three caps in MB each with "Holds about N at the current rate" and "<stored> of <cap> used" from `retention.files` (and the guard's lower cap), Advanced (`<details>`, closed): every trigger's tick and threshold, the windows, the episodes' tick and timings; Reset to defaults. Number fields apply on leaving or Enter, within their range (else they say it), Escape puts the value back. The words of the retention line for the card, the chip and Files. |
| `lib/bench/view/debugFields.ts` | `CAP_FIELDS`, `WINDOW_FIELDS`, `EPISODE_FIELDS`, `thresholdField`, `triggerOn`, `setTriggerOn`, `advancedChanged`, `spanOf`, `capText`, `fieldText` | G9b, framework-free (`debugFields.test.ts`): each number of `DebugSettings` in the unit typed (MB, s, min, ms, ×) with the range `readDebugSettings` keeps (checked at both ends); a trigger row back at its defaults is removed. |
| `lib/bench/view/settings.ts` (part) | `BenchSettings.debug`, `setDebug` | G9b: the debug settings kept with the bench's (`bench.settings`), read back through `readDebugSettings` (stored before G9: the defaults). |
| `lib/bench/view/session.ts` | `DEBUG_SESSION_KEY`, `serializeDebugSession`, `parseDebugSession`, `CONNECTED_KEY`, `connectedKeys`, `serializeKeys`, `parseKeys`, `carriesOver` | Framework-free (`session.test.ts`): what a tab keeps for a reload of itself in `sessionStorage`, and the rule that reads it only after a reload (or a discard) of the tool's own page. |
| `lib/bench/view/diag.ts` | `DebugParts.debugLog`, `debugExport(report, parts, page, log?)` | Copy debug's part: the log's file (G6b: `traceFile`, `traceMode` too), state, size, lines and summary lines, never its lines. |
| `lib/ui/i18n/benchDebug.ts` | `en`, `nb` | The words (the eleven category lines in plain words, the card, the chip, Files, Copy debug's part, Reconnect after a reload; G9b: the modes, caps, Advanced's triggers, windows and episodes, Mark now, the retention line, the Files rows). |
| `styles/BenchDebugLog.module.css` | | The card and the chip's panel; G9b: the settings (modes, caps, Advanced, number fields, 44 px targets under 760 px). |
| `scripts/harness/bench/ui/check-g9.mjs` | `g9Checks` | G9b's browser checks g9a–g9k (`--g9`, and in the full run before G3's): see the harness README. |

Reconnect after a reload (owner, plan.md) is in the same step: `BenchSettings.reconnect` (on by default),
`bench.connected` in `sessionStorage` (the keys of the connected instruments, written once the reload's own
reconnect is done, while the setting is on), and the worker's `reconnect { keys }` (protocol 8): only those
instruments are bound, others found on a port get `SYST:LOC` and a `released` port, until Connect all. With Connect on
load on, its "Connect all" runs instead (never both).

## Examples

In the worker (G2), which owns the file:

```ts
import { DebugLog, PartsSink, realDebugClock, workerProbes } from '../debuglog';

const log = new DebugLog({ tool: 'Instrument control', clock: realDebugClock(), sink: new PartsSink(opfsPartDir, { prefix: 'debug-<session>-part-', suffix: '.txt' }) });
log.add(...workerProbes({ source: 'worker' }));
// On the page's message after the click:
log.start(categories, { commit, page: '/instruments/main', settings });
// In the journal's flush, behind the flag:
if (log.isOn('storage')) { const ms = after - before; if (ms > 20) log.line(before, 'worker', 'storage', 'slow-flush', { file, bytes, ms }); log.track('storage', 'flush_ms', ms, before); }
// Lines from the page:
onmessage = (e) => { if (e.data.type === 'debug-lines') log.take(e.data.batch); };
// The visitor's Stop:
await log.stop();
```

In the page (G3):

```ts
import { DebugRelay, pageProbes, realDebugClock } from '../../lib/debuglog';

const relay = new DebugRelay({ clock: realDebugClock(), post: (batch) => client.debugRelay(batch) }); // Instrument control (G2)
relay.add(...pageProbes({ source: 'page', idle: allowedDetector, extra: { commit } }));
await client.debugStart(categories, { page: location.pathname, commit, settings });
relay.start(categories); // the same categories as the worker's log
addEventListener('pagehide', () => relay.flush());
relay.stop(); // when the visitor stops it, then await client.debugStop()
```

## R4's analysis scripts (G11a, [notes-G11a.md](notes-G11a.md))

| File | What it does |
| --- | --- |
| `scripts/harness/bench/analysis/debugread.mjs` | The scripts' debug-log reader (`TraceReader`): format 1 and 2 by the file's header, an events file's trace file by its exact name, `.gz`, `expand`'s rules ported. G9a: a download (`format 2, download`) is listed as its events and captures (`section`), `lines(file)` gives a section's lines, `label`. |
| `scripts/harness/bench/analysis/fixture.mjs` | Synthetic format-1 and format-2 sessions from one tuple stream (lib's `Trace2Writer` through tsc). |
| `scripts/harness/bench/analysis/check.mjs` | The scripts on both formats, the port against `expand`, every source reply found again. G9a: the worker's own download of the fixture's session (`fixture.mjs` `makeDownload`, lib's `eventsDownload`) cut back into its events and capture, `lat.mjs` and `split.mjs` giving the same on it (27 checks). |
