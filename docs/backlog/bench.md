# Backlog: Instrument control (the bench)

Wanted, not scheduled, for Instrument control (`/instruments/main`; plan in [../bench/plan.md](../bench/plan.md)).
Ids and rules in [../BACKLOG.md](../BACKLOG.md).

| ID | Tool | Item | From |
|---|---|---|---|
| BL511 | Instrument control | Review 3's finding 5: about one start in 250 writes the meter's first reading twice (0.4 % of starts, never a missed one). The fix is to skip the held-value tracker's re-centring until the first change narrows the bounds, which touches every path of the tracker (`lib/bench/drivers/hmc8012.ts`); wait for the owner's decision on the held-value rule (D61), which may replace the tracker | review-3.md, notes-X6.md, 2026-12-16 |
| BL513 | Instrument control | The port scan's own `getPorts()` has no time limit (`lib/bench/worker/scan.ts`): one that never answers holds up every later scan. Race it against a limit as closing a link is (D48) and mark the scan as not answered | notes-X7.md, 2026-12-16 |
| BL514 | Instrument control | D72: the events kept between two runs (`EventLog`'s kept lines, at most 20 000) are lost when the tab dies before the next run. Write them also to `pending-events.txt` in the session folder (a sync handle flushed with the store), remove it once they reach an events file, and have recovery turn a left one into an events file. Left out of K1 for room (it touches `lib/bench/log/store.ts`, `events.ts` and the recovery) | notes-K1.md, 2026-12-16 |
| BL515 | Instrument control | The folder copy (K2) leaves two edges: Delete of a file while its join or save to the folder runs (the join may then fail, the file being gone from OPFS: refuse Delete while a `copy` wait runs for it), and no events-file lines for the folder (set, refused, reconnected, cleared, a save), so a run's events file does not say where its files were copied. Both small; left out of K2 to keep the step to D68's scope | notes-K2.md, 2026-12-16 |
