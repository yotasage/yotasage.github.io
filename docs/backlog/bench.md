# Backlog: Instrument control (the bench)

Wanted, not scheduled, for Instrument control (`/instruments/main`; plan in [../bench/plan.md](../bench/plan.md)).
Ids and rules in [../BACKLOG.md](../BACKLOG.md).

| ID | Tool | Item | From |
|---|---|---|---|
| BL511 | Instrument control | Review 3's finding 5: about one start in 250 writes the meter's first reading twice (0.4 % of starts, never a missed one). The fix is to skip the held-value tracker's re-centring until the first change narrows the bounds, which touches every path of the tracker (`lib/bench/drivers/hmc8012.ts`); wait for the owner's decision on the held-value rule (D61), which may replace the tracker | review-3.md, notes-X6.md, 2026-12-16 |
| BL513 | Instrument control | The port scan's own `getPorts()` has no time limit (`lib/bench/worker/scan.ts`): one that never answers holds up every later scan. Race it against a limit as closing a link is (D48) and mark the scan as not answered | notes-X7.md, 2026-12-16 |
