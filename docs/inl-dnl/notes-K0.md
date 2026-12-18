# Notes: step K0 of the backlog sweep, BL575 and BL576 (2026-12-18)

## The cause

`positions()` in `lib/inl/levels.ts` reads the codes from one visit to the next in a run with regular timing from the
visit's start-to-start time (round(Δt / median interval)), less the time hole after it (round(gap / interval)), which
counts codes the log did not record. On Instrument control's polled file of meter B (`HMC8012_029645241_5.CSV`,
notes-A8.md) the rows are jittered, so this went wrong in two ways:

- a visit 1.60 s from start to start (a 0.38 s row gap, then one value in three rows) read as two codes at one level;
- in another run a 0.60 s row gap after a visit (0.585 of the 1.03 s interval) read as a code the log missed.

Each gave its run one code too many. The two runs became the only full runs of a 65-code axis (the first fix, which
only held long visits to one code, left the second: 1 full run, DNL −1.006 at code 1).

## The rule

How many codes lie from one level to the next level a run steps to is a property of the DAC (two codes at one level,
DNL = −1, or a code whose visit was too short to keep), the same in every run that steps between those two levels;
the stamps of one visit are not. So `codesByConsensus` (after every run's positions, before they are placed on the
axis), where the value clustering is clear, tallies every timed step (a visit at an edge, not a turnaround's first)
by its pair of clusters and its code count, and gives a step the count most runs show for that pair when that count
has more votes than the step's own. A tie keeps the time's reading, so a log of one or two runs reads as before, and
a missing code that every run shows stays. No threshold was tuned. Where the clustering is ambiguous nothing changes.
The count of changed steps is `LevelsResult.axis.held`.

BL576: `LevelsResult.axis` (`AxisSupport`: axis positions, the clear clustering's levels, the dominant dwell class's
aligned runs and full runs, `few`, `held`) replaces the English note "The value clustering finds 64 levels, the runs
65". The dock's Notes tab (`dockNotes` in `components/Inl/InlDock.tsx`) says it in English and Norwegian
(`inl.dock.axisClusters`, `inl.dock.axisFew` when under a quarter of at least 4 runs reach every code,
`inl.dock.axisHeld`).

## Numbers (Node 22, default settings)

| | Before | After |
|---|---|---|
| Meter B's bench file | 65 codes, 1 608 runs (2 full), LSB 94.8324 mV, max \|DNL\| −0.9989 at 63→64 | 64 codes, 1 608 runs (1 584 full), LSB 96.3377 mV, max \|DNL\| −0.1688 at 31→32, max \|INL\| −0.0861 at 32; 2 steps held (B8: 96.3377 mV, −0.1688, −0.0861) |
| Meter A's bench file | 64, 1 599 full, 96.3184 mV, −0.1721 | the same (0 held) |
| Bench pair, matched | 192.6559 mV, −0.1705 at 31→32 | the same |
| A8 / B8 | 96.3184 / 96.3377 mV, −0.1721 / −0.1688 | the same, 0 held; matched 192.6563 mV, −0.1704 |
| A3 / B3 | 96.2386 / 96.26 mV, −0.1791 / −0.1758, matched 192.4994 | the same, 0 held |
| A0 / B0 | 96.1762 / 96.1895 mV, −0.2071 / −0.2043 | the same, 0 held |

With 0 steps held no run is read again, so the meters' own logs give exactly what they gave before.

## Checks

- Unit tests (`lib/inl/levels.test.ts`): a 64-code polled log of 12 runs with σ 30 ms stamp jitter and rows 650 ms late
  in two runs keeps 64 codes with every visit's code right, without and with two codes at one level (code 40 at 39's
  level: still reported as shared 39/40); it fails without the rule. A log where one run of eight reaches every code
  has `few`. The earlier cases (nonmono fixture's skipped and non-monotonic codes, DNL = −1 in two runs) pass unchanged.
- All 409 tests of `lib/inl` on Node 22 pass; `npm run typecheck` and `npm run check:repo` pass.
- `npm run a3` with A3/B3 (Node 22): all checks pass, the numbers above.
- `npm run check` with A0/B0 (Node 22): the levels, steps, pairs, golden, Python-figure and TikZ checks pass; 10 checks
  fail, all "TS and numpy differ by 3.1–4.0·10⁻⁹" in a t factor (`k95`, `dnlK`, `inlK`) against `ref.py`. They are not
  this step's: a t factor depends only on its degrees of freedom, and a changed run count would move it by far more
  than 4·10⁻⁹; the levels of every case are unchanged (0 steps held). The Python on this machine differs from the
  one of the earlier runs (the two known check-py legend cases pass now), so its t quantiles likely do too.

## Not checked

- The page in a browser: the new Notes words were not looked at (no `npm run ui` area shows the levels' notes).
- A log whose clustering is ambiguous with jittered stamps: the rule does nothing there, so BL575's fault would remain.
- A run's last visit and a turnaround's first are not timed and keep their own count.
