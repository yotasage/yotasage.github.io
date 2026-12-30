# Step L3a: the `LogHost` and the logging protocol (2026-12-30)

Built on `logging-engine` from `85c3466b`. The loggers, the journal, the disk copy and their messages left `SerialCore` for
`lib/logging/worker/host.ts` and `protocol.ts` ([module map](../logging/modules.md)). Commands, replies, errors, batches
and files are the same as before; no existing test changed but for `anySource.test.ts`, whose `ArraySource` is now a helper.

## The seam

- The core hands over `lines`, `bytes`, `deviceTime` and `sourceName`, passes six commands on to `run`, asks `due` when it
  thinks about a batch and lets `fill` put the news into it, and calls `dispose` once its sources are closed.
- The host gets a `LogRoot`, `changed`, `reply` and `fail`, and for tests a folder in memory and a clock.

## Decisions (the Log hub's numbers)

- **D110.** `LogHostEnv.root` has no default, so a new tool cannot write into the serial monitor's folder by accident.
- **D111.** The host answers its commands itself. What `run` throws goes to the core, which answers as for its own commands.
- **D112.** `changed` says whether the news is the storage's. The core then looks at its queries too, as it always did, so
  every batch holds what it held.
- **D113.** The core asks `active` (or its own device-time flag) before `lines` and `bytes`: no logger, no call.
- `SerialCore.keys` was written and never read; it is gone. `SerialCore` has `journal` and `loggers` as getters: the
  reads of an open log and two tests reach for them, the former no longer through a cast (BL612).

## Results

| | Before | After |
| --- | --- | --- |
| Unit tests | 3,107, 3 skipped | 3,119, 3 skipped, 0 failed (Node 22: 4 skipped, it has no Web Locks) |
| `npm run check` | 179 rows, 3 SKIP | 181 rows, 0 FAIL, 4 SKIP; new: `worker / unit: host` |
| First load (B-JS) | 116.7 kB | 116.7 kB |
| `npm run ui` | 437 rows, 3 FAIL | the same 437, 2 FAIL (below) |

| Worker (check, then `perf`) | Before | After |
| --- | --- | --- |
| B-RATE: backlog max / p95, longest chunk (ms) | 16.0 / 14.4, 1.2 | 20.3 / 14.5, 2.5; 16.1 / 14.5, 1.2 |
| B-RATE 4× | 17.0 / 14.4, 3.7 | 16.5 / 14.5, 5.2; 16.1 / 14.5, 5.3 |
| B-RATE-LOG | 16.0 / 14.4, 15.4 | 17.6 / 14.5, 17.1; 18.6 / 14.5, 17.6 |
| B-RATE-LOG 4× | 39.1 / 14.1, 41.2 | 63.2 / 14.0, 62.8; 39.4 / 14.4, 50.0 |
| Busy ms per 1,000 lines, and at 4× | 0.42, 2.06 | 0.38, 1.90; 0.49, 2.31 |

With loggers, the longest chunk holds one slow storage write. Both cores side by side in Node, 27 MB in 1 kB chunks, four turns, best
of each, before and after: 129 and 128 ms without loggers, 563 and 564 with four.

- **Failed in `ui`:** the bookmark's jump (BL842, failed before too) and `terminal / B-LATENCY at B-RATE`, p95 21.3 ms of 20,
  and 21.4 in `perf` (its only failure). Before: 19.2; earlier runs gave 18.5 to 21.4 (BL602, BL776). The worker's own part,
  chunk to page, stayed at p95 11.8 ms (11.7), so the move is not the likely cause, but two of two is worth watching.
- **Skipped in `check`:** the copy into a real folder (the dialog was closed; it ran on OPFS instead). In `perf` it ran and passed.
- `host.test.ts` failed for each of nine faults put into the host, such as a lost destination, values told twice and no lock prefix.

## What L3b should know

- `openRead.ts` needs only `() => Journal | null`; `core.journal` gives it. In the host it can use `files` directly.
- `errorOf` and the logging types are in `lib/logging/worker/protocol.ts`; the client can take `LogCommand` and `LogBatch`.
- `dispose` leaves the host's timer as the core did: it can fire once more, on stopped loggers.

## Not checked

`soak`, `background`, the real board, Instrument control's page (it imports nothing that changed).

## Checked again by the coordinator (2026-12-30)

- **B-LATENCY is not slower.** The published build (`85c3466b`) and this one in random order, 50 runs each: the p95 of a run
  has the median 19.7 ms before and 19.8 after, middle half 19.2–20.3 and 19.4–20.2, highest 21.4 and 21.7. A run passes the
  20 ms limit in 32 of 50 before and 30 of 50 after, so a single run over it says nothing (BL776).
- `npm run check` once more: 180 rows, 177 PASS, 0 FAIL, 3 SKIP. B-RATE-LOG 4×: longest backlog 56.0 ms, p95 14.3. The
  longest moment varies (39 to 63 ms over four runs) with one slow write, which the 4× setting stretches; the p95 does not.
