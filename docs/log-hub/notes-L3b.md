# Step L3b: the `LogClient`, and the read of an open log as a command (2026-12-30)

Built on `logging-engine` from `3c46b1e2`. The page's half of the logging left `SerialClient` for `lib/logging/worker/client.ts`
([module map](../logging/modules.md)). `SerialClient` has the same methods, fields and events as before and passes the
logging ones on. With L3a this ends L3: a second tool can log with a `LogHost` in its worker and a `LogClient` on its page.

## What moved

- **`LogClient`:** the loggers' states and values, their specs and destinations by key, the folder, every logging command,
  the logging part of a batch, and what a restarted worker is given again (loggers in turn, those with a regex held, then the folder).
- **`ValueTrack`** from `lib/serial/mirror.ts` to `lib/logging/valueTrack.ts`. `mirror.ts` does not re-export it; its six
  importers name the new file.
- **`openRead.ts`** beside the host, as the copying alone. Its channel, its two ends and the module-level state are gone (BL612).

## How an open log is read now

The page asks with `readOpen`, a logging command like the others. The `LogHost` copies the bytes in 4 MiB slices through the
journal's own handle, with a yield between them, and answers with the bytes. How far it got goes to the page after each
slice. The Logs view gets the page's client from `useLogs` (`client`).

## Decisions (the Log hub's numbers)

- **D114.** `LogClientEnv` gives numbers, `post` and `call`: the tool's client keeps one row of numbers and one list of open
  calls for all its commands. So a restart cuts off a read with everything else, and nothing about reads has to be remembered there.
- **D115.** The read is part of the protocol, not a channel of its own: no reason for the channel was left once the
  three files could be changed. Two clients on a page cannot mix, as nothing is kept outside them.
- **D116.** `ReadProgress` is a message beside the batches. In a batch it would wait until the page has acknowledged the one before.
- **D117.** `LogHostEnv.progress` may be left out (a tool that reads no open logs), so `host.test.ts` is as it was.

## What differs

- A read cut off by a restart says "The worker was restarted." (as every other call), before "the worker was restarted".
- When a worker is made but does not get ready, the page runs without one. A read then says the log cannot be read here, as on any
  page without a worker; before, it went to the dead worker and never ended.
- A read asked before the worker is ready waits for it; before, it failed at once.

## Results

| | Before | After |
| --- | --- | --- |
| Unit tests | 3,119, 3 skipped | 3,128, 3 skipped, 0 failed (Node 22: 4 skipped) |
| `npm run check` | 180 rows, 177 PASS, 3 SKIP | 182 rows, 179 PASS, 0 FAIL, 3 SKIP; new: `unit: log client`, `unit: open log` |
| `npm run ui` | 437 rows, 2 FAIL | the same 437, 2 FAIL (below) |
| First load (B-JS) | 116.7 kB | 116.7 kB |

- **A 62 to 65 MB log read while the fire hose writes it** (Edge, five times): 117 to 134 ms, 15 or 16 slices, the first after
  4 to 6 ms. The longest gap between two batches was 19 to 28 ms, against 17 ms without a read. A restart in the middle ended the read.
- **Failed in `ui`:** `terminal / B-LATENCY at B-RATE`, p95 20.6 ms of 20 (BL776, as before), and `find / a slow scan (20× slower
  CPU) shows its progress after 150 ms`. The latter failed in an older run too (L0), so the find area ran eight times on each
  build in mixed order: it failed 2 of 8 on the build before this step and 2 of 8 on this one (BL843). The bookmark's jump
  (BL842) failed 1 of 8 on each. In nine earlier runs of this build (one of them the full `ui`) the slow scan failed twice and
  "first match on screen" once, with 106 ms of 100; in the mixed runs it took 51 to 87 ms before and 51 to 84 after.
- **Faults:** 21 put in one at a time (12 in the client, 5 in the reading, 4 in the messages between). 20 failed a test at
  once; for the last, a file read before its handle is let go, the test was missing and was added.

- **A second `check`** (after the test below was changed): 1 FAIL of 182, `storage / B-COPY: a part per copy`, where the slowest
  copies to the disk took longer (p95 387 ms of 150, longest 1.35 s). Run alone three times it passed, with p95 86 to 124 ms. The
  copy's code and that check are the same files as before this step, so the disk was most likely busy then.
- **A race in the new test:** `client.test.ts` failed once, in a `verify` run, as its closing of the file depended on which timer
  came first. It now closes the file inside the worker, between two slices, and the test of the slices has a timer that gives way
  to messages. All 21 faults are caught by the final test, and 25 runs under 36 processor burners had no failure.

## Not checked

`perf`, `soak`, `background`, the real board, Instrument control's page (nothing it imports changed).

## Checked again by the coordinator (2026-12-30)

Types, `check:repo` and the unit tests on Node 22 (3,128, 0 failed, 4 skipped) pass. `npm run check` once more: 182 rows, 178 PASS,
1 FAIL, 3 SKIP. B-COPY passed (60 to 62 ms a part). The failure was `worker / CPU 4×: page and worker`, the harness's own calibration, with
3.30 where it wants more than 3.5; it failed on 2026-12-09 too, with 2.85 (BL844).
