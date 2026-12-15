# Instrument control: review 1 of the plan (2026-12-14)

An independent review of [plan.md](plan.md) at `71361515` by another Claude session (yotasage-github-io-f2), asked
for by the owner before any code. It read the plan, the measured docs, the Log hub's decisions and engine steps, and
the serial monitor's port and logger code; nothing was run, edited or sent to an instrument. The coordinating session
checked the findings that changed decisions against the docs and the code (hmc8012.md "Polling does not disturb
logging", lab-setup.md's state at the end of 2026-12-14, `ports.ts` `scan`, `journal.ts` `sessionLock` and `start`,
`hmcLog.ts` `hmcTimeMs`, engine-steps.md section 6, Log hub D84). The owner accepted every recommendation
(2026-12-14); the decisions are D32–D44 in plan.md.

| # | Finding | Kind | Decision |
| --- | --- | --- | --- |
| 1 | "Polling sees every reading" was not supported: only how often `FETC?` changed was measured; there is no reading counter, and polling at the ADC's own rate aliases (repeats, misses, stamps up to 200 ms late) | confirmed gap | D34 |
| 2 | Where the code runs decides whether a log survives a hidden tab: the journal needs a worker, and Edge froze a hidden tab with its worker after 900 s unless the page held a Web Lock | confirmed | D38, D27 amended |
| 3 | The serial storage is reusable as it stands for its core only; the live folder copy, the recovery offer and rotation live in the serial worker, page and logger | confirmed | D43 |
| 4 | Doing L0 and L1 first does not fit a day or two (about 70 files, the serial browser harness, B-JS at 119.4 of 120 kB) and disagreed with Log hub D84 | confirmed | D32 |
| 5 | Reconnect can swap two identical instruments (`ports.ts` takes back any free port with the same ids) | confirmed | D39 |
| 6 | The HMC formats are read unchanged only in one exact shape (date in the header only, three digits after the colon, no Stop Time or Actual Count in an append-only file, the 12 h back-step rule) | confirmed | D40 |
| 7 | The front-panel button cannot work while polling if any command locks the keys, and the docs disagree on that | confirmed contradiction | D41 |
| 8 | Polling an HMC8042 is not read-only: `INST:NSEL` changes the selected channel, which the supply may save | confirmed; wear plausible | D36 |
| 9 | `DATA:STREAM` is undocumented and unmeasured with queries or after a closed port | confirmed open items | D34 |
| 10 | A raw console contradicts read-only | confirmed | D35 |
| 11 | Pairing by the PC clock has a limit: free-running ADCs, windows up to about 100 ms apart at SLOW plus the poll interval | plausible | D42 |

Found sound: B1 is Web Serial only (no helper, no new dependency, nothing leaves the device); the inbox driver, the
hub costing nothing and identifying by the serial in `*IDN?`; polling not disturbing the meter's own log at the
measured rates; the journal's crash safety and that it takes any bytes; `hmcLog.ts`'s header date and midnight rule;
storage size for day-long runs.
