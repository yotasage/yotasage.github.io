# Serial monitor: notes from S4d (newest lines first, 2026-12-09)

## What changed

- find.ts: `Search`, `FilterView` share `Scan`: scanned lines are one stretch `[scannedFrom, scannedTo)` from `from`
  (default the newest); a step scans new lines, then goes back block by block (`LineList.prepend`). `Search.nearest`
  going back extends the search (no second scan).
- `prepend` takes from `LineList.dropped`; page lists start at `ROWS_BASE` (2⁴⁰). queries.ts sends `pre` beside
  `add`; client.ts applies it. `filter(source, filters, from?)` can start at a paused view's top line.
- window.ts `sync`: rows added at the top keep the rows in sight. Page code unchanged; useReading may pass
  `v.following ? undefined : v.topLine()` as `from`.

## Measured (`npm run ui` area find, 4 runs, shared machine)

| Row | S5b | S4d |
|---|---|---|
| Filter first rows | 77–193 ms (2 of 4 ≤ 100) | 59.8–62.3 ms (4 of 4) |
| Filter all | 194–244 | 145–194 |
| Find first match | 77.6–94.8 ms | 57.9–80.4 ms |
| Find all | 84–145 | 75–80 |

Area terminal PASS; `npm run check` 145 PASS; tests, typecheck pass.

## For the coordinator to merge

**decisions-build-2.md:**

| D135 | **Find and filter scan newest first:** the scanned lines are one stretch from the newest line (or `from`, a paused view's top line); new lines first, then back by blocks; `nearest` going back extends the search | Chosen 2026-12-09 | First rows 60–62 ms |
| D136 | **Lists grow at both ends:** `QueryUpdate.pre` carries entries in front; `LineList.prepend` takes from `dropped`, so every entry keeps its row; page lists start at `ROWS_BASE` = 2⁴⁰; the view keeps the rows in sight when rows are added at the top | Chosen 2026-12-09 | A paused view stays still |

**plan.md:** `S4d | Filter and find scan the newest lines first | Done 2026-12-09 (notes-S4d.md)`

**Files:** lib/serial/{find.ts, find.test.ts, client.ts}, lib/serial/worker/{queries.ts, protocol.ts, core.ts},
lib/serial/view/{window.ts, window.test.ts}, notes-S4d.md.
