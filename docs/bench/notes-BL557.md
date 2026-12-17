# BL557: a tolerance for "only when it changes" (2026-12-17)

On `bench-ui-c7`; simulated instruments only. Owner's answer: ui-combine-answers.md, last section. Module map:
modules-logplan.md, "BL557".

## The rule, and why

The same while |new − last row| <= abs + rel × |last row|: numpy's `isclose` (b the reference, the last row
written), which the owner knows. With both set the allowances add, so the larger always holds and neither alone
decides; "beyond either" would make a relative 0.1 % useless beside any absolute. The reference is the last row
written, not the last reading, so a slow drift writes a row once it has moved a whole tolerance. Both 0 (and every
older plan): the text as sent, exactly, as BL553. A blank, an off channel and an over range compare only as text.

## Choices

- One absolute for a supply's U and I (V or A); a tool or model plan's absolute applies in each reading's unit.
- The held reading is written as taken (its text may differ within the tolerance); the keep-alive row stays.
- Headers: `(tolerance 0.001 in the reading's unit + 0.1 % of the last row)`; the combine reads it (`DataHead.tol`)
  and says it; its bounds are unchanged.

## Checks (Node 22.24.0)

Bench unit tests 338 of 338 (tolerance.test.ts: 8 new); typecheck and check:repo pass; the owner's dev server
(3060) gave 200 for /instruments/main. No browser or build was run (the owner was testing).

## Browser checks to run

`--m2`, `--m6a`, `--c7` and the full run. Add to check-m2.mjs: on meter 1's back tick "Only when it changes", type
`0,5` in `[data-field="tol-abs"]` (above the simulated meter's noise; check it): the data-plan ends `-chg-tol0.5_0`,
`[data-said="tolerance"]` shows, the summary says "by more than"; start, wait ~15 s, stop: the file has 2 rows (first
and closing) and its `#Logged By` has `(tolerance 0.5 in`; `abc` shows `tol-abs-bad` and keeps 0.5; 44 px at 390 px.
