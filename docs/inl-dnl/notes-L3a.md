# INL & DNL analyser: notes of step L3a (Levels, runs and codes, engine)

Done 2026-12-07 on `inl-dnl`. Module lines are in [modules.md](modules.md); the owner's numbers in
[test-files.md](test-files.md) "Levels, runs and codes (L3a)".

## What was built

- `lib/inl/levels.ts` with its types in `levelTypes.ts`: `findLevels(steps, settings)` on a `StepsResult`, one call.
  It is cheap (visit tables only): under 1 ms for the owner's logs, 34 ms for 8 191 visits, 0.23 s for 65 536 (a
  16-bit DAC in one run), so L5 need not slice it.
- 7 unit tests in `levels.test.ts`; `scripts/harness/inl/check-levels.mjs` (called by `npm run check`).
- `SynthLogTruth.code` is now an `Int32Array` (16-bit codes above 32 767).

## Defaults (`DEFAULT_LEVEL_SETTINGS`)

`threshold: 'auto'` (natural break; a number moves it), `longFactor: 0.5` (of the dominant visit class's median
length), `dwellFactor: 3` (D20), `align: 'auto'`, `firstCode: 0`, `codeStep: 1`, `direction: 'up'` (code 0 at the
lowest voltage), `codes: null` (a typed list, lowest voltage first, used when its length matches), `fillGaps: false`,
`allClasses: false` (level values from the dominant run class only).

## How it works, and where it differs from research-steps.md §6–8

- **Runs come first, from the visit sequence** (visits with ≥ 3 settled readings, not noisy): a run ends at a time gap,
  a jump forward of more than (expected codes + 2.5) median edge steps, a reset (back by more than 2.5 steps), a
  reversal, or a dwell change (factor 3, unless a whole multiple). One step against the run that the next visit undoes
  is a non-monotonic code, not a reversal. A double-length visit at a reversal is a turnaround shared by both runs. A
  run needs 3 visits whose median step is 0.5–2 edge steps (the warm-up's ramp pieces are no run).
- **Positions in a run come from time** when its dwell is regular (70 % of starts within ±15 %): a hole (a noisy or
  flagged-out visit) keeps its place, and a visit of two dwells holds two codes (DNL = −1, reported as `shared`).
- **The code axis**: the longest run of the dominant class is the reference; the others are placed by the value
  clusters their visits fall in (votes, ≥ 60 % agreeing) when the clustering is clear (natural break ≥ 5), else by
  least squares of their visit means against the axis (§6.3); near ties (within 20 %) prefer a place inside the axis and
  the reference's first code (a run after a reset starts where it started). Drift of exactly half a step between runs
  is such a tie and comes out right.
- **Codes follow run order**, so value order is the check (D6): a code whose level lies at or below the code before is
  reported `nonMonotonic`. A step of about m ≥ 2 median steps is reported as a `gap`; it is numbered as m − 1 missing
  codes only with `fillGaps` (a DNL of +1 looks the same; BL240). A step next to a non-monotonic code is no gap.
- Visits outside every run are matched to the nearest level within half the smallest level gap (`outside-run`, e.g.
  A's lone 267-reading visit at code 31's level) or `unmatched`; noisy and empty visits keep that role.

## What L3b and L4 need to know

- `LevelsResult.visits[i]` gives each visit's level index (into `levels`, lowest voltage first) and run; `levels[k].code`
  its code. A visit with span 2 appears in two levels' `visits`. `runs[r].members`/`levels`/`spans` list a run's place.
- Level `value`/`se` are n-weighted over the dominant class's runs (or every class with `allClasses`); L4 computes its
  own pooled and per-run values from the visits, `runs` and `runClasses` (D9, D20).
- L3b pairs P and N visits by time: on the owner's logs codes run 0–63 from the most negative voltage on both sides,
  so the pairing is k ↔ 63 − k; times are each log's own clock (`Visit.startMs`), apply the clock before pairing.
- Noisy visits inside runs are holes, not used (BL241).
