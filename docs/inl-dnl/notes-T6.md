# INL & DNL analyser: notes of step T6 (phase 9, checks and docs)

Scope and "done when": [milestones-6.md](milestones-6.md) T6. The state of the phase is in [plan.md](plan.md), "State
at the end of phase 9".

## The ramp's wait (notes-T4.md)

- The cause: FigRamp counted a position not counted yet in one task one frame after the move. Edge started the
  "Counting …" span's opacity animation only after that task, so with a slow count the visitor saw nothing until it was
  over (T4 passed the check only by drawing every figure first).
- The fix: `rampCount(pos, budgetMs)` in lib/inl/theory/adcFig.ts counts on for about `budgetMs` and returns how many
  samples are counted, keeping every position it passes (so moving back down is instant; `rampReady` now asks for the
  counts, and `rampFig` of a counted position is cheap). FigAdc.tsx runs slices of 12 ms, each in a task of its own
  through a MessageChannel (no 4 ms clamp of nested timers), with a frame between them; the readout says "Counting
  {n} samples … {pct}%" and, past a second, ", about {left} s left" from the rate so far (words `busy`, `busyLeft` in
  EN and NB), updated at most every 100 ms (a render per slice cost more than the count at 20× slower CPU).
- Results unchanged: adcFig.test.ts first counts to 10⁶ in the smallest slices, then the existing test compares every
  position with `analyseHistogram`; the hashes of `ramp` and `ramp-1e6` are unchanged.
- Area `theoryfig` checks the forced slow move in the normal lazy state again (17 figures not drawn): "Counting
  1 000 000 samples … 5%, about 7 s left" seen at full opacity, then the readouts of 10⁶ samples. The move takes 7.0 s
  at 20× slower CPU (2.96 s before, unseen); at full speed the slowest move is 45–70 ms (under 150 ms, no wait shown).

## Review of the twenty figures

Contact sheets of element shots (dev server, every figure drawn): Light 1440 EN, Dark 1440 EN, HC 1440 NB, Light 390
NB, Dark 390 EN, HC 390 NB, then panels at full size for HC 390 NB. One fix: **visits** panel B's "Pooled 2.359 ±
0.085 LSB" sat on the 2.5 grid line (struck through in HC); it now goes under the top grid line when that line would
cross it (poolFig.ts; hash of `visits` rewritten, the same on Node 22 and 26). Nothing else read badly: no words
overlap (the area's check), the labels of carry, sine, offsetGain, ramp, stepped, bit0, lsbDef and runTerm are clear
of grid lines and data at 390. runTerm's Y tick "−0,25" has 5 characters but is clear of the axis word (BL480).

## Checks

- Whole `npm run ui`: **1695 PASS, 0 FAIL** (B-JS 116.1 kB; part `theory` 110.6 kB gzip of 138.8; six figure chunks
  25.6 kB). `npm run check` (INL harness): all checks passed (B-OWNER 291.5 ms, B-1M 800.5 ms, B-SETTING 90.2 ms).
- `npm run verify`: passes (typecheck, `npm test` 1413 pass, 3 skipped, 0 fail on Node 26, check:repo, build:export
  70 routes). `npm test` on Node 22.24.0: 1413 pass, 0 fail, 3 skipped.
- Timing tests that failed under load before: `lib/plotter/worker/sliced.test.ts` alone passes on Node 26 and 22 (2 of
  2), and passed inside verify; B-1M and B-SETTING passed in `npm run check` (with the coordinator's dev server and the
  phase 10 agent running).

## Docs

performance.md B-THEORY; howto.md (twenty figures, Figures 4 and 16 move); the status note's "What works" names the
figures (EN and NB); module maps (modules.md `rampCount`, modules-page-theory.md FigRamp, modules-harness-ui-2.md);
claims.md already had every figure. plan.md: phase 8's state moved to plan-done.md (plan.md stays under 40 kB).

## Left for later

BL480 (axis words and grid lines checked by machine), BL481 (the words' part 3), BL482 (printing requests every
figure, with BL477). BL483–BL484 unused.
