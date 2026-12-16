# Instrument control: review 2 of the plan (2026-12-14)

A second review, by Gemini 4 Neon at the owner's request, of [plan.md](plan.md), [notes-B1a-R0.md](notes-B1a-R0.md),
the first step's brief and the code at `0d6bc7ed`. The planning session checked each finding against the code (9
confirmed, 2 plausible); the owner approved all eleven (2026-12-14). The decisions are D45–D55 in plan.md. The raw
answer stays outside the repo, on the owner's laptop.

| # | Finding | Kind | Decision |
| --- | --- | --- | --- |
| 1 | D34's hold rule, taken literally ("keep when about 1.5 periods have passed, stamped at arrival"), keeps 2 rows per 3 ADC readings on a flat value and stamps them late, failing D34's own check bar | confirmed | D45 |
| 2 | A console that passes anything ending in `?` passes compound lines (`*RST;*IDN?`) | confirmed | D46 |
| 3 | `PortManager` resumes a port on `connect` by itself (`ports.ts:32`, `:134`) and `SerialLink`'s `onChunk`/`onEvent` are fixed at construction (`port.ts:172`), so a resumed link feeds the old driver before `*IDN?` is asked | confirmed | D47 |
| 4 | A frozen HMC8042: `port.close()` waits for an in-flight write that never finishes (`shut()` at `port.ts:412–444`), so closing may never return (the reviewer's mechanism, `releaseLock()` throwing, was wrong; the hang is real) | plausible | D48 |
| 5 | `downloadEntry` is for an entry "after the journal released it" (`download.ts:57`); the sync handle is released in a later flush (`journal.ts:288–332`) | confirmed | D49 |
| 6 | A date in a file's name stops `lib/inl/logs.ts` `groupParts` joining a run across midnight and reloads | confirmed | D50 |
| 7 | The Screen Wake Lock is released whenever the document is hidden, and Edge discarded background tabs that held a Web Lock (Log hub findings.md) | confirmed | D51 |
| 8 | A supply file with only all-blank rows is refused: `hmcLog.ts` drops them, then throws on fewer than 2 rows (`hmcLog.ts:455`); master off is the owner's normal state | confirmed | D52 |
| 9 | `SerialLink` polls `getSignals()` every `signalPollMs` (default 1000); 0 becomes `setInterval(…, 0)` (`port.ts:583`) | confirmed | D53 |
| 10 | `check:repo` only requires that a referenced `ogImage` exists (`check-repo.mjs:454–501`) and `PageHead` defaults to `/og/home.png`, so B1a needs no OG image (review 1 was wrong on this) | confirmed | D54 |
| 11 | The connections policy's E1 (`docs/connections/policy.md:107`) will allow `navigator.locks` only in the tab-to-tab bus and `lib/logging/` | plausible | D55 |

Found sound: no server and no new dependency; the journal reused with a `bench/` root; the HMC header, date and
midnight handling; pairing by the PC clock with the stated limit; the polling safety of both models; the USB hub; the
full `FETC?` precision in the rows. The review also prefers putting `INST:NSEL` back at the end of every poll cycle
(the way of notes-B1a-R0.md §2) over restoring it only on stop; D48 takes that in.
