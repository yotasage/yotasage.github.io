// A log clock's inverse (pairClocks.ts, K1), in a file of its own (K13a) so the page's log panel (LogsPanel.tsx) loads
// it without the group clock fits, which only the engine uses. Framework-free.
import type { LogClock } from './types';

/** The inverse: if `c` takes log X's times onto log Y's clock, the result takes Y's onto X's. */
export function invertClock(c: LogClock, firstMs = 0): LogClock {
  if (c.ratePpm === 0) return { offsetMs: -c.offsetMs, ratePpm: 0, refMs: null, auto: c.auto };
  // About X's reference instant mapped onto Y's clock (m + o), where the offset is again −o: exact, no cancellation.
  const k = 1 + c.ratePpm * 1e-6;
  const m = c.refMs ?? firstMs;
  return { offsetMs: -c.offsetMs, ratePpm: (1 / k - 1) * 1e6, refMs: m + c.offsetMs, auto: c.auto };
}
