# INL & DNL analyser: notes of step L1 (Logs, engine)

Done 2026-12-07 on `inl-dnl`. Module lines are in [modules.md](modules.md).

## What was built

- `lib/inl/types.ts`, `logs.ts`, `selection.ts`, `synth.ts` and their tests (21 unit tests in `npm test`); `lib/inl/**`
  is in `tsconfig.strict.json`.
- `scripts/harness/inl/` with `npm run check`: no packages (the milestone named `tsx`; installs need the owner, so the
  script compiles `lib/inl` with the repo's own `tsc` into the git-ignored `.build/`, as `scripts/run-unit-tests.mjs`
  does). Generated files go to the git-ignored `out/`.
- No change to `lib/waveforms`: the HMC8012 reader already gives everything (flag channels, midnights, `timeOrigin`).

## Decisions taken in the step

- **Times.** `tAbsMs = round(timeOrigin·1000) + round(x·1e6)/1000`: whole microseconds, so the meter's integer-ms
  stamps come back exactly (checked sample for sample). Without a time origin a log's parts go end to end, each one
  median interval after the previous part, in ms after the log's first reading (`LogView.timed = false`).
- **Flags.** Every digital channel with unit `bit` (the HMC reader's flag channels) becomes a bit of `Part.flags`
  (`flagNames[bit]`); the log view maps the parts' bits onto the union of their flag texts (bit 7 takes the ninth on).
- **Grouping (D5).** A bucket is stem (any case) + channel + unit; a name without a trailing number is a log of its
  own. Within a bucket, timed parts in start order join while `0 ≤ gap ≤ 1 day`; an overlap or a longer gap starts a
  new log (`A (2)`). Out-of-order names join in time order with `outOfNameOrder: true` in the reason. Logs are sorted
  by name, so the default P of a pair (D18, first by name) is A. Logs have no colour field: the page assigns colours.
- **Clock (D19).** `LogClock {offsetMs, ratePpm, refMs, auto}`: time on the reference clock is
  `t + offsetMs + ratePpm·1e-6·(t − refMs)` (`refMs` null = the log's first reading). B's clock running 8 h 02 min 53 s
  ahead is `offsetMs = −28 973 000`. The view keeps its own times; `alignedTimes` and `clockTime` apply the clock.
- **Selection.** Inclusive time range and exclusions on whatever times are passed (own or aligned); NaN readings are
  never kept; the mask is a list of kept index ranges with the reasons for the rest.

## What L2 and L3 need to know

- Steps work on `LogView` (`values`, `tMs`, `flags`, `partStarts`) and a `SampleMask`. A part boundary and a time gap
  (`logGaps`, > 3 × the median interval) always end a segment.
- `synthLog` returns the truth per reading (`code`, −1 for holds, warm-up and transitional readings; `transitional`;
  `clean`), visits (start after a transitional first reading, end exclusive, run index), runs (direction, full,
  levels with the run's shift) and `linearity` (end-point and least-squares INL/DNL of the DAC's levels). Truth
  indices are readings made; a joined log's index i is truth reading `i + loggedFrom` (B of the pair starts at 973).
- The pair's `truth.clock` of B is the exact correction onto true time (`offsetMs −28 973 000`, `ratePpm ≈ −2`,
  `refMs` = B's meter time at A's first reading): L3's edge matching should recover it within the 1 s quantisation.
- `ownerPairSpec({codes, dwell, runs})` scales the owner-like pair down for unit tests (codes 16, dwell 20…60).
  Noise correlation of the pair is 0.67 per visit; over all readings it is lower because each side's noise scales with
  its own level (as the owner's data shows).

## Harness output (workstation, Node 26)

```
synth-owner: the owner-like pair, two files per log, written to out/synth-owner and read back
  log  parts          readings  start                end                  flagged
  A    A0.CSV+A1.CSV  228659    2026-12-05 14:59:32  2026-12-08 06:30:30  708 (Clipped 4, Overrange 704)
  B    B0.CSV+B1.CSV  227686    2026-12-05 23:18:38  2026-12-08 14:33:24  41 (Overrange 37, Clipped 4)
  generated in 0.32 s, read 4 files (11.0 MB) in 0.15 s
  A and B join back sample for sample
  A split into A0.CSV, A1.CSV, A2.CSV joins back sample for sample (228659 readings)
synth-nonmono: 12600 readings, 126 visits, 2 runs, 0 flagged; reads back sample for sample
synth-flags: 12800 readings, 128 visits, 2 runs, 11 flagged; reads back sample for sample

owner's logs in E:\OneDrive - NTNU\MEAS (by exact name)
  log  parts   readings  start                end                  flagged
  A    A0.CSV  141046    2026-12-05 14:59:32  2026-12-07 06:10:17  706 (Clipped 2, Overrange 704)
  B    B0.CSV  140074    2026-12-05 23:18:38  2026-12-07 14:13:11  39 (Overrange 38, Clipped 1)
  counts, first and last reading and flagged readings agree with test-files.md
```

## Left for later steps

- `npm run check -- --perf` (stage timings, performance.md) comes with the stages it times (L2–L5); the 1M and 10M
  fixtures exist as specs (`fixtureSpec`) and are generated when L5 and L15 measure them.
- `Part.sha256` is filled when the report needs it (L9).
