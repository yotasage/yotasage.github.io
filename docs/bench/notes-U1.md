# Instrument control: step U1, a second look at the page

An independent review of `/instruments/main` as a demanding user would see it (a laptop on a bench, read from a
distance, runs of hours; also a phone), then the fixes. Looked at on the simulated bench in the installed Edge over the
DevTools protocol, at 1280 px light, 1280 px dark and 390 px: empty, four panels idle, logging, one meter's front
panel given back, stopped with files, reloaded with recovered files. A lost instrument could not be produced (the
simulated bench has no control for it), so its look is from the CSS only.

Pictures after the step (logging, meter 2's front panel given back on the desktop ones; the phone one with the note
folded, scrolled to the session bar) are on the workstation in `.local/bench-u1/final/`: `u1-desktop-light.png`,
`u1-desktop-dark.png`, `u1-phone.png`. They are not in the repo: at 78 to 142 kB each they are over its 40 kB file
budget. The pictures from before the step are in `.local/bench-u1/before/`.

## Findings, most important first

| # | What | Where | Before | After |
| --- | --- | --- | --- | --- |
| 1 | "Take it back", "Add instrument", "Start all": white text on the light accent in the dark theme (the CSS asked for a token that does not exist, `--ds-on-accent`). | every primary button, dark | contrast 1.86 | `--ds-accent-ink`: no text under 4.5 in either theme |
| 2 | The reading was not the thing one sees: 34 px digits in a panel 590 px wide, 25 px on a phone. | meter panels | 33.6 px / 25 px | 54 px at 1280 px, 36 px at 390 px, sized by the panel's own width (`cqw`) |
| 3 | The reading moved: its box grew 20 px whenever a minus sign came, and a digit came and went around 1 V (seven significant digits). | meter panels | width 181 to 201 px | one width (326.4 px over 3 s of changing values): a place for the sign, and decimals fixed by the range (40 V: 6), the box as wide as the range needs |
| 4 | A reading that had stopped looked alive: a meter whose front panel was given back kept its bright value; only "Last reading 2.3 s ago" among ten small facts said otherwise. | panels | no difference | value dimmed, and next to it "7 s ago · not updating" in bold (when the instrument is not read, or the reading is older than 5 s) |
| 5 | Whether an instrument logs was a thin green border and the word "Logging" in green 14 px text (contrast 3.75), also while its log stood still. | panels | colour only | a pill in the panel's head with a mark of its own shape and words: filled circle "Logging", two bars "Logging paused" or "Logging: no output on yet" (a supply with every output off), hollow circle "Not logging" |
| 6 | The run's state was a grey sentence after two buttons; Stop all sat 8 px from Start all and looked like any other button. | session bar | 14 px text | "● Logging for 0:00:13" in large with the time in 24 px digits, Start all, a gap, and Stop all at the row's end, heavy with a square |
| 7 | One stray click ended a run of hours: Stop all, a panel's Stop logging or Disconnect, Disconnect all, Remove the simulated instruments. | session bar, panels, Instruments | no question | from 10 minutes of logging on, each asks in its own place ("Logging for 2:13:05. Stop it?", "Yes, stop", "Keep logging"), the keeping answer focused, Escape keeps; a shorter run stops at once as before |
| 8 | The page jumped when a run started: the session bar grew by 81 px (two lines appeared) and pushed the panels down. | session bar | 134 → 215 px | no line appears when a run starts (185 px while logging, the page's height unchanged over the start): the long-run advice is always there, the "joins" line has a twin for before the run |
| 9 | The honest note said "The checks of the page in a real browser are not written yet". They are (47 points). | note | untrue | "The page itself is checked in Edge, also on simulated instruments, so expect rough edges with real ones." |
| 10 | The note could not be put away: 130 px of a phone's screen on every visit. | note | 130 px at 390 px | "Got it, hide this" folds it to one line (36 px), remembered in this browser; "About this tool" opens it again |
| 11 | The long-run advice was an orange warning box for as long as a log ran. | session bar | warn box | a calm line with the accent's bar; the "was hidden" warning stays a warning |
| 12 | Panels were long: 525 px (meter) and 594 px (supply), so the second row of a 2 × 2 was off a 900 px screen. | panels | 525 / 594 px | 378 / 467 px: settings and the link's counters as lines of label and value, the file name on its own line |
| 13 | The same sentence about the gap stood under all four panels. | panels | 4 × | the button's tooltip, and a visible line in the panel whose front panel is given back |
| 14 | "Last reading 0.1 s ago" was rewritten ten times a second. | panels | 10 writes/s | "just now", then whole seconds |
| 15 | Labels in the weakest ink at 11.5 px. | fact labels, "Note written.", dark | contrast 3.75 | second ink (7 and more) |
| 16 | Delete stood 6 px from Download and looked the same. | files | same look | Delete is a quiet underlined word 14 px away; its question focuses "Keep", Escape keeps; a disabled button says why in its tooltip |
| 17 | A paused, lost or frozen instrument's state was a 9 px dot's colour. | panels | colour | a triangle, and the sentence in a band |
| 18 | Phone: the note field was 36 px high, "Add note" fell to a line of its own, the four Instruments buttons made four rows. | 390 px | 36 px | every button and field 42 px, the note and its button on one line, the buttons two by two |
| 19 | "Note written." came after the button and moved the row on a phone; it was part of the field's name for a screen reader. | session bar | | "✓ Note written." on the label's line, a status of its own |
| 20 | Without Web Serial the primary button was the disabled "Add instrument". | Instruments | | "Try with simulated instruments" is the primary one there |
| 21 | The empty page's hint did not say what to press first. | Instruments | | "Start here: press Add instrument and pick its USB port (once per instrument), then Start all. …" |
| 22 | Words: "Missed" in Norwegian was "Uteblitt"; the counters had no explanation. | panels | | "Uten svar"; each counter has a tooltip in plain words |
| 23 | Panels had no name for a screen reader (two are both "HMC8012"). | panels | | `aria-label` with model and serial |

Not changed, and why: the panels' `role="status"` holds only the state sentence, which changes rarely; the numbers
are in no live region, so nothing is announced five times a second. Focus is visible on every control (2 px outline).
No horizontal scroll at 1280 or 390 px in any state. Links in running text are 16 px high (text links are exempt).

## Stop all: the choice

Stopping is not destructive (the files stay, a new Start all writes files numbered on), but a gap in a run of hours
cannot be put back. So: Stop all stands alone at the end of its row, away from Start all and from the note's button,
and says what it is. Under 10 minutes it acts at once, as a test run should. From 10 minutes on it asks once, where
the button was, with "Keep logging" focused, so neither a stray click nor a stray Enter stops the run. It is no mode:
nothing else on the page is blocked while it asks. The same rule guards every other control that would end a log.
The limit is `LONG_RUN_MS` in `components/Bench/BenchTool.tsx`.

## Performance while four instruments log (10 s, `Performance.getMetrics`)

| | script | layout | style | all tasks | layouts | style recalcs |
| --- | --- | --- | --- | --- | --- | --- |
| before, `next dev` | 21 ms | 60 ms | 5 ms | 181 ms (1.8 %) | 102 | 102 |
| after, `next dev` | 18 ms | 46 ms | 20 ms | 170 ms (1.7 %) | 94 | 644 |
| after, static export | 17 ms | 44 ms | 19 ms | 166 to 175 ms (1.7 %) | 90 to 93 | 594 to 611 |

Well under 5 % of a core. A panel is now a size container, so a number that changes lays out its own panel only
(layout time fell by a quarter); the container units cost about six style recalculations per update instead of one,
2 ms a second in all. The page's height does not change while logging.

## Checks

`scripts/harness/bench/ui/check.mjs` on a static export on 3061: 47 passed, 0 failed (44 before, plus u1 the reading
is large and stands still, u2 a reading that is not live says so, u3 a long run asks before Stop all). No selector
of the older checks had to change.

## Left for the owner to decide, or for a later step

- **Units.** The reading is in the base unit, as the log file has it (`0.000480 V`), not as the meter's display
  (`0.480 mV`). Following the display needs each function's ranges checked on the real meter.
- **All four readings on a small laptop.** Four panels side by side need 1500 px. At 1280 px they are two by two and
  the second row's readings start about 850 px down. A session bar that stays at the top, or a compact view of
  readings only, would be a feature.
- **After a reload an events file is listed as "being written" although nothing logs** (seen with the simulated
  bench: 10 rows, Download and Delete off). Whether that is meant is the worker's matter, not the page's.
- The counters' explanations and the front panel's gap line are tooltips: a phone does not show them (the gap line
  appears in the panel once the front panel is given back).
- The 10 minute limit; whether a panel's own Stop logging should ask at all.
- Not looked at: the high-contrast theme, a lost or frozen instrument on screen, real instruments, the header's own
  30 px buttons on a phone (the site's, not this page's).
