# Smith chart – notes of BL704 (the loaded Q beside a top of |Γ|, the sweep check with other seeds)

Done 2026-12-23. `lib/smith/sweep.ts` (`loadedQ`), `scripts/harness/smith/check-sweep.mjs` with the brute force moved
into `sweep-brute.mjs`, one line of `check.mjs`.

## What was wrong

The row listed five circuits where the sweep's figures and the check's brute force disagreed with other random
streams than the check's own. They were three different things.

| Case | Which side was off | Why |
|---|---|---|
| Seed 3, circuits 79 and 117: another minimum taken for the loaded Q | **The tool** | f0 lay 0.012 % and 0.010 % from a top of \|Γ\|, inside one segment of the trace. `loadedQ` started from the lower of the two samples around f0, which was on the other side of the top, and walked away from f0's own side: to the band's start (circuit 79: "Q at most 0.35", both ends open) where the minimum downhill of f0 is at 4.20 GHz, Q at most 2.03 |
| Seed 2, circuits 132 and 184: the minimum 2e-4 of f apart | **The check** | \|Γ\| above 0.9999 over the whole band. Near the minimum \|Γ\|² changes by less than its rounding noise (about 1e-15) from one brute-force sample to the next, so the brute force's walk stopped on noise, 9e-14 above the minimum the tool had found |
| Seed 6, circuit 82: an edge 9e-9 of f apart | **The check** | \|Γ\| between 1 − 5.5e-9 and 1 − 2e-8 over the whole band, the threshold in between. \|Γ\|² crosses the level with a slope of 2e-8 per unit of relative frequency, so its noise of 5e-16 moves the crossing by about 2e-8: two correct bisections ended 9e-9 apart, against a tolerance of 1e-9 |

## The tool's rule now

The minimum nearest f0 is the one **downhill of f0 itself**. `loadedQ` compares |Γ(f0)|² with the samples either
side of f0 (the next ones out when f0 is a sample, as in the page's default band, whose middle point is f0):

- lower than both: the minimum is between them, polished from f0;
- higher than both: f0 is on a bump between them; the bump's top is found by golden-section search and the walk goes
  to the side of it that f0 is on (f0 at the top itself, to the rounding of |Γ|²: the lower sample);
- else towards the lower sample, as before.

From there downhill along the samples as before, the minimum polished between its neighbours but only on f0's side
of f0. Results change only for an f0 within one segment of a top of |Γ| (and in the last digits where the polish now
has a narrower bracket). The rule "f0 itself when it is as low as the minimum" is unchanged.

Not changed: with f0 within about 1e-7 of a top, the side is decided by rounding (|Γ|² is level there). Any rule
jumps somewhere; the check counts these and accepts both ways.

## The check now

- **A minimum is a stretch, not a point.** The brute force's walk goes on while a sample is within the noise of the
  lowest so far, and every frequency whose |Γ|² is within the noise of the minimum counts as that minimum. The tool's
  point must be in that stretch, be a point it evaluated and be as low to the noise; the half-power edges are then
  bisected by the harness from the tool's point. For a sharp minimum the stretch is the two brute-force steps around
  it, tighter than the four steps allowed before.
- **The noise is measured**, not assumed: the largest second difference of |Γ|² over 17 frequencies 1e-11·f apart
  (`noiseAt`), times 4. On the circuits above it is 0.3e-15 to 1.7e-15 whatever the spacing (1e-13 to 1e-8).
- **An edge is known to the noise over the slope** (`edgeTol`): 1e-9 + 4·noise/slope, never more than one brute-force
  step. In seeds 1–12 (2,400 circuits) 5 edges of about 5,200 needed more than 2e-9, the worst 1.65e-7 (seed 6,
  circuit 82).
- **Sixteen fixed cases** ("sweep loaded Q beside a top"): the two circuits of seed 3 with f0 moved to either side of
  the top by 1e-5, 1e-4 and 1e-3 of f, and with f0 a sample of a linear band 1e-4 from the top. Each goes through
  the whole brute-force comparison, and the side of f0 the minimum is on is checked by itself.
- **Other seeds** ("sweep other seeds"): the random parts again with seeds 1–4, all but the brute force in full, 10
  of the 200 circuits each against the brute force. With the fixed cases that is 56 brute-force sweeps more than the
  200 before: about 10 s with Node 26 and a minute with Node 22, which runs the brute force five to six times
  slower on the same PC (226 s against 41 s for the 200 circuits; it did before this step too).
- **One stream, one seed, run alone.** Every random case of a pass comes from one stream; a failure ends with the
  seed and the command. `npx tsx check-sweep.mjs 3` runs everything but the timing with seed 3 (also `1-12` or
  `1,5,9`), `npx tsx check-sweep.mjs 3 79` only circuit 79 against the brute force, with the circuit and band printed
  (5 s). The stream is drawn from the same way whatever is left out, so circuit 79 of seed 3 is always the same
  circuit. In `check.mjs` the first pass still draws from the stream all its files share (so the files after it see
  the numbers they saw before); its seed is that stream's state where the sweep checks start, printed with a failure,
  and it changes when an earlier file draws more or fewer numbers. The generator is check.mjs's, which gives the same
  numbers as `rng` of `lib/serial/page/colorRules.test.ts`.

## Seen failing

With `lib/smith/sweep.ts` as it was, the new check fails in seed 3 at circuits 79 and 117 and in 5 of the 16 fixed
cases (12 checks in all), and passes them with the fix; the failures of seeds 2 and 6 are gone with the old tool too:
those were the check's. With the tool's edge search loosened from 1e-12 to 1e-7 (`EDGE_TOL`), 531 checks of seed 1
fail, so the new edge tolerance is not a general loosening.

Run on 2026-12-23: seeds 1–12 alone, 3,834 checks each, all passed with Node 22.24 and Node 26.12.

## Not checked, left

- A minimum of |Γ| with f0 outside the band is the band's lowest sample, polished; two minima equal to the noise far
  apart would be compared with only one of them by the check. Not seen in 2,400 circuits.
- The tool's own walk along its samples stops at the first rise, as the brute force's did. Its samples are about a
  thousand times further apart, so noise does not stop it in practice; the check would show it (the tool's point
  would be above the brute force's minimum by more than the noise).
- The half-power band is found from the trace's samples: a bump above the level that is narrower than the trace's
  refined spacing would be missed. Not seen.
