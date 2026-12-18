# Instrument control: backlog batch 3 (BL524, BL531), 2026-12-17

On `bench-ui-c7`, simulated instruments only; `REAL_ACTIONS_ALLOWED` stays empty.

## BL524: kept events survive a dead tab

- `lib/bench/log/pending.ts`: `PendingEvents` (`store.pending`) appends each kept line to `pending-events.txt` in
  the session folder through its own sync access handle, made on the first kept line (a page only looked at leaves
  no file; lines wait in memory until the handle is ready). Flushed at most once per the store's `flushMs` (1 s).
- Cost, chosen: append, never a rewrite per line. Past `PENDING_MAX` the oldest go from memory but the file keeps
  growing until it holds 2 × 20 000 lines, then it is rewritten once with the kept ones and a `# dropped=<n>` line:
  one rewrite per 20 000 events. Recovery keeps the last 20 000 and says how many were not kept.
- `EventLog.start` cuts the file to nothing (`truncate(0)`, same handle, no wait) right after writing the kept
  lines into the events file, so a line is never in both; the store's shutdown closes the handle and removes the
  empty file. Truncating instead of removing keeps the handle for the next pause without an async reopen.
- Recovery: the worker's boot makes its `EventLog` before recovery and calls `recoverPending` after
  `recoverFiles` and before `tidy` (which removes any file no manifest lists). A dead session's file becomes an
  events file of the new session (`EventLog.adopt`: the two head lines, a `#` line naming the dead session, the
  lines with their own times; no clock pair, start or stop line, no new kind), then it is removed.
- Left: the kept lines reach the events file through the journal; if its handle were not yet ready they would
  wait in its memory for a moment after the cut (the journal keeps a spare handle ready, so normally not).
- Browser: no flag covers recovery of events alone (f2/f4 are in the full run only), so `--deck` was run (55
  passed); `--m2` keeps events between its runs in real OPFS with no console error.

## BL531: time left on the front's line and the phone's strip

- `StopTag` in StopAfter.tsx ticks by itself each second (a small component; the memoised FrontPanel does not
  re-render). `FrontStop` reads the run's stop from `RunStopContext` (BenchTool), so no prop goes through
  InstrumentsView and BenchDeck; it shows the instrument's own or the run's, whichever comes first, while it logs.
- The strip shows the run's or the next instrument's ("Next stop in", its name in the title). Words in full made
  the strip two lines at 390 px, so it is `compact`: a timer mark and the time, the words for screen readers.
- FrontPanel.tsx is 35.5 kB. Check t9 in check-m2.mjs (front, strip, 390 px, strip height ≤ 72 px).
