# Step G1: the shared core (notes)

Built 2026-12-17 on `bench-ui`: `lib/debuglog/` (module map: [modules.md](modules.md)). No page, React, CSS or words;
no file under `components/`, `styles/`, `lib/ui/` or `lib/bench/` changed. `tsconfig.strict.json` includes
`lib/debuglog/**/*`.

## What was built

- **Recorder** `DebugLog` (`record.ts`) on an injected `DebugClock` (`clock.ts`: monotonic, wall, timer). Off until
  `start`; `isOn(category)` is the cheap check. Lines in the events file's shape with a header (tool, format 1,
  columns, clock pair, categories, `# meta:` lines). Batches every 3 s, at 1 MB of waiting text and at stop; each
  write and flush of its own is timed and one over 20 ms is a `slow-write` / `slow-flush` line in its own category
  `log`, also in the summary. A clock pair every hour and after a clock jump. The summary (`summary()`,
  `summaryLines()`) is written as `# ` lines at stop.
- **Sinks** (`sink.ts`): `RingSink` (memory) and `PartsSink` over a `PartDir` (`part-1`, `part-2`, …; cap 200 MB by
  default, parts of a twentieth of it). Past the cap the oldest part **but the first** is removed (the first holds the
  header and the environment), and the recorder writes a `dropped` line (`bytes`, `total_bytes`, `cap_mb`).
- **Relay** (`relay.ts`): `DebugRelay`, a recorder for the page that posts lines as plain arrays to the worker's
  `DebugLog.take`; `page` and `errors` lines at once, others once a second.
- **Probes** (`probes/`): lag, clocks, page, computer, otherTabs, environment, errors, idle; `pageProbes()` and
  `workerProbes()` make them from the globals. storage, links and scpi are declared only (G2's).

## Decisions

1. **One session per DebugLog and sink.** `start` after `stop` returns false; G3 makes a new DebugLog (probes can be
   handed to it again). Keeps restart edge cases (sink reopened, parts renumbered) out of the core.
2. **The first part is never dropped** by the cap, so a capped file still opens with its header, environment and
   start; the `dropped` line marks the gap.
3. **A lag line's time is when the tick was due** (the hold-up began at most one period before it); details
   `late_ms`, `period_ms` and, in a page, `hidden`. A 4.3 s hold-up is one line of 4200–4300 ms.
4. **Hidden pages**: browsers hold a hidden page's timers to once a second (once a minute after 5 minutes in
   Chrome), so with `hidden()` true a late tick gets a line of its own only past 1100 ms; the minute line counts
   them all. Otherwise a background tab would write a line a second all night. The worker's heartbeat has no
   `hidden` and logs every tick over 50 ms.
5. **Four columns**, as the events file; the category is not a column (kinds name it: `late`, `lag-minute`,
   `clock-jump`, `cpu-pressure`, `locks`, …). Booleans are `yes`/`no`, unknowns `?`, numbers rounded to 3 decimals.
   A value with `;` or `"`, an empty one or one with outer spaces is quoted (`ua="… (Windows NT 10.0; Win64; x64) …"`).
6. **A clock jump writes the new pair before its line**, so the jump line's own time is read against the new pair.
7. **Errors**: message and `file:line:col` only (no stack), at most 60 lines a minute, the rest counted
   (`errors-suppressed`). The probe never calls `preventDefault`.
8. **`meta` goes in the header even when `environment` is off**: it is what the tool passes (commit, page,
   settings), so G2/G3 decide what is in it. The browser and computer are the environment probe's.
9. **Which probes run where** (`pageProbes` / `workerProbes`): page: lag (with visibility), page, computer (battery
   and heap exist only in a page), environment (screen), errors, idle; worker: lag, clocks, otherTabs, errors. Each
   class is exported, so G2/G3 may pick differently.
10. A failed sink write loses that batch (counted as `failed_bytes` in the summary, a `write-failed` line); the
    recorder never throws to its callers, and a probe that throws at start gives a `probe-failed` line.

## Tests

`lib/debuglog/record.test.ts` (13) and `probes.test.ts` (8), Node 22.24.0: **21 of 21 pass** (about 0.5 s), all on
the fake clock. They cover: off records, writes, listens and times nothing (every probe registered, events fired,
10 minutes advanced, a relay too); the header and line format with its escaping; a 4.3 s hold-up as one line within
100 ms of 4300; the minute counts over 50/250/1000 and the worst; a hidden page; clock jumps (and a hold-up that is
not one); the cap dropping `part-2` and keeping `part-1`, with the `dropped` line; the ring's cap; a slow write and a
slow flush; a failing sink; stop removing every listener and timer of every probe (pressure disconnected, idle
aborted) and nothing written after; categories changed while on; the relay; each probe with its API present and
absent (or refusing); and `pageProbes()`/`workerProbes()` in Node, where most globals are missing.

`npm run typecheck` and `npm run check:repo` pass (Node 22).

## For G2 and G3

- **G2's `PartDir` over OPFS must be lazy**: create the folder and files in `create`, never in its constructor, so
  nothing is in OPFS before the click. In the worker a `PartFile` can wrap a sync access handle (write at its end,
  `flush()`, `close()`); `remove` must close nothing (the sink closes a part before it moves on) and can be async.
- G2's storage and links lines: check `log.isOn('storage')` before timing anything, so the flag costs one boolean
  while off; use `log.track('storage', 'flush_ms', ms, t)` for the summary's worst.
- The worker's `ErrorsProbe` listens on the worker's global; the page's on `window`. The relay sends `page` and
  `errors` lines at once, so a `pagehide` line goes before the page is gone; G3 may still call `relay.flush()` there.
- **Reload keeps it on (owner's answer 2):** after a reload the page makes a new DebugLog; whether it continues the
  same parts (a `PartsSink` would need a starting number) or starts a new file is G3's choice. The core starts a
  new file.
- `navigator.locks.query()` is the only Web Locks call (no lock is taken). When the connections policy's E1 check
  lands (`navigator.locks` allowed only where listed), `lib/debuglog/probes/otherTabs.ts` must be on its list.
- The page's heartbeat in a background tab is throttled by the browser by design; G4 should read the worker's lag
  lines for hold-ups and the page's to see the throttling.
