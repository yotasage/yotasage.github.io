# Gemini 4 Neon's review of O4 (the feed page's daily window), 2026-12-18

Reviewer: Gemini 4 Neon, thought level high, read-only, on commit `a9984dc2` (feed-gen.mjs, feed-run.mjs,
feed-worker.mjs, feed.js, feed.html, test-feed.mjs, ui.mjs). It ran `node test.mjs --only g` (pass). What it found
and what was done:

| # | Severity | Finding | Done |
|---|---|---|---|
| 1 | must-fix | With no window, the page's plan said GB a day 1,000 times too high (`rate * 0.0864`). | `rate * 86400 / 1e9`. |
| 2 | should-fix | A time in the address that a time field does not take (`7:05`, `24:00`) left the field empty, so the tab would run at the full rate all day without a word; `10:00:00` was shown but refused by `dayMs`. | The address's times are read by `dayMs` (now also with seconds) and written back as `HH:MM`; a time that is not one, only one of the two, or equal times: the plan line says so in red and Start stays off. |
| 3 | should-fix | `dayMs` took `24:01` to `24:59` and wrapped them past midnight. | Hours 00 to 23 only. |
| 4 | should-fix | ui.mjs: the wait limit came from the quick run time, shorter than a window run; the window's minute was placed before the receivers and the browser had started. | The limit follows the longest run; the minute is placed just before the tabs open. ui.mjs also checks that the page ran with its window and ended. |
| 5 | should-fix | Tests: no window across midnight in `makeSchedule`, nothing at three weeks, no exact edges, no `startRun` with a window, no `24:30`. | test-feed.mjs: across midnight over 21 days (minute sums, never falling, `timeOf` at the far end, rates exactly at the edges with fractional ms), `startRun` with a window on a fake clock, `dayMs` cases. |
| 6 | nit | `light=0` became 2 but `0.5` became 1. | Read explicitly: empty is 2, anything else at least 1. |
| 7 | nit | `dailyWindow(NaN, …)` was a window; `inside()` could flip up to 1 ms early for fractional times; `startRun`'s `local0` fallback was off when a caller gave an earlier `t0`; `timeOf`'s first guess ignored a light rate above the full rate. | All four fixed (`inside` by the time of day itself). |

Its note on resume times: the tab counts a resume at its first `ACK`, so a drop outside a window reads up to a minute
longer (the next line comes once a minute). Not changed in the tab (the rule is the same as in every earlier run);
GUIDE.md's pass list says to read those resumes from the receiver's connection times.

After the fixes: `test.mjs --only g` and `ui.mjs --quick --only edge` pass (window runs: 5,520,128 B, exactly a
minute at 92 kB/s, nothing lost, duplicated or corrupt).
