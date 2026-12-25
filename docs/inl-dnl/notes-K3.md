# Notes: step K3 of the backlog sweep, levels and time (2026-12-18)

Items: BL240 + BL257, BL241, BL877 (as the owner decided on 2026-12-18); BL239 was stopped on (below). Module maps:
[modules.md](modules.md) (logs.ts, levelTypes.ts, levels.ts, levelsNoisy.ts) and [modules-pairs.md](modules-pairs.md).

## BL877: Instrument control's PC-clock files

- `logs.ts`: `isPcClockPart` recognises a part whose header has `#Logged By;… PC clock` (the reader keeps it as the
  field `Logged By`); `utcOffsetMinutes` reads `#UTC Offset;+01:00`; `joinLog` sets `LogView.pcClock` when every part
  of the log carries it (the offset, or null when the parts differ or give none). A meter's own log has none.
- `pairs.ts`: `knownClock(ref, other)`: when both views have `pcClock`, the clock is known: offset the UTC offsets'
  difference (0 for the same PC), no rate. `fitClockJob` then runs no vote: it matches the edges at that clock
  (`refine`, within 5 intervals) and reports them as a fit's (`fromMatches`, step 3 split out of the vote's path:
  `diffMs`, rate with SE, residual, relation) while keeping the known clock; `ClockFit.known = 'pc-clock'`. Too few
  edges or matches: the known clock, method `header`. The page says nothing of the file's origin (owner): its clock
  chip reads "fitted on N edges" from `method: 'edges'`, as before.
- The bench pair (`npm run a3 -- --a3-dir "C:\Users\jonathse\Downloads\LOGS\Long\2" --a HMC8012_029970603_5.CSV --b
  HMC8012_029645241_5.CSV`, a new case of check-a3.mjs): PC clocks kept, vote peak 0, clock offset 0 and rate 0
  exactly; the matched edges put B **2.0 ms** ahead (median; −574 … 491 ms, the polling's jitter), rate 0.002 ppm,
  102 875 of 102 877 edges matched, residual 0.48 readings rms, levels mirror 63 in 100 % of 80 465 paired visits. A:
  LSB 96.3184 mV, max |DNL| −0.1721 at 32, max |INL| −0.0871; B: 96.3377 mV, −0.1688, −0.0861 (A8/B8's); matched
  192.6559 mV, −0.1705, INL 0.0857 at 31 (K0's bench pair with the vote: 192.6559, −0.1705). N's readings start first,
  so the flipped path (`flipFit`) is the one checked. The fit's work: 74 ms.

## BL240 + BL257: a typed code count

`LevelSettings.expectedCodes` (null by default; protocol `nullable(int)`). When the code axis (U positions) is short of
it and `fillGaps` is off, the near-whole steps of m median steps are counted as m − 1 codes, nearest a whole number
first, only as many as are short; the codes still short are named past the last code (`firstCode + codeStep·k`, as a
`not-measured` report beside the last code; not when a typed list numbers the levels). No level is added for them, so
runs, `full` and the linearity see the axis as before. `LevelsResult.expected` = `{ codes, found, filled, end }`
(found > codes: more levels than typed). The nonmono fixture with `expectedCodes: 64` numbers its skipped code 20 (64
levels, every code the truth's) without `fillGaps`; 66 also names 64 and 65; 63 or 60 change nothing.

**Left for K10:** the Codes inspector field for the count and the words for `expected` (more levels than typed, how
many filled, end codes named); the missing end codes already reach the rail and the warnings through `missing`.

## BL241: noisy visits inside a run

`LevelSettings.useNoisy` (off by default). `levelsNoisy.ts` `placeNoisy`: noisy visits that fill a run's hole exactly
(every usable visit between the two members is noisy and there are as many as codes missing) are placed there, one
code each, as run members (role `run`); a hole holding an excluded or 2-reading visit stays a hole. Their weight in
the level's value is n·(σ_ref/σ)², σ_ref the median σ of the level's other visits (inverse variance, of which n alone
is the case of one noise); a level of noisy visits only weighs them by n. Off, every sum is the same expression as
before (weight n), so results are unchanged to the bit. **Left for K10:** the toggle on the page (with the steps
stage's reason for the mark, the backlog's other option). BL241 stays open for that.

## BL239: stopped

A noise scale per provisional visit is a change to the detector itself: every noise lookup is per 1024-reading block
(`eff[i >> 10]` at eight places in steps.ts and stepsNoise.ts, and `StepsResult.noise` read by levels.ts and
visitEdits.ts), so it needs a per-reading or per-segment scale, one more detection pass (about 1 s on A8), steps.ts
split first (36.9 kB), and a synthetic log that shows the fault, which none does: the backlog's own trigger ("a log
with steps near the noise whose levels differ a lot in noise") has not occurred and the detector is right on every
fixture and owner log. With the owner's logs required unchanged it is a step of its own (research, code, check).

## The owner's logs

Defaults are unchanged (`expectedCodes` null, `useNoisy` off, no `pcClock` on a meter's log), so the meters' own logs
give what they gave (Node 22): A0/B0 LSB 96.1762 / 96.1895 mV, max |DNL| −0.207 / −0.204, B 28 973.002 s ahead; A3/B3
96.2386 / 96.26 mV, −0.1791 / −0.1758, matched 192.4994 mV, B 762.6 ms ahead, −2.038 ppm; A8/B8 96.3184 / 96.3377 mV,
−0.1721 / −0.1688, matched 192.6563 mV, B 19 038.6 ms ahead, −1.663 ppm.

## Checks (Node 22)

- New unit tests: `logs.test.ts` (the header recognised on HMC8012 texts with Instrument control's two lines, a meter's
  own log not, offsets that differ or are missing, `utcOffsetMinutes`), `pairs.test.ts` (an owner-like pair stamped by
  one PC clock with N's header at UTC+02:00: `known` `pc-clock`, vote peak 0, clock −3 600 000 ms exactly, the matched
  edges' median within a reading of it, mirror 15, differential and common mode within 3 SE; swapped; a meter's log
  beside it keeps the vote), `levels.test.ts` (the nonmono count of 64, 66, 63 and 60; `useNoisy` on and off, the
  weights, an excluded visit in a hole). They fail before K3 (the settings, `known` and `expected` do not exist).
- `npm test`: 2 212 pass, 5 fail, all timing under the parallel load: levels.test.ts's 16-bit count (3.2 s against
  2 s; it passes when run alone, 14 tests), and four plotter budgets (ticks F52, exports and analysis on 10M,
  spectrogram steps). K3 adds to `findLevels` one weight call per visit (n when `useNoisy` is off).
- `npm run a3`: A3/B3, A8/B8 and the new bench case: all checks pass.
- `npm run check` with A0/B0: the 10 known t-factor differences (3–4·10⁻⁹, scipy 1.11.3) and 5 timing budgets
  (B-SETTING, B-REDETECT, synth-1M through the worker and its event-loop delay, synth-10M's event-loop delay; the
  linearity stage on a busy laptop, K3 does not touch it).
- `npm run typecheck` and `npm run check:repo` (9 checks) pass. `levels.ts` 34.0 kB, `pairs.ts` 29.0 kB.
