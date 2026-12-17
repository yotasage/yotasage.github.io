# L2: logging modes, the page (2026-12-17)

On `bench-ui-c7`; simulated instruments only. The owner's answer: ui-combine-answers.md, last section (BL549, now done).
Engine: notes-L1.md. Module map: modules-logplan.md, "Step L2".

## What the page has

- **Logging mode** (was "Log it as"; "Loggemodus") at the instrument (inspector), model and tool (Settings) levels, one
  control (`PlanControl`): a drop-down of **Every reading** / **One reading every 10 s** / **Mean over 10 s** (the
  items say the seconds the mode would take, so a collapsed drop-down says the x), "As <level>: <whole plan>" first
  below the tool. Under it, while the level has its own plan: a line on what the mode does, the seconds, the format
  radios (HMC format / Plain CSV), the **Only when it changes** box with its one-line meaning.
- One line everywhere a plan is said (Instruments that differ, "Applies at the next start", "As …"): "One reading
  every 10 s, HMC format, only when it changes" (`planSummary`).
- The card while it logs an interval plan: "Updates every 5 s while it logs" (and the log word's title).
- Combine files: ".gz" beside Download of the made file (the Files view's path, `download(…, true)`).

## Choices (and why)

- Words: "One reading every x s" rather than "Every x seconds": "every" alone reads as "every reading", and "one
  reading" says it is an instantaneous value, not a mean. Bokmål "Én måling hvert x s", decimal comma (`bench.plan.decimal`).
- The mean's seconds are a select of 1, 2, 5, 10, 30, 60 (the engine's list, D70), not a text field that refuses
  most numbers; the interval's are a text field (`inputMode="decimal"`, "2,5" accepted), a wrong text kept on screen
  with "From 0.5 to 3600 s…; still 5 s." and not applied.
- A mode change keeps "only when it changes", the seconds between the timed modes (a mean takes the nearest allowed),
  the format between every reading and an interval; leaving a mean goes back to HMC (its CSV was never a choice).
- Each change is applied to the plan as the settings hold it then (a functional update), so quick changes build on
  one another (the harness picks a whole plan in four steps).
- The mean's format is said as text ("Format: plain CSV only, since a mean has columns for min, max and count…"),
  not a disabled radio.
- The "only when it changes" line is always shown under its box (it explains the box), not only when ticked.

## Checks (Node 22.24.0)

Bench unit tests 324 of 324 (planMode.test.ts: 4 new); typecheck, check:repo, build:export (71 routes). Browser
`--m2` 14 of 14 (t11 new: rows 5.00/5.04/4.95/5.02 s apart; 44 px at 390 px), `--m6a` 13 of 13 (z10 new: the
combined .gz, 750 B for 2 103 B, same bytes), `--c7` 15 of 15. Screenshots of the inspector's Logging part at
1280 and 390 px looked as intended.

## Fix after the full run

The full browser run after L1–L3 passed 232 of 233: l6 (check-looks.mjs, "no Front panel look anywhere") counted 2
things left of the removed look. The page was right; the probe was too broad. Its `drawn` count matched every
`[data-said]`, which in step U3 marked only the Front panel look's spoken line (`data-said=""` in its bezel). Since
then `data-said` names what a note says all over the page, and this step's log plan in the open Settings panel shows
two such notes ("mode" and "changes"). The probe now counts only `[data-said=""]`, and l6's detail prints each count
per state (drawn, options, buttons, named, inScreens). The full run then passed 233 of 233 (l6: 0 in every count);
the bench unit tests pass 330 of 330, and typecheck and check:repo pass.
