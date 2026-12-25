# Instrument control: the second real run (R2, 2026-12-15, 23:11–23:23)

After steps X1–X6, with the page from `bench` at b899d30d (the commit pushed to `main` and deployed at 23:14) through
`next dev` on 3060, in Chrome on the owner's laptop; the four instruments on one hub; read only, as R1. The files
(the tool's `*_2.CSV` and events file `InstrumentControl_events_2026-12-15_231325.txt`, the meters' own `A0013.CSV`
and `B0017.CSV`, two Copy debug exports) are in the git-ignored `.local/real-run-2/` with `run-log.md`; the owner's
copies in `Downloads\LOGS` and `Downloads\DEBUG`. Not in the repo.

## Queries first (`scripts/harness/bench/probe/run2-queries.ps1`, the tool not connected)

- **Supplies, the CV/CC register is unreliable:** 029979945 CH1 `ISUM1:COND?` 1 (CV), CH2 `ISUM2:COND?` **0** with a
  live output in CV (17.5 mA of 50 mA); 029979958 CH1 1, CH2 **2 (CC) while its output is off**. In R1 029979945 gave
  0 on both channels. `:ENAB?`, `:PTR?`, `:NTR?`, `:EVEN?`, `STAT:QUES:ENAB?`, `STAT:QUES:INST:ENAB?` all 0;
  `STAT:QUES:COND?` 1 and `STAT:QUES:INST:COND?` 0 on both. D61 (a) holds: a mode is shown only as reported, none for 0;
  a CC on an off channel is not shown (the channel says off).
- **Meter A, HOLD off and on at its panel: no query tells HOLD.** `CONF?`, `TRIG:MODE?`, `CALC:FUNC?`, `CALC:STAT?`,
  `*STB?` (0), `STAT:OPER:COND?` (16), `STAT:QUES:COND?` (0) are the same; only `FETC?` stands still. `DISP:HOLD?`,
  `CALC:HOLD?`, `SENS:HOLD?`, `HOLD?` give -113 "Undefined header". D60 stands: the tool does not know HOLD.

## Five fixed DAC codes, both meters' own logs and the tool logging

HOLD on both meters at each level, the tool against the display (the tool's last digits / the display):

| Code | A 029970603 tool / display | B 029645241 tool / display |
| --- | --- | --- |
| 0 | 0.000107 / 0.0001 | −6.065015 / −6.0650 |
| 16 | −1.540858 / −1.5409 | −4.523519 / −4.5235 |
| 32 | −3.071797 / −3.0718 | −2.992587 / −2.9926 |
| 48 | −4.612488 / −4.6125 | −1.451280 / −1.4513 |
| 63 | −6.064012 / −6.0640 | 0.000131 / 0.0001 |

- **The tool equals the display** at every level on both meters.
- **Rows a second: fixed (X1).** Per level 4.990–5.013 rows/s in the tool's files against 5.002 in the meters' own
  logs (R1: 5.52). Consecutive equal values are 72 % (A) and 67 % (B): the HOLD stretches (A's HOLD from the query
  test was still on at the start), written as frozen readings (D60). **The meter's own log keeps live readings during
  HOLD** (7.5 % and 8.4 % equal), so HOLD freezes the display and `FETC?` only.
- A's one `FETC?` timeout came as its own logging started; the events file has it as a missed answer with
  `note=came as the meter's own logging started` (D61 b). The tool saw both meters' own logging start
  (`settings changed=logging`, X1's re-read).
- `compare.mjs` answered `NO-STEPS` on five levels (it needed a staircase of ten steps or more); the levels were
  compared by hand. Since X8 it judges a few long levels ([notes-X8.md](notes-X8.md)): rows FAIL (a run of 7 min 47 s,
  and HOLD's frozen rows in the equal share), levels PASS-OFFSET on both meters, `--pair` PASS.

## The meters' own logs and the null (settles R1's 39 mV)

Per level, the meter's own log minus the tool: **A +39.03 to +39.66 mV, B +5 291.8 to +5 292.2 mV** (B's log reads
−0.7729 V where display and tool read −6.0650 V; the sign corrected in X8, the meters' own logs read above the tool;
compare.mjs reports bench − meter, −39.177 and −5 291.789 mV). The cause, from strong evidence:

- **The meter's own log subtracts the null taken when null was switched on** (the reading at `VOLT:DC:NULL ON`, or at
  the NULL key), **not the value `VOLT:DC:NULL:VAL` sets**, which the display and `FETC?` use.
- B's: restoring B's null this evening (after the owner had switched it off) sent `VOLT:DC:NULL ON` while B read about
  −5.29 V, then `VOLT:DC:NULL:VAL 4.410E-04`; display and `FETC?` were right, the stick log 5.29 V off.
- A's 39 mV: `probe/owner-settings.ps1` (December) sets null the same way (ON, then VAL), at a moment A read about
  −39 mV.
- ~~A smaller level dependence remains (0.4 mV on B, 0.6 mV on A over 6 V, about 70–100 ppm): not explained yet.~~
  X8: it came from the hand comparison, the tool's one frozen reading at each level against the meter log's whole
  level. Compared at the same moments the difference is the same at every level within 0.053 mV (notes-X8.md); BL522
  closed.
- **What to do:** null a meter at its panel with the input shorted at the measuring end (the owner did both after R2),
  never with `ON` then `VAL` remotely. owner-settings.ps1 must change (BL item for tomorrow): it may restore the value
  only together with a warning that the stick log keeps the null taken at ON.

## Left for tomorrow

- ~~The full browser check (y10, the debug CSV, failed once in X6), Node 22 on the final code, `npm run verify`.~~
  Done 2026-12-16, all pass (notes-X6.md, "The full checks on the final code").
- Review 3's findings 5, 9, 10 (notes-X6.md); the held-value rule (#2 of the owner's list of guesses, D61) to
  reconsider; ~~compare.mjs on a few long levels~~ (done in X8, notes-X8.md); ~~owner-settings.ps1's null~~ (2026-12-16: it never sets the null now, only reports it; finding 5 is BL521, the level dependence BL522, closed by X8).
- The owner's overnight run from the lab PC with the live tool (2026-12-15 to 16).
