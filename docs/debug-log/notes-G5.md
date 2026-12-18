# Notes of step G5: caps in stored bytes, dropped spans, hourly summary (2026-12-18)

Step G5 of [plan.md](plan.md) ("Keeping faults on long runs"; background in [retention.md](retention.md)). Branch
`debug-log`. Module map: [modules.md](modules.md).

## What changed

- **The cap counts stored bytes (BL560's debug half).** `PartsSink` (`lib/debuglog/sink.ts`) keeps `storedBytes`
  (what the cap counts) and `plainBytes` (the text kept). `packed(name, stored)` tells it a closed part was compressed:
  from then the part counts at its compressed size, so it frees its plain size from the cap. A part not compressed
  (yet) counts plain, so the count errs on the safe side. `packed` changes nothing for the part being written or a
  name the cap already removed (returns false). The worker's `BenchDebug.pack` (`lib/bench/worker/debuglog.ts`) calls
  it after each compress of a part of this worker's file; `parts()` offers that file's parts whose `stored` is null.
- **One record per part.** `PartInfo` is `{ name, n, bytes (plain), stored (or null), first, last }`, the times in
  Unix ms of the part's first and last line. G10's index file can write these as they are. `droppedParts` now holds
  the `PartInfo`s of the removed parts (it held names), and `droppedStoredBytes` what they took on disk.
- **Batches carry their time span.** `DebugSink.write(bytes, span?)`. The recorder (`record.ts`) keeps the min and max
  wall time of the lines waiting (monotonic time plus the last clock pair's offset; one compare each, no allocation).
  Header and comment-only batches carry none.
- **`dropped` lines name the span lost:** `bytes` (plain), `stored_bytes`, `parts`, `from`, `to` (local ISO time of
  the first and last line of the parts removed since the last such line), `span_s`, `total_bytes`, `total_from` (where
  all that was dropped began: parts go oldest first, so what is gone is one span from `total_from` to `to`), `cap_mb`,
  `why=the oldest part went to keep the cap, counted in stored bytes`.
- **`summary-hour` checkpoint:** every `summaryMs` (default an hour) a `summary-hour` line (`n`, `since_s`) and the
  summary so far as `# summary-hour: ` comment lines, flushed at once rather than with the next 3 s batch, so a crash
  keeps it. The final `# summary:` block at stop is unchanged. The size line of both now adds `kept_mb` and
  `stored_mb`.
- **The caps are named:** `TRACE_CAP_BYTES` (200 MB), `EVENTS_CAP_BYTES` (1 GB), `CAPTURES_CAP_BYTES` (500 MB);
  `DEFAULT_CAP_BYTES` stays and equals the trace's (its only users were `sink.ts` and `index.ts`). The cap was already
  a per-sink option (`capBytes`).
- **The view:** `DebugLogView.bytes` stays the plain text kept (the chip's size, equal to the Files row's `size`).
  It adds `stored` (what the cap counts) and `droppedSpan` (`{ from, to }` Unix ms, or null). The page is unchanged:
  it reads neither yet (G9). `DebugStats` adds `plainBytes`; its `storedBytes` is now the stored count.
- **Files row:** the stored size of this worker's file is now the sink's own count. Before, `fileView` searched the
  parts for each compressed one (quadratic in parts) and still counted compressed parts the cap had removed.

## Decisions

- Kept `droppedBytes` in plain bytes: it says how much text was lost. What that took on disk is in
  `droppedStoredBytes` and each line's `stored_bytes`.
- `partBytes` still defaults to a twentieth of the cap, in plain bytes. With compression a 200 MB stored cap now holds
  about 100–200 parts of 10 MB plain. `readFound` touches each part on load; G10's index file is the fix.
- The checkpoint is a line of the log's own category (`log`), so it is written whatever is ticked. Off still costs
  nothing: its timer is set only by `start` and cleared by `stop` (`clock.live` is 0 in G1's and G2's tests).
- No new work proportional to the file: `packed` scans the part list once per compress (at most a few hundred
  entries). The dropped line looks only at the parts removed since the last one. `view()` reads the first and last
  dropped part.

## What G6 should know

- **A `dropped` line is written in the next batch, so in format 1's single file a later drop often takes it too.** In
  the tests' 30-minute run, three parts dropped and only the last line was kept. `total_from` makes that last line
  enough: it says the whole span. G6 should write the trace sink's `dropped` lines into the events sink (kept whole), with
  `dropped()` taking the sink it reports on.
- The events sink should get `EVENTS_CAP_BYTES` and the trace `TRACE_CAP_BYTES`. A recorder with two sinks needs a
  `lastDropped`, `seenDropped` and span pair per sink (now single fields in `DebugLog`).
- `summary-hour` belongs in the events.
- `droppedParts` grows by one small object per dropped part (a few thousand in weeks). G10's index can replace it with
  a running span.
- Copy debug (`lib/bench/view/diag.ts`) does not yet carry `stored` or `droppedSpan`; G9 words them on the page.

## Tests and checks

- `lib/debuglog/retention.test.ts` (new, 6 tests): the named caps; a compressed part frees its plain size, one being
  written or unknown changes nothing, a recompress counts once, a part compressed 13:1 frees only its stored size when
  dropped; on the fake clock an hour of trace at 36 kB/min with parts compressed 10:1 drops nothing in a 512 kB cap
  (2 MB of text kept) while the same run plain drops, and after 4 hours the compressed one drops within its cap;
  dropped lines' `from`, `to`, `span_s`, `bytes`, `stored_bytes` and `total_from` match the removed parts; each
  part's first and last time are its first and last line's; three `summary-hour` checkpoints in 3 h, the third in the
  file at once, read back without `stop` (a crash) with the summary so far, nothing after `stop`; `summaryMs`.
- `record.test.ts`: the stats shape (`plainBytes`), `droppedParts[0].name`, the `dropped` line's new fields.
- `lib/bench/worker/compressLive.test.ts` (+1): on the worker rig with a 256 kB cap and "Compress while logging", the
  debug log keeps more than its cap of text with nothing dropped and `stored` within the cap; the Files row's `size`
  and `stored` equal the view's. The same run uncompressed drops, with `droppedSpan`.
- Named files (debuglog core, worker debuglog, compress, compressLive, session): 46 of 46 pass on Node 22.
  `npm run typecheck` and `npm run check:repo` (10 checks) pass. The full `npm test`: 2450 of 2459. The 6 failures are
  timing budgets in plotter/INL/serial tests that import nothing changed here; `inl/levels` and `serial/logger` pass
  alone, the plotter's `exportRun` and `sliced` budgets fail alone too, under the other agents' load.
- Browser harness on the static export (`npm run build:export`, served on 3071): `--g3` 15 of 15 and `--c9` 20 of 20
  pass.
