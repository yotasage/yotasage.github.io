# Step K18: Export tab writers, part 1 (BL280 from K17, BL493, BL497's `A-B` stems; the rest → K18b)

Done 2026-12-19 on `inl-dnl-3`, beside step K7p (page) in the same worktree. Module lines:
[modules-export.md](modules-export.md) (script.ts, tables.ts), [modules-export-tab.md](modules-export-tab.md) (names.ts),
[modules-harness-ui.md](modules-harness-ui.md) (ui-report.mjs, ui-exporttab-c.mjs).

## What the visitor gets

- **BL280.** The numpy script (`<logs>_inl_from_visits.py`) now gives the 95 % error bars the analyser shows: per code
  the DNL bar (D23: the visits' own noise, the run-to-run steps pooled by carry order) and the INL bar (the run model of
  K6c with two or more runs, else D23's), the pooled − normalised term when the runs hold different codes, and D9's
  normalised combining (`--combine`). Student t is computed with numpy alone (the incomplete beta function by its
  continued fraction, Newton's method; Hill's expansion from 1e5 degrees of freedom): equal to the closed forms for
  1, 2 and 4 df to 1 ulp. The printed table has `+-95 %` columns, `SUMMARY` gives `U95=` beside max |DNL| and |INL|,
  `--out` writes `DNL U95 (LSB)` and `INL U95 (LSB)`, and a `Run model:` line says how many runs and columns it used.
- **The pair's differential.** The visits CSV now carries the shown pair's paired visits as rows of the log "A − B"
  (P − N over the readings paired in time, on P's code and run; Role "matched" for those the analyser's matched
  differential uses) and a column "In runs" (every run a visit belongs to). The script recomputes the matched
  differential from them like a log, and says so when the analyser showed the differential pooled separately.
- **BL497 (part).** A pair's figure files are named `A_B_A-B_inl.pdf` instead of `A_B_A_−_B_inl.pdf` (a minus sign or
  en dash with its spaces becomes `-` in every stem).
- **BL493** was already done: E4a's TikZ writer has clock ticks for the Drift (`11:00 … 11:30`, "Clock time") and the
  Sweep (`09:00:10 …`, "Time (UTC)") in check-tex's cases; the row was left from E0's plan.

## Checks

- `npm run ui -- --area exporttab,exports,bjs,report` (owner's A0/B0): 128 pass, none fails. New: the visits CSV's
  "In runs" and 146 paired rows (142 matched); the script with `--out` gives the analyser's Codes CSV for A, B and
  A − B, every code's DNL and INL equal and their U95 bars within 4·10⁻¹¹ (A0's max |INL| −0.1063 ± 0.0320 at 32,
  A0 − B0's +0.1043 ± 0.0304 at 31, as notes-K6c.md); the pair's stems are `A-B`.
- **B-JS 118.5 kB** (nothing added to the first load).
- Unit tests: report.test.ts (the `ANALYSIS` data, the bars' functions, numpy alone), tables.test.ts (the matched rows
  are `pairRecords`' records one by one; every run's visit lists its run), names.test.ts. Both typechecks clean.
- Against ref.py's numbers on check-linearity's eight cases the port agrees to 4·10⁻⁹, all of it scipy 1.11.3's t
  (its t(0.975, 2) is 4.302652729911275; the exact value is 4.302652729749462).
- `npm run check` (check-py, check-tex): see the commit; the writers of figures are unchanged by this part.

## Left for K18b

BL489 (the settling chart's Python and TikZ, its step field), BL497's Sweep From/To and settling step fields and the
stem clashes (`a` and `a_matplotlib`), BL496 (texts on data in TikZ and Python), BL455 (the Sweep's Python colour band
and run bars), BL452 (one script or notebook for the session), BL498's INL part (name a closed source in the Source
field and mark its row).
