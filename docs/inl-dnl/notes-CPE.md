# Checkpoint E: the engine on the owner's logs

Coordinator (Claude Code), workstation, 2026-12-08, after L5 (`73cf948`). `npm run check` in `scripts/harness/inl`,
all checks passed; numbers from its print. Flagged readings left out (D11); A = P, B = N (D18, D22).

## What the engine finds

| | A0 (P) | B0 (N) | A − B (matched in time) |
|---|---|---|---|
| Readings, flagged | 141 046, 706 | 140 074, 39 | 139 203 paired readings, skew median 1 ms |
| Edges, long visits | 149, 104 × 1349–1350 readings | 147, 104 × 1349–1350 | 147 of 147 edges coincide |
| Schedule | 1349.81 s | 1349.81 s | — |
| Levels, codes | 64, 0…63 | 64, 0…63 | 64, P's codes; N mirrors k ↔ 63 − k in 100 % of 142 visits |
| Runs | fast 10 s 63→24, full 63→0, partial 63→24 | fast 0→40, full 0→63, partial 0→39 | — |
| Clock | reference | 8 h 02 min 53.002 s ahead; rate +1.96 ± 0.73 ppm not significant (0.27 readings); residual 0.45 rms | — |
| LSB terminal / best fit | 96.1762 / 95.9804 mV | 96.1895 / 95.9993 mV | 192.3657 mV |
| Max \|DNL\| | −0.207 ± 0.0052 LSB at 31→32 | −0.204 ± 0.0046 at 31→32 | −0.206 ± 0.0049 at 31→32 |
| Max \|INL\| terminal | −0.106 ± 0.0027 at 32 | −0.108 ± 0.0030 at 32 | +0.104 ± 0.0035 at 31 |
| RMS DNL | 0.0333 | 0.0325 | — |
| Monotonic | yes | yes (inverting on P's codes) | yes |
| Bit weights b0…b5 (LSB) | +0.016 +0.023 +0.019 +0.030 +0.013 −0.105; 97.1 % of INL | +0.016 +0.022 +0.018 +0.031 +0.015 −0.103; 96.0 % | b5 −0.104; residual rms 0.9 mLSB |
| Run 2 − run 1 | up to 0.92 mV (code 31); b5 +0.96 mV | median −0.88 mV, up to 1.35 mV; b5 +0.63 mV | b5 +1.59 mV |
| Common mode | — | — | median −3.02990 V, range 1.09 mV |

± is one standard uncertainty (D23); the 95 % interval uses Student t with the run-to-run degrees of freedom and is
much wider with two runs (A's max DNL ± 0.066 LSB, k 12.7). numpy (`ref.py`) agrees within 4.3e-10 relative.

## Timing (engine, this thread)

Both files to the full result 0.19 s (B-OWNER 1.5 s); line kind change 33 ms (B-SETTING 100 ms); step threshold
change 90 ms (B-REDETECT 300 ms); 1 M synth 0.64 s and 10 M 2.4 s in a worker; main-thread delay ≤ 16 ms.

## What this means for the page

- The interesting facts are the mid-scale step (bit 5) and its move between runs: the page should make the bit-weight
  view and "run 2 − run 1" easy to reach from the DNL chart (L8, L13).
- With two long runs the 95 % interval is about 13 × the standard uncertainty: the page shows the 95 % interval by
  default with the degrees of freedom in its tooltip, and says that another run narrows it.
- The ideal line needs the DAC's full scale (open question for the owner); without it the page shows terminal and
  best fit only and offers to type bits and full scale.

No decision changed at this checkpoint.
