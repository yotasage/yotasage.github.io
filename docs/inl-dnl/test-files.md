# INL & DNL analyser: test files

## The owner's logs (read where they are, never copied into the repo)

`E:\OneDrive - NTNU\MEAS\A0.CSV` and `E:\OneDrive - NTNU\MEAS\B0.CSV` (owner, 2026-12-07). `A1`, `B1`, … may come later
in the same folder as continuations: read them by exact name (`A1.CSV`, `A2.CSV`, …, stopping at the first missing
number), never by listing the folder (OneDrive, CLAUDE.md).

First look (coordinator, 2026-12-07; **Measured** with a scratch script, threshold 5 mV between readings):

| | A0.CSV | B0.CSV |
|---|---|---|
| Instrument | R&S HMC8012, DCV, ADC rate Slow, 10 MΩ, interval 1.000 s, mode Unlimited | same |
| Size, readings | 3 392 533 B, 141 046 | 3 361 187 B, 140 074 |
| Header date, start, stop | 2026-12-05, 14:59:32 → 06:10:17 (two midnights: ends 2026-12-07) | 2026-12-05, 23:18:38 → 14:13:11 (ends 2026-12-07) |
| Timestamps | `hh:mm:ss:mmm`, every step 1 s ± 50 ms, no gaps | same |
| Flags | 704 `Overrange`, 2 `Clipped` (mostly at the start) | 38 `Overrange`, 1 `Clipped` |
| Range of values | −6.061 … 0.000 V | −6.063 … 0.000 V |
| Staircase | 0 V → −6.06 V (falling), about 63 levels of about 97 mV, dwell 1349–1350 s, then repeats; about 1.6 runs; about 1400 s of other levels before the first run | −6.06 V → 0 V (rising), same levels and dwell, about 1.6 runs |
| Step sizes | mostly 94–98 mV; about 76 mV between −2.99 and −3.07 V (mid-scale: a major-carry step) | same pattern |

L0 completes this table (exact level counts per run, settling, drift of a level between runs, partial runs).

## Generated fixtures

See [performance.md](performance.md) "Fixtures": made by `lib/inl/synth.ts` with a known INL and DNL, written by the
harness into a git-ignored folder.
