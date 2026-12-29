# Notes from step G12: status questions folded on their own (2026-12-29)

The owner's nine-day run (R5, [../bench/notes-R5.md](../bench/notes-R5.md)) filled the trace's 200 MB in 7.2 days:
1.8 GB of text kept, 1.16 MB/h stored. Every event and all 157 captures were kept. Of the text, 60 % was the two DC V
meters' readings and about 25 % the status questions (`DATA:LOG:STAT?`, `CONF?;ADCR?;…`, the null, `SYST:ERR?`), every 1.5 to
2 s, whose answers hardly ever changed. Each also ended the readings' fold, so it cost a `same` and a full reading more.

- **Readings** are the commands with `FETC`, `READ` or `MEAS` in them, also inside a line of several (the supply's).
  They fold as before (G6a). **Every other query** has a reference and a fold of its own, per instrument and command.
- An unchanged answer writes nothing and leaves the readings' fold open. The fold is a line of its own,
  `same  n=30; max_ms=7.2; cmd=SYST:ERR?`, written when the answer changes or is slow, at a timeout, a write, a new
  part and the end, and every 60 s (`statusFoldMs`; `status_fold_ms` in the trace's header).
- An answer written in full ends the readings' reference, so a `same` line **without** `cmd` still means the
  instrument's last `reply` line, and older files read as before. At most 32 commands an instrument are remembered.
- **What it loses:** where between the readings each unchanged status answer came (they are spread evenly).
- Readers: `expand` in `trace2.ts` and `TraceReader` in `scripts/harness/bench/analysis/debugread.mjs`.

| Trace | Before, gzip | After, gzip | 200 MB holds |
|---|---|---|---|
| R5, 33.2 h of it (19.8 million replies) written again | 1.21 MB/h | 0.78 MB/h (36 % less) | 6.9 → 10.7 days |
| G6a's synthetic one, four DC V meters | 1.48 MB/h | 1.32 MB/h (11 % less) | 5.6 → 6.3 days |

Every reply's text and count came back the same from R5's. The figures leave out what a new part costs (each reply
once in full).
