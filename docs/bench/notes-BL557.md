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

- ~~One absolute for a supply's U and I (V or A)~~: replaced the same day, see "Supplies: V and A" below. A tool or
  model plan's meter absolute applies in each meter's reading's unit.
- The held reading is written as taken (its text may differ within the tolerance); the keep-alive row stays.
- Headers: `(tolerance 0.001 in the reading's unit + 0.1 % of the last row)`; the combine reads it (`DataHead.tol`)
  and says it; its bounds are unchanged.

## Supplies: V and A (2026-12-17, second fix)

One absolute for a supply's U and I (0.01 = 10 mV and 10 mA) fitted badly, so a supply's absolute is now per
quantity. Model, additive: `Tolerance { abs, relPct, absV?, absA? }`. A meter uses `abs` (its reading's unit) and
ignores `absV`/`absA`; a supply compares U1 and U2 with `absV` (V), I1 and I2 with `absA` (A), each falling back to
`abs` when absent, so every plan stored before (abs only) reads and behaves as it did, and so do plan values
(`-tol0.5_0`; new ones add `_v<V>_a<A>`). Setting a supply's Voltage or Current writes both parts, so neither keeps
following a meter's absolute afterwards. A quantity whose own parts are all 0 compares exactly (a meter in a plan with
only a supply's parts, a current with only `absV`). Relative stays one, for both.

At the tool level all three absolute fields always show ("Meter", "Supply, voltage", "Supply, current") with a line
saying which applies to which: the tool's plan reaches every instrument, also one connected later, so hiding a
supply's fields while only meters are present would leave a supply added later silently on the meter's number. A
model row shows its kind's fields (HMC8042: Voltage and Current; any other: Absolute); an instrument shows its own,
or all three before it is known. The summary says "0.01 V / 0.005 A + 0.1 %" for a supply (the numbers as typed, in
the fields' units) and "0.5 for a meter, 0.01 V / 0.005 A for a supply + 0.1 %" at the tool level when a supply's
parts are set.

Headers and the events file: a supply's now `(tolerance 0.01 V and 0.005 A + 0.1 % of the last row)`, also for an
old abs-only plan (`0.01 V and 0.01 A`, the same numbers it compares with); a meter's are unchanged. `TOLERANCE_RE`
reads both forms and files written before; the combined header says `0.01 V and 0.005 A + 0.1 %`. PROTOCOL 17 (the
wire's `tolerance` gained two optional fields). Checks: bench unit tests 347 of 347 (`toleranceSupply.test.ts`: 9
new; one assertion of `tolerance.test.ts` now expects a supply's header in V and A); typecheck and check:repo pass;
the owner's dev server (3060) gave 200. No browser or build was run. Browser checks to add: a supply's card shows
`tol-absV` and `tol-absA` (no `tol-abs`), the tool level all three and `data-said="tolerance-which"`, 44 px at 390 px.

## Checks (Node 22.24.0)

Bench unit tests 338 of 338 (tolerance.test.ts: 8 new); typecheck and check:repo pass; the owner's dev server
(3060) gave 200 for /instruments/main. No browser or build was run (the owner was testing).

## Browser checks to run

`--m2`, `--m6a`, `--c7` and the full run. Add to check-m2.mjs: on meter 1's back tick "Only when it changes", type
`0,5` in `[data-field="tol-abs"]` (above the simulated meter's noise; check it): the data-plan ends `-chg-tol0.5_0`,
`[data-said="tolerance"]` shows, the summary says "by more than"; start, wait ~15 s, stop: the file has 2 rows (first
and closing) and its `#Logged By` has `(tolerance 0.5 in`; `abc` shows `tol-abs-bad` and keeps 0.5; 44 px at 390 px.
