# K31: the change per run by default, and bars that hold: BL734, BL587, the ADC levels' shared readings

Backlog sweep, branch `inl-dnl-3`, 2026-12-24, from the owner's answers of that day. K32 worked in the same tree.

| item | commit |
|---|---|
| BL734: a bending drift taken for a change per run | 9003ec36 |
| "Change per run" Automatic by default | 552d61d2 |
| BL587: the DNL bars' run-to-run term by the steps that switch the same bits | df00864f |
| the ADC levels' shared readings counted by default | 349c3283 |

## 1. BL734: bend or change

- From three runs on, a change per run is kept only when it predicts the left-out visits better than two witnesses:
  the same drift with bends at the runs' starts, and with bends at their starts and halfway to the next start
  (`bendsPress`, `lib/inl/drift.ts`). The smaller of the two counts. With the halfway bends alone, 30 of 200 kinks with
  runs up and down slipped through; with both, 4.
- With two runs the comparison is left out: a bend at the start of the second run and a step there fit the same two runs
  equally well, so the witness only rejected real changes. Two runs are as they were.
- When the change is left out, the Inspector says so and why. "Bits" chosen by hand is never overruled.
- numpy (`ref_k24a.py`) agrees within 1e-8.

200 logs of each kind from seed 700000. Picked: how often a change per run was chosen, before → after. The INL's RMS error
is in mLSB. Each group reads: polynomial drift alone / automatic before / automatic after.

| runs, what the log has | picked | INL error, mLSB | INL bars that hold, % |
|---|---|---|---|
| two, none | 7 → 7 | 13.404 / 0.245 / 0.245 | 98.0 / 98.5 / 98.5 |
| two, line | 10 → 10 | 13.953 / 0.534 / 0.534 | 77.7 / 77.3 / 77.3 |
| two, smooth | 10 → 10 | 14.864 / 0.686 / 0.686 | 65.9 / 65.6 / 65.6 |
| two, kink | 10 → 10 | 15.144 / 0.847 / 0.847 | 61.4 / 61.0 / 61.0 |
| two, wave | 108 → 108 | 11759.723 / 11696.553 / 11696.553 | 90.2 / 92.2 / 92.2 |
| two, ripple | 83 → 83 | 1187.156 / 1176.038 / 1176.038 | 86.7 / 86.9 / 86.9 |
| two, offset | 9 → 9 | 0.246 / 0.246 / 0.246 | 98.4 / 98.4 / 98.4 |
| two, gain | 10 → 10 | 0.447 / 0.437 / 0.437 | 81.7 / 82.8 / 82.8 |
| two, weak | 111 → 111 | 129.712 / 0.277 / 0.277 | 96.7 / 97.9 / 97.9 |
| two, top | 192 → 192 | 725.296 / 1.158 / 1.158 | 82.2 / 92.8 / 92.8 |
| two, bit | 200 → 200 | 606.504 / 1.211 / 1.211 | 86.2 / 91.5 / 91.5 |
| two, both | 200 → 200 | 586.845 / 1.786 / 1.786 | 85.7 / 88.6 / 88.6 |
| two, kinkbit | 200 → 200 | 586.840 / 1.504 / 1.504 | 84.4 / 89.4 / 89.4 |
| partial, none | 5 → 5 | 0.239 / 0.240 / 0.240 | 98.3 / 98.3 / 98.3 |
| partial, line | 9 → 9 | 0.240 / 0.262 / 0.262 | 98.7 / 97.7 / 97.7 |
| partial, smooth | 8 → 8 | 0.241 / 0.281 / 0.281 | 99.4 / 98.3 / 98.3 |
| partial, kink | 59 → 2 | 0.557 / 1.228 / 0.590 | 96.2 / 88.7 / 96.2 |
| partial, wave | 184 → 0 | 7.331 / 7.403 / 7.331 | 99.5 / 94.8 / 99.5 |
| partial, ripple | 96 → 4 | 0.768 / 0.786 / 0.769 | 98.5 / 94.7 / 98.5 |
| partial, offset | 9 → 9 | 1.100 / 1.092 / 1.092 | 51.0 / 52.3 / 52.3 |
| partial, gain | 21 → 20 | 1.199 / 1.139 / 1.142 | 69.8 / 72.6 / 72.5 |
| partial, weak | 139 → 134 | 1.105 / 0.623 / 0.652 | 79.4 / 92.1 / 91.8 |
| partial, top | 200 → 200 | 1.574 / 1.023 / 1.023 | 97.3 / 95.7 / 95.7 |
| partial, bit | 200 → 200 | 1.637 / 1.075 / 1.075 | 97.4 / 95.4 / 95.4 |
| partial, both | 200 → 200 | 1.646 / 1.479 / 1.479 | 97.2 / 93.4 / 93.4 |
| partial, kinkbit | 200 → 200 | 1.683 / 1.681 / 1.681 | 97.8 / 95.1 / 95.1 |
| back, none | 5 → 5 | 0.239 / 0.239 / 0.239 | 98.5 / 98.5 / 98.5 |
| back, line | 14 → 14 | 0.239 / 0.239 / 0.239 | 98.6 / 98.6 / 98.6 |
| back, smooth | 13 → 13 | 0.629 / 0.628 / 0.628 | 72.0 / 72.0 / 72.0 |
| back, kink | 15 → 15 | 0.920 / 0.922 / 0.922 | 60.1 / 59.3 / 59.3 |
| back, wave | 170 → 170 | 2043.745 / 4735.817 / 4735.817 | 85.9 / 72.8 / 72.8 |
| back, ripple | 117 → 117 | 2224.893 / 0.766 / 0.766 | 87.2 / 82.8 / 82.8 |
| back, offset | 198 → 198 | 2745.254 / 0.239 / 0.239 | 99.8 / 98.5 / 98.5 |
| back, gain | 197 → 197 | 2231.845 / 0.240 / 0.240 | 99.9 / 98.5 / 98.5 |
| back, weak | 198 → 198 | 2820.220 / 0.266 / 0.266 | 99.7 / 98.0 / 98.0 |
| back, top | 200 → 200 | 4969.679 / 1.164 / 1.164 | 97.9 / 92.2 / 92.2 |
| back, bit | 200 → 200 | 3373.918 / 1.214 / 1.214 | 98.4 / 91.2 / 91.2 |
| back, both | 200 → 200 | 3262.506 / 1.322 / 1.322 | 98.2 / 90.9 / 90.9 |
| back, kinkbit | 200 → 200 | 3381.737 / 1.504 / 1.504 | 98.0 / 89.8 / 89.8 |
| updown, none | 2 → 1 | 0.187 / 0.187 / 0.187 | 98.3 / 98.3 / 98.3 |
| updown, line | 2 → 1 | 0.189 / 0.189 / 0.189 | 98.3 / 98.3 / 98.3 |
| updown, smooth | 2 → 1 | 0.192 / 0.192 / 0.192 | 98.4 / 98.4 / 98.4 |
| updown, kink | 174 → 4 | 0.764 / 0.742 / 0.764 | 85.1 / 57.9 / 84.6 |
| updown, wave | 198 → 0 | 5.465 / 10.607 / 5.465 | 76.9 / 53.2 / 76.9 |
| updown, ripple | 151 → 4 | 0.582 / 0.922 / 0.613 | 87.1 / 72.5 / 86.6 |
| updown, offset | 200 → 188 | 2.717 / 0.191 / 0.378 | 93.8 / 98.2 / 98.3 |
| updown, gain | 200 → 188 | 3.401 / 0.191 / 0.409 | 96.0 / 98.2 / 98.2 |
| updown, weak | 200 → 199 | 2.773 / 0.212 / 0.237 | 94.2 / 98.0 / 98.1 |
| updown, top | 200 → 200 | 6.280 / 0.924 / 0.924 | 85.0 / 96.6 / 96.6 |
| updown, bit | 200 → 200 | 6.303 / 0.965 / 0.965 | 84.6 / 95.7 / 95.7 |
| updown, both | 200 → 200 | 6.302 / 0.975 / 0.975 | 84.6 / 95.6 / 95.6 |
| updown, kinkbit | 200 → 200 | 6.268 / 1.199 / 1.199 | 84.9 / 92.4 / 92.4 |
| six, none | 0 → 0 | 0.144 / 0.144 / 0.144 | 98.0 / 98.0 / 98.0 |
| six, line | 0 → 0 | 0.144 / 0.144 / 0.144 | 98.1 / 98.1 / 98.1 |
| six, smooth | 0 → 0 | 0.144 / 0.144 / 0.144 | 98.2 / 98.2 / 98.2 |
| six, kink | 200 → 0 | 0.326 / 0.759 / 0.326 | 99.8 / 81.3 / 99.8 |
| six, wave | 197 → 0 | 0.565 / 0.164 / 0.565 | 99.9 / 99.9 / 99.9 |
| six, ripple | 184 → 2 | 0.153 / 0.144 / 0.153 | 99.0 / 99.0 / 98.9 |
| six, offset | 200 → 199 | 0.321 / 0.144 / 0.144 | 98.8 / 98.0 / 98.0 |
| six, gain | 200 → 194 | 0.321 / 0.144 / 0.144 | 97.8 / 98.0 / 98.2 |
| six, weak | 200 → 200 | 0.332 / 0.162 / 0.162 | 98.6 / 97.4 / 97.4 |
| six, top | 200 → 200 | 0.884 / 0.735 / 0.735 | 96.6 / 95.4 / 95.4 |
| six, bit | 200 → 200 | 0.911 / 0.769 / 0.769 | 96.0 / 95.6 / 95.6 |
| six, both | 200 → 200 | 0.911 / 0.871 / 0.871 | 96.0 / 93.6 / 93.6 |
| six, kinkbit | 200 → 198 | 0.954 / 1.066 / 1.065 | 97.1 / 92.3 / 92.3 |

Kinks, waves and ripples are bends: picking a change there is wrong. Offset, gain, weak, top, bit, both and kinkbit
have a change: picking it is right. Two runs up and back still take a wave for a change (170 of 200), and the bars then hold 73 %.

```
cd scripts/harness/inl
node check-driftbasis.mjs --seeds 200 --first 700000 --layouts updown --models poly,auto [--no-bends]
```

## 2. "Change per run" is Automatic

- **Way back:** None in the field, its Default button and undo.
- **Old files keep their results.** A session file or link made before does not name the choice, so it opens with
  None. New files carry `defaults: 2` (links `d: 2`), and `lib/inl/export/oldDefaults.ts` names the old defaults for a
  file without the stamp. A file that names a choice keeps it. The settings the browser keeps between visits follow the
  new default, as they are not a saved result.
- The pooled results do not use it, so no headline moves unless "Combine" is the drift model (section 5).
- The K30 warning that a bending drift can hide in the INL counted the change per run as drift. From three runs on, when
  the change beat the bends, it now counts the drift alone. In 200 logs with six runs
  it warned of an offset change 198 times before (the bars held 98 %), and once now; a weak bit's change 197 times, now
  once. A kink with a moved bit is still warned of in 161 of 200.
- The search for a change is two to four times faster with the same numbers (`driftPress.ts`: all leave-one-out errors from
  one factorisation). On this laptop, under load, old automatic → new: 10 bit × 4 runs 1640 → 840 ms, 12 bit × 4
  6623 → 2363 ms, 14 bit × 2 5217 → 2788 ms. None takes 247, 465 and 1088 ms.

## 3. BL587: the DNL's bars

`lib/inl/stepBars.ts`, used by `linearityPool.ts` and `linearityTable.ts`; numpy: `ref_steps.py`; the exported Python
script: `lib/inl/export/scriptSteps.ts`.

- The steps that switch the same bits (one carry order; with thermometer MSBs, one segment) share one change per run and
  have a residual each. The 95 % half-width is the h that an error passes in 5 %, over every size of the two variances
  that so few runs leave open. It replaces Welch-Satterthwaite with a pooled floor. u is the estimate itself; k = h/u.
- **A step alone in its group** (mid-scale) has no residual of its own and takes the other groups', scaled by its noise.
  There the noise is taken off inside the integral, `max(0, D²/X − S²/Y)`. Taken off first, as in K27d's `shared`, an estimate
  near zero says that nothing changed: made-up groups of one step then held 87.5–94 %, and now hold 96.3–98.8 %.
- A step whose group no two runs hold takes the second smallest of the orders' estimates, as before.
- The drift path: the model's own uncertainty joins as an independent 95 % half-width, in quadrature. The
  pooled − normalised difference joins the same way.
- The page's sum over a coarse grid differs from numpy's fine one by up to 1.7 % of a bar (harness limit 2 %).
- Values (DNL, INL) and the INL's bars do not move. Two chart hashes and the `inputs-svg` / `look-golden` hashes with DNL
  bars were taken again: item by item, only the path of the DNL's error bars differs from the engine before.
- Cost of the steps' terms: 12 bit × 2 runs 4 → 102 ms, 14 bit × 2 12 → 202 ms, 16 bit × 2 45 → 521 ms, in the worker.

Share of steps whose 95 % interval holds the true DNL, 200 logs from seed 7000, P / A − B matched:

| case | before | now |
|---|---|---|
| drift, 2 long runs | 93.4 / 90.4 | 95.6 / 93.2 |
| drift, 3 long runs | 95.9 / 94.9 | 95.7 / 94.9 |
| no drift, 2 long runs | 96.3 / 94.4 | 98.0 / 96.0 |
| no drift, 3 long runs | 97.1 / 95.9 | 97.1 / 96.3 |
| 4 long runs | 96.8 / 94.7 | 96.2 / 93.9 |
| 6 long runs | 97.1 / 97.2 | 96.3 / 95.2 |
| segmented, 3 runs | 96.3 / 95.7 | 96.0 / 94.7 |
| code step 2, 3 runs | 95.5 / 95.4 | 96.1 / 95.6 |
| offset, gain alone, 2 runs | 97.4 / 95.1 | 98.3 / 96.2 |
| offset, gain alone, 3 runs | 97.5 / 96.1 | 97.4 / 96.3 |
| drift path, 4 short runs | 97.1 | 98.1 |
| drift path, owner 3 runs | 96.2 / 95.9 | 95.9 / 95.0 |

Over all cases 93.2 to 98.3 %, before 90.4 to 97.5 %. 4 runs A − B (94.7 → 93.9) and the segmented DAC (95.7 → 94.7) lost up
to 1 %, as K27d's study expected. The standard error of a share, over seeds, is about 1 %. The INL's shares are the same
to the digit. (A − B "before" is not K27d's column for every case: the pair stage has changed since.)

```
npm run check -- --coverage 200 [--cov-cases temp2,pathO]
```

## 4. The ADC levels' shared readings, on by default

- `DEFAULT_ADC_SETTINGS.correlated` is true; the box "Neighbouring levels share readings" under Advanced in the Test
  section is the way back, with undo. Advanced opens by itself when the box is off, and the settings line says "off".
- **Values do not move**, those of the ½ crossing neither (BL713): in the ten made-up sweeps below every level, DNL and INL is
  equal to the last digit with the box on and off. Only uncertainties of differences change.
- A stepped test in a session or link made before opens with the box off (`oldDefaults.ts`), so its saved uncertainties
  stay. The stamp covers both K31 defaults: none of these versions was published between them.
- The report and the exported Python script follow the result's own setting, and say which one it was.

Median standard uncertainty in LSB, off → on (end-point line):

| sweep | DNL u | INL u | time, ms |
|---|---|---|---|
| 6 bit, noise 0.3 LSB, step 0.1 | 0.0257 → 0.0256 | 0.0228 → 0.0228 | 5 → 2 |
| 8 bit, noise 1 LSB, step 0.1 | 0.0471 → 0.0379 | 0.0421 → 0.0421 | 11 → 9 |
| the same, ½ crossing | 0.0656 → 0.0605 | 0.0594 → 0.0594 | 14 → 10 |
| 10 bit, noise 2 LSB, step 0.25 | 0.1350 → 0.0832 | 0.1163 → 0.1162 | 9 → 11 |
| 12 bit, noise 0.3 LSB, step 0.1 | 0.0330 → 0.0329 | 0.0295 → 0.0295 | 90 → 98 |
| 12 bit, noise 3 LSB, step 0.25 | 0.1652 → 0.0853 | 0.1402 → 0.1401 | 40 → 52 |
| the same, ½ crossing | 0.2272 → 0.1338 | 0.2354 → 0.2354 | 82 → 81 |
| 14 bit, noise 1 LSB, step 0.25 | 0.1286 → 0.1033 | 0.1165 → 0.1165 | 100 → 119 |
| 16 bit, noise 2 LSB, step 0.5 | 0.3515 → 0.2165 | 0.3088 → 0.3088 | 183 → 211 |

A missing code's two levels are one and the same, so its DNL of −1 has the uncertainty 0, as in the histogram test
(before: that of two independent levels). The rounding error left over is set to 0 in the engine and in the script.

That the narrower bars are the right ones is K21's test (`steppedK21.test.ts`): the scatter of 300 runs matches them, and
the independent ones overstate the DNL's. Two chart hashes (`adc-in/trans`) were taken again.

## 5. The owner's logs

End-point line, default settings, value ± 95 % in LSB. The pooled headline does not use the change per run (item 2), and
the logs hold no ADC test (item 4), so only item 3 can move it.

| log | max DNL ± before | ± after | median DNL ± before → after | max INL ± (unchanged) |
|---|---|---|---|---|
| A0 | −0.2071 ± 0.06571 | 0.06580 | 0.00193 → 0.00250 | −0.1063 ± 0.03200 |
| B0 | −0.2043 ± 0.05798 | 0.05809 | 0.00429 → 0.00176 | −0.1078 ± 0.02926 |
| A0 − B0 | −0.2057 ± 0.06193 | 0.06194 | 0.00263 → 0.00227 | 0.1043 ± 0.03037 |
| A3 | −0.1791 ± 0.00013 | 0.00013 | 0.00012 → 0.00007 | −0.0907 ± 0.00012 |
| B3 | −0.1758 ± 0.00012 | 0.00012 | 0.00014 → 0.00005 | −0.0894 ± 0.00021 |
| A3 − B3 | −0.1774 ± 0.00007 | 0.00007 | 0.00007 → 0.00009 | 0.0890 ± 0.00008 |
| A8 | −0.1721 ± 0.00019 | 0.00016 | 0.00019 → 0.00011 | −0.0871 ± 0.00018 |
| B8 | −0.1688 ± 0.00018 | 0.00016 | 0.00018 → 0.00009 | −0.0861 ± 0.00017 |
| A8 − B8 | −0.1704 ± 0.00008 | 0.00004 | 0.00010 → 0.00014 | 0.0856 ± 0.00011 |

With "Combine" on the drift model, change per run None → Automatic (item 2, same engine):

| log | max DNL | max INL |
|---|---|---|
| A0 | −0.2076 ± 0.0623 → −0.2072 ± 0.0615 | 0.1044 ± 0.0612 → −0.1043 ± 0.0303 |
| B0 | −0.2047 ± 0.0551 → −0.2043 ± 0.0681 | −0.1072 ± 0.0641 → −0.1067 ± 0.0343 |
| A0 − B0 | −0.2062 ± 0.0587 → −0.2057 ± 0.0645 | 0.1058 ± 0.0627 → 0.1048 ± 0.0320 |
| A3, B3, A8, B8 and their differentials | no change | no change |

The INL's sign flips on A0 as two codes of nearly the same size, one on each side, trade places. The spread between A0's runs
goes from 267 (as measured) to 113 (drift alone) to 17 µV RMS (with the change); bit 5 moved by 861 µV, the offset by 797.

## 6. Checks

Each run under the harness lock, unless said.

| check | result |
|---|---|
| typecheck, check:repo | pass |
| INL unit tests, Node 22 | 810 of 810 |
| `npm run check`, MEAS folder | the ten known t-factor differences (2.3 to 3.9e-9) and B-SETTING (145–155 ms against 100). The last run, while Windows ran its own maintenance, also had B-REDETECT 415 ms, B-1M 2004 ms (limit 2000) and B-SETTING 205; the two runs before it had not |
| `npm run a3`, A3/B3 and A8/B8 | pass (after item 3; item 4 does not touch them) |
| `npm run bench` | pass |
| `npm run ui`: drift, adc, results, settings, report, exports, bjs | pass; B-JS 112.6 kB of 113.5 |

- The areas ran on the tree with items 1 to 4. After them only the rounding of a missing code's uncertainty changed, and
  `check`, the unit tests and `adc` ran again on that.
- A first repeat of `adc` was cut by my own time limit with a crashed page; the full repeat passed.
- The three goldens were taken on Node 22 and pass on Node 26 too.
- Some unit tests of items 1 and 2 ran without the lock, against the brief.
- `ui-report.mjs` expects the script's new `"run_change": True` (the coordinator's note).
- The four chart hashes that failed in K32's last run were the DNL bars of item 3, changed on purpose; taken again.

## For the coordinator to merge

**Module map**

- `modules-linearity.md`: K31 (BL587): [stepBars.ts](../../lib/inl/stepBars.ts): `stepGroups(steps)` (per group of steps that
  switch the same bits: the shared change per run, the residual, and the variance at every node of what the runs leave
  open) and `stepHalfWidth(group, w, share, from)` (the 95 % half-width). `stepTermsJob` (linearityPool.ts) takes the bit
  model and returns `StepRunTerm.half`; `LineVar.dnlHalf` (linearityTable.ts) carries it to `dnlK`.
- `modules.md`, the drift model: [driftPress.ts](../../lib/inl/driftPress.ts): the leave-one-out errors of the change-per-run
  candidates; `bendsPress` (drift.ts): the bending drift a change must beat from three runs on.
- `modules-export.md`: [scriptSteps.ts](../../lib/inl/export/scriptSteps.ts): the script's `step_terms`;
  [oldDefaults.ts](../../lib/inl/export/oldDefaults.ts): `DEFAULTS` (the stamp), `namedDefaults`.
- `modules-harness.md`: `ref_steps.py` (ref.py's steps, scipy); `check-driftbasis.mjs --no-bends`, layout `back`.
- `decisions.md` D23: the steps' term is now by the steps that switch the same bits, with the interval of section 3.

**howto.md**

- Line 160: "set the drift model's **Change per run** to *Automatic*" → "leave the drift model's **Change per run** on
  *Automatic* (the default)", and "None" is the way back.
- Line 213: "Both are off until you choose them." → "The ½ crossing is off until you choose it; the shared readings are
  counted unless you turn them off."

**Backlog**: close BL734 and BL587. New rows:

- With two runs, a drift that bends where the second run starts cannot be told from a change per run (up and back: 170 of
  200 waves are taken for one, and 73 % of the INL's bars hold). The warning of K30 is all that says so.

## For the owner

- Nothing to decide. Two runs are still too few to tell a bend from a change: a third run settles it.
