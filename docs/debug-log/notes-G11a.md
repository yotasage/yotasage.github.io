# Notes of step G11a: R4's analysis scripts read format 2 (2026-12-18)

Part of G11 ([plan.md](plan.md)): `scripts/harness/bench/analysis/` reads format 2 (G6b) besides format 1 (R4).

## What changed

- **`debugread.mjs`** (new): the shared reader. `kindOf` tells a file by its first line (`format 1`; `format 2,
  events|trace|capture`; `format 2` alone, both in one file; `debug capture, format 2`, capture.ts's default header),
  or for a part without a header by its name (`_trace(-n).txt`, `capture-…`). `session(paths)` adds an events file's
  trace by its exact name beside it (`<stem>_trace.txt` or `.txt.gz`; no search). `lines` reads `.gz` through gunzip.
  `parseDetails` and `TraceReader` port `expand`'s rules from lib/debuglog/trace2.ts (streaming, per key: `reply`,
  `timeout`, `send`, `same` with its `from`; unplaced `same` lines counted); `tuplesOf` gives expand's tuples back.
- **`lat.mjs`**: one path for both formats. Format 1's output is byte-identical. Format 2: `same n=…` counts as n
  replies; after the per-instrument blocks a "folded repeats" block (repeats, `same` lines, slowest `max_ms`, folds
  whose `max_ms` reaches the threshold); a note when the threshold is under the trace's `slow_ms`; each capture file
  reported alone (its begin and end lines, its replies and slow ones). `--json` for checks.
- **`split.mjs`**: format 1 path unchanged. Format 2: `rest.txt` = the events file whole, the trace's timeouts put in
  by time; per file its lines, the trace's jumps (not the events': they are sparse, and their `dropped` lines name every
  cut), lines by kind, exchanges (replies, folded, timeouts, writes = `send` lines less `send=above`) and the count
  format 1 would have had (2 × replies + timeouts + writes), the `# trace` comments, the events' `dropped` lines and
  capture line counts, each capture's begin and end.
- **`dut.py`, `temps.py`, `windows.py`**: they read the meters' and T6's data files, not the debug log, so the format
  does not touch them. They now take another run's file names as `name=file` arguments (`A`, `B`, `socket`, `room`,
  `T6`), `windows.py` also `date=`, `cold=`, `warm=`, `event=`; defaults R4's.
- **`fixture.mjs`, `check.mjs`** (new): one synthetic tuple stream (4 meters, ~38 polls/s, 8 min, reading changing
  5/s, state poll every 2 s, a write a minute, 50–60 ms replies that fold and 60–100 ms ones that do not, three host
  stalls on all four, two timeouts with `SYST:ERR?`, a 3-minute trace part dropped at quiet boundaries) written as
  format 1 and as format 2 by the lib's own `Trace2Writer` (tsc into a temp folder; ticked every 3 s, `reset` at each
  part) with a `dropped` events line and a 60 s unfolded capture; also with the trace gzipped. `node check.mjs`: 20
  checks, all pass (~8 s).

## Checked

- Fixture: `lat.mjs` text of format 2 starts with format 1's whole output; at 60 ms replies per instrument and every
  slow reply (time, ms) equal; at 50 and 8 ms format 2 lists only replies format 1 lists and the missing ones (46 at
  50 ms) are within the folds it flags (202 repeats). `split.mjs`: format 1's 87 544 send and reply lines = format 2's
  count, the same 180 s jump, the `dropped` line, `rest.txt` the same 25 lines in order, gzip the same. The port reads
  the trace (87 546 tuples) and the capture exactly as `expand`. Every source reply comes back in order: 6 948 in full
  to the ms and 0.1 ms, 36 813 folded, each no slower than its `max_ms`. The capture's replies and slow ones are the
  source's in its window.
- **What a fold cannot give back**: each repeat's own latency (bounded by `max_ms`, < 60 ms) and its own time (spread
  evenly after the key's line before: 0.7 ms off on average, at most 40 ms here, where a state poll or a slow reply
  sits inside the span). The count, command, text and order are exact.
- R4's `InstrumentControl_debug_2026-12-17_015243.txt` (208 MB, read where it is): `split.mjs` and `lat.mjs` outputs
  and `rest.txt` byte-identical to the scripts before this step (jump 01:59:35 → 10:56:00; 2 654 180 lines, 2 652 591
  SCPI; the 11:37:01.709 stall on all four), as in notes-R4.md. `temps.py`, `dut.py`, `windows.py` (Python 3.11,
  numpy 1.26, matplotlib 3.8, already installed) on R4's folder: output and `A_dI.npy` identical before and after.

## Open

1. If G9's download joins captures into the events text, the scripts must cut those sections out (a capture's own
   `capture-begin` has `id=`, the events' `name=`); today captures are separate files, reported apart from the trace.

## For the coordinator to merge

- modules.md (harness): `scripts/harness/bench/analysis/debugread.mjs` — the scripts' debug-log reader, format 1 and
  2 by header, an events file's trace by exact name, `.gz`, `expand`'s rules ported (`TraceReader`).
  `fixture.mjs` — synthetic format-1 and format-2 sessions from one tuple stream (lib's `Trace2Writer` through tsc).
  `check.mjs` — the scripts on both formats, the port against `expand`, every source reply found again.
- plan.md G11: part a done (`node split.mjs <events> <out>`, `node lat.mjs <events>`); open point 1 waits for G9.
