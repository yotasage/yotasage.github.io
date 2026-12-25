# Notes: A8/B8 and the lab bench's own files of the same run (2026-12-18)

The owner's logs of 2026-12-17/18 in `C:\Users\jonathse\Downloads\LOGS\Long\2` (read by exact name; on this laptop
only): the meters' own stick logs `A8.CSV` and `B8.CSV`, and beside them the files Instrument control wrote from the
same two meters, `HMC8012_029970603_5.CSV` (meter A) and `HMC8012_029645241_5.CSV` (meter B), with its events file
`InstrumentControl_events_2026-12-17_132539.txt` and debug log. The same kind of signal as A3/B3 ([test-files.md](test-files.md)):
a 64-code DAC sawtooth, 1 s a code, A falling, B rising, P and N of one differential DAC stepping together.

Measured with the engine compiled by the INL harness (Node 22.24.0) and scratch numpy scripts (numpy 1.26.4, `python -I`),
on a busy machine (another session analysed the same run): times are indicative. No site code and no harness script
changed: `npm run a3 -- --a3-dir <folder> --a A8.CSV --b B8.CSV` reads these files as they are; its comparisons are A3's
values and fail (15 checks), its printed results are those below.

## The engine on A8/B8 (pair A = P, B = N, default settings)

| | A8 | B8 | A − B matched |
|---|---|---|---|
| Readings, span | 513 220, 13:25:56.011 → +1 d 17:56:39.811 | 513 228, 13:26:14.118 → +1 d 17:56:59.518 | |
| Steps stage | window 2, trims 1/0, 102 886 edges, 102 887 visits, 0 junk | window 2, trims 1/0, 102 888 edges, 102 888 visits, 0 junk | |
| Levels, runs | 64, 1 609 runs (1 599 full), one run class (dwell 5), 0 notes | 64, 1 609 (1 585 full), 0 notes | |
| LSB terminal / best fit | 96.3184 / 96.1551 mV | 96.3377 / 96.1802 mV | 192.6563 / 192.3352 mV |
| Max \|DNL\| (terminal) | −0.1721 ± 0.0001 LSB at 31→32 | −0.1688 at 31→32 | −0.1704 at 31→32 |
| Max \|INL\| (terminal) | −0.0871 at 32 | −0.0861 at 32 | +0.0856 at 31 |
| RMS DNL | 0.0294 | 0.0285 | |

- Pair: suggested; clock by edges, relation opposite, **B 19.0386 s ahead at the centre, −1.663 ppm**, 102 886 of
  102 888 edges matched; levels mirror k ↔ 63 − k in 100.000 % of 94 132 paired visits. Note: "ambiguous: an offset
  510.8 s away matches 102 375 edges against 102 886" (8 whole runs of 63.85 s away: BL517's note, seen again).
- Time: open 0.8 s, analyse 22.7 s (steps 2.0, levels 2.1, pairs 1.2, linearity 17.2 s; longest slice 8.9 s). A
  second run from the files to the result: 20.0 s, peak `heapUsed` 0.85 GB, peak RSS 1.37 GB (A3/B3, 2.5 times the
  readings: 39 s and about 2.5 GB).
- Against A3/B3 (2026-12-14): LSB 0.08 mV larger, max |DNL| 0.007 LSB smaller, the same codes; the range is
  −6.07 … 0 V (A3/B3: about −0.1 … 5.97 V).

## The engine against numpy (step 2)

Reference: each reading rounded to a code on a 64-step grid from the 0.5/99.5 % percentiles; a visit is a run of
equal codes of at least 3 readings; its first and last readings are left out (one of them is usually on the edge);
a code's level is the mean (or median) of its visits' means, its standard error the spread of those means / √visits
(1 600 visits a code: about 7 µV, 7·10⁻⁵ LSB). Codes matched to the engine's by value order.

| | A8 numpy mean / median | engine | B8 numpy mean / median | engine |
|---|---|---|---|---|
| LSB end-point | 96.3186 / 96.3182 mV | 96.3184 | 96.3379 / 96.3376 | 96.3377 |
| LSB best fit (least squares) | 96.1550 / 96.1548 | 96.1551 | 96.1803 / 96.1804 | 96.1802 |
| Max \|DNL\| | −0.1721 / −0.1719 at 31→32 | −0.1721 | −0.1687 / −0.1686 | −0.1688 |
| Max \|INL\| | −0.0870 / −0.0868 at 32 | −0.0871 | −0.0861 / −0.0862 | −0.0861 |
| Largest DNL difference (mean) | 1.9·10⁻⁴ LSB at code 1 | | 1.4·10⁻⁴ at 16 | |
| Largest INL difference (mean) | 1.9·10⁻⁴ at 1 (1.6 SE of the level) | | 1.0·10⁻⁴ at 15 (7.3 SE) | |

The bar (within a code's standard error) holds for A and not for B: B's INL differs by up to 7.3 SE, 1.0·10⁻⁴ LSB
(9.6 µV). Why: the two take different readings. The engine keeps a visit's last reading (trims 1/0) unless it is more
than 6 σ_d off and weighs visits by their readings; the reference drops every last reading and weighs visits alike.
With 1 600 visits a code a level's SE is 7 µV, so leaving out or keeping a part-stepped reading in some visits moves a
level by several SE: a reference that kept the last reading when it was within 5 % of a step of the visit (a looser
bar than the engine's) moved B's levels by up to 82 µV (12 SE) and the INL by 8·10⁻⁴ LSB. The differences are the
size of the engine's own stated uncertainty of max |DNL| (1·10⁻⁴) and 1/900 of the DNL; for the owner's purposes the
two agree. (Settling, below: the reading after the transitional one is settled to within ±1.5 µV on average.)

## The clock: the truth from the bench's files (step 3, BL517)

Instrument control's files stamp every row with the PC's clock; it polled `FETC?` about 41 times a second and wrote a
row when the reply changed. Every bench row was matched to the meter's own row of the same conversion by its value
(the meter's 7-digit value equals the bench's rounded to 1 µV; tracked in order, a window of ±10 rows): 513 074 of
513 179 rows for A (99.98 %), 513 094 of 513 199 for B. A line PC = a + b · stamp through the medians of 10-minute
stretches (the spread of a row's lag about it: 1–99 % −233…+60 ms, from the display's 95 ms tick and a few rows
matched to a neighbour; medians within 16 ms (A) and 39 ms (B) of the line):

| | A8 (meter 029970603) | B8 (meter 029645241) |
|---|---|---|
| Real time of one conversion (PC clock) | 200.4683 ms | 200.4682 ms |
| The log's stamps against the PC | 2 342.2 ppm slow | 2 343.9 ppm slow |
| PC − stamp at the log's first / last row | 5.401 s / 245.818 s | −13.725 s / 226.866 s |

**For one instant, B's stamp is 19.124 s ahead of A's at the start, 19.039 s at the centre and 18.954 s at the end:
−1.660 ppm.** The engine's fit: 19.0386 s at the centre, −1.663 ppm. **The pairing is right**, to within a
millisecond and 0.003 ppm, and not a whole run off. On the bench files themselves (one PC clock) A's code + B's code
= 63 in 96.5 % of 132 167 reading pairs within 50 ms of each other (64: 2.7 %, 62: 0.5 %, readings near an edge).

- **The meters' logs stamp a 200 ms grid, not the time.** Every A8 row is at .011 s mod 200 ms, every B8 row at
  .118; the conversions take 200.47 ms, so the logs' time falls 240 s behind the PC's over the 28.5 h. This is the
  "DAC's 1 s is about 0.9977 s on the meters' clocks" of A3/B3 (1/1.002 34), and the bench work found it first (2 362
  ppm over 40 minutes, ../bench/notes-X3.md and hmc8012.md). The −1.66 ppm between the logs is the difference of the
  two meters' conversion periods, not of their clocks.
- **Row stamps against the meter's clock.** Only meter A's clock was read (`SYST:TIME?` at 13:26:03 on the PC:
  meter = PC − 4.652 s ± 4.7 ms; meter B's never). At A8's first row PC − stamp is 5.401 s, which holds the 0–95 ms
  from a conversion to `FETC?` seeing it: A's rows are stamped about 0.65–0.75 s before A's clock. That fits the
  HMC8042's logger, measured on the bench (stamps from the start second with its fraction dropped, 0.4–1.2 s early).
- **Does A3/B3's 0.9 s appear again?** Not testable here: the 19.04 s between the logs is mostly the meters' clocks
  (the headers' start times are 19 s apart, the stop times 20 s), and B's clock was not read, so B's own stamp error
  is unknown. If B's rows are stamped as early as A's, B's clock was about 18.3 s ahead of A's. A run with both clocks
  read by `SYST:TIME?` near the log starts would settle it.

## The bench's own files in the analyser (step 4)

They load: `lib/waveforms/hmcLog.ts` reads them as HMC8012 logs (the extra `#Logged By` and `#UTC Offset` lines do not
stop it), 513 179 and 513 199 rows, no flags; open and analyse as a pair 9.0 s, peak `heapUsed` 0.80 GB. The rows are
polled: spacing 1–99 % 160…300 ms, mean 200.47 ms, 5 778 and 5 815 gaps over 300 ms, about 660 under 100 ms, and the
same conversion sometimes written in two or three rows (B at 04:03:55: −0.773165941 V at .548, .581 and .782).

| | Meter A's bench file | Meter B's bench file | Matched differential |
|---|---|---|---|
| Steps | window 2, trims 1/0, 102 877 edges | window 2, trims 1/0, 102 876 edges | |
| Levels, runs | 64, 1 609 (1 599 full) | **65**, 1 608 (**2 full**); note "The value clustering finds 64 levels, the runs 65." | |
| LSB terminal | 96.3184 mV (A8: 96.3184) | **94.8324 mV** (B8: 96.3377) | 192.6559 mV (A8/B8: 192.6563) |
| Max \|DNL\| | −0.1721 at 31→32 (A8: −0.1721) | **−0.9989 ± 0.85 at 63→64** | −0.1705 at 31→32 (−0.1704) |
| Max \|INL\| | −0.0871 at 32 | **+0.9989 at 63** | −0.0857 at 32 |

- Pair: clock by edges, B −2.0 ms ahead, −0.002 ppm (one PC clock: right), mirror k ↔ 63 − k in 99.966 % of 80 541
  paired visits.
- **What goes wrong on meter B's file.** `positions()` in lib/inl/levels.ts counts the codes between two visits of a
  run with regular timing as round(start-to-start time / the median interval). In two runs (04:03:54 and 17:37:18 on
  the PC) a visit's start-to-start time was 1.60 s (a 0.38 s gap between rows, then one value in three rows), so one
  visit was taken for two codes at one level. Those two runs reach code 64, so they are the only full runs of a 65-code
  axis: code 64 rests on 2 visits, code 63 mixes 1 605 visits of the top level with 2 of the one below (−52.7 µV
  against about +60 µV), and the LSB, DNL and INL at the top are wrong. On the meters' own logs (rows exactly 200 ms
  apart) this does not happen; meter A's bench file got through. Not small (the rule is what finds a missing code,
  DNL = −1): recorded below.

## Settling (step 5, BL518–BL520)

A8/B8 have one dwell (5 readings a code, one run class), so BL518 (two dwells) and BL519 (16–60 readings a code) do
not arise. On the 96 285 (A) and 96 282 (B) visits of exactly 5 readings: noise σ about 120 µV (0.12 % of a step,
robust, from two middle readings; 24 µV at A's 0 V code); the first and the last reading are each on an edge in about
46 % of visits (beyond 6 σ; 7.8 mV off on average over all visits); the second reading is settled (mean −1.5 and +1.1 µV against the
middle reading on normal steps; after the retrace +0.3 µV on A, +6 ± 10 µV on B). BL520's case, a last reading on an
edge but within 6 σ: 6.3 % (A) and 6.7 % (B) of last readings lie 3–6 σ toward the next level against 5.6 % and 6.0 %
of the clean fourth readings, so about 0.7 % of visits keep such a reading, like A3's "about 1 %". Its effect is
within the engine-against-numpy differences above (≤ 2·10⁻⁴ LSB).

## Not checked

- The browser: the page was not opened on these files (the engine's results are what the page shows).
- `npm run check`, `npm run ui`, verify: nothing in the site or the harness changed.
- Meter B's clock (never read) and so B's own row-stamp error; whether the bench's rows are on the wall clock or the
  page's monotonic clock (the events file's clock pairs drift 1.4 s apart over the run, 14 ppm): it changes the
  2 342 ppm by at most that, not the 19.04 s between the logs, which both sit on the same PC clock.
- The two PT100 files and `T8.csv` (temperatures), and the 207 MB debug log beyond its `SYST:TIME?` lines.

## Backlog candidates (now BL875, BL876, BL877 and BL517; for Instrument control BL578 on `bench-ui`)

- Levels: a visit whose start-to-start time rounds to two intervals is taken for two codes even when every other run
  holds 64 and the clustering finds 64 levels; on a polled log two such visits in 1 608 runs made a 65-code axis with
  2 full runs (LSB 94.83 mV, DNL −0.999): trust the clustering's count when nearly all runs agree, or need a clearer
  hole on polled (jittered) stamps.
- Levels: when the code axis comes from 2 full runs of 1 608, say so loudly (the note says only "finds 64 levels, the
  runs 65").
- Time axis: HMC8012 logs stamp a 200 ms grid while the meter converts every 200.47 ms (2 342 ppm), so times, rates
  per hour and dwells on the page are 0.23 % short (240 s over 28.5 h); a note, or a typed correction.
- BL517: the "ambiguous" note lists an offset 8 whole runs away again (510.8 s); and a run with both meters' clocks
  read near the log starts would answer the 0.9 s question.
- For Instrument control (not the analyser): its polled file wrote one conversion in two or three rows.
