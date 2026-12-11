# Notes from V6a: the Guide's chapter on captures, its figures, howto.md and the status note

Step V6a of [feedback-2.md](feedback-2.md) ("The Guide and figures", R28). Decisions D630–D637, module lines and the
backlog item are at the end, for the coordinator to merge.

## What changed

- **The chapter "Captures, tiles and logs"** (`serialGuide.captures.*`, section id `captures`) sits between Ports and
  Logging. It replaces "Tiles and their loggers" and the Logging section's captures paragraph, and describes the page
  as it is after V0–V4: the model (a capture names a value; a tile is a port and a value; a logger is a port, values
  and a row), the list (Captures section, readings, Used by), the steps (the kinds, modifiers, ignore upper/lower
  case, pairs and a regex of one's own), making one (Capture this value, +, examples with Use, the strip's offer), the
  builder's two homes (Inspector › Capture and the Captures view, one draft, Apply/Add to the list, Revert), the
  sample line and the terminal's marks, As a regular expression with Explain and Edit, tiles (+ Tile, pins, Port and
  Value, Waits for …, Comes from, Edit the capture, no logger needed), what a logger writes (Values and row, New
  capture…, chips, the text template, raw, when a row is written) and Used by both ways, Rename and ×. Six part
  headings (`h:` blocks, `<h4 id="serial-guide-captures-<part>">`: list, steps, build, tiles, logs, used).
- **Other Guide words** brought up to date: the first minute (the capture `temp`, the Captures tab), the page sketch
  (Monitor · Captures · Logs · Guide; Ports, Captures and Loggers; the Capture tab; the Inspector toggle at the
  toolbar's end), Log this value (capture, CSV logger and tile; Capture this value makes only the capture) and the
  editor paragraph. The old tile sketch is gone. Both word files are about 23.7 kB, so no `serialGuide2` was needed.
- **Figures** (`components/Serial/GuideFigures.tsx`, styles in `SerialGuide.module.css`, each `role="img"` with its
  content in words as the label, studio tokens only, Mark/MarkText under forced colours):
  F1 the flow (fixed words); F2 the lab board's line with 31.25 marked and its steps (contains “T1”, between “T1 ”
  and “ C”, a number), each with what it leaves, then `Value: temp = 31.25 °C`; F3 the value temp in tile T1
  (31.30 °C), a CSV file and a text file with the template `{time}  T1 = {temp} °C`; F4 a device printing temp and
  hum on lines of their own and the file at most every 2 s with the latest values; F5 the regex
  `T1 (?<temp>-?\d+(?:\.\d+)?) C` in its six pieces. F2, F3, F4's file and F5 are worked out when the Guide draws them
  by `lib/serial/page/guideFigures.ts` (runSteps, compilePattern/compileSteps, previewLogger over a MemorySink,
  explainRegex), checked by `guideFigures.test.ts` (also that its lab capture is the simulated device's own).
- **The builder's `?`** (`GUIDE_ID` in CaptureBuilder.tsx) lands on "A capture's steps" (`serial-guide-captures-steps`).
- **howto.md**: "What it does", the first minute, the tabs, the Inspector paragraph (the Capture tab; the panel-right
  button at the toolbar's right end shows and hides it, on a phone the bottom bar's Inspector), Log this value, the
  editor, and a section "Captures, tiles and logs" in place of "Values strip". The Limits line that said the phone
  layout was not done is now what the page does (sheets from the bottom bar).
- **The status note** says that values are found by captures made of plain steps, that steps are checked against the
  same steps done one by one, and that the builder is in two places to see which works best (EN and NB).

## Verification

- `npm run verify` passes: both typechecks, `npm test` 1454 tests (1451 pass, 3 skipped, 0 fail; guideFigures.test.ts
  5 of them), `check:repo` (EN/NB parity included), `build:export` 70 routes.
- `UI_ONLY=guide,phone,bjs npm run ui`: 57 PASS, 0 FAIL (U4b's guide rows with the chapter in the section list; V6a's
  seven guide rows and one phone row). **B-JS 118.2 kB** (the Guide is a lazy part; the note's longer words are the
  only first-load change).
- Shots in `.local/serial-shots/v6a-guide-1280-{light,dark,nb}-*.png` and `v6a-guide-390-{light,dark}-*.png`, looked
  at: F1's line box was shortened to `… T1 31.25 C`, F3's tile moved beside the value so the files get the width (no
  dates broken over lines at 1280 or 390 px), and the mono figures turn ligatures off (`>-` was drawn as one glyph).

## Open points

- The `?` of each step could open the part about its own kind group (BL634).

## For the coordinator to merge

### Decisions (decisions-build-7.md)

| ID | Decision | Status | Why |
|---|---|---|---|
| D630 | **The Guide's chapter "Captures, tiles and logs" sits between Ports and Logging** and replaces "Tiles and their loggers" and the captures paragraph; its parts have headings of their own (`h:` blocks, ids `serial-guide-captures-<part>`). Its words stay in serialGuide.ts and serialGuideNb.ts (about 23.7 kB each, under the 30 kB line) | Chosen 2026-12-11 (V6a) | The model before the details of logging; part ids give the builder and later links a place to land |
| D631 | **The builder's `?` lands on "A capture's steps"**, one place for every kind of step, not one id per kind group | Chosen 2026-12-11 (V6a) | The kinds are one short list in that part; one id per group needs CaptureSteps to hand its step's kind to `onGuide` (BL634) |
| D632 | **F2, F3, F4's file and F5 are worked out by the engine when the Guide draws them** (lib/serial/page/guideFigures.ts: runSteps, compileSteps, previewLogger, explainRegex); F1 and F4's device lines are fixed words. F4's file is the engine's too, though the brief allowed fixed words | Chosen 2026-12-11 (V6a) | A figure cannot drift from the tool; F4 then shows what the throttle really writes (the first row's empty hum) |
| D633 | **F2 puts "Lines that contain “T1”" in front of the lab board's own two steps; F5 is the lab board's own capture compiled** (the regex the owner quoted). The figures' lab capture is checked against the simulated device's | Chosen 2026-12-11 (V6a) | F2 shows all three kinds of step (which lines, narrow, read); F5 is the device's real regex |
| D634 | **F3's times are at a fixed UTC+1** (`2026-12-11T10:02:03.512+01:00`); F4's file uses "since" times, its device lines seconds from the first | Chosen 2026-12-11 (V6a) | The same figure for every visitor and the harness; F4 narrow enough for 390 px |
| D635 | **The chapter names controls in bold as before (D484), not as links**; the harness checks that each one it names is on the page and labelled with that name | Chosen 2026-12-11 (V6a) | D484's reasons hold: many of them exist only in some states |
| D636 | **The Guide's part registers the builder's words** (serialCapture.ts, step sentences and Explain) | Chosen 2026-12-11 (V6a) | The figures speak the builder's own words, so they match it in both languages |
| D637 | **The status note** adds captures made of plain steps, their check against the steps done one by one, and the builder's two homes "to see which works best"; nothing else changes | Chosen 2026-12-11 (V6a) | CLAUDE.md "Working with Claude": honest, short and kind |

### Module lines (modules-page-2.md)

- `GuideFigures.tsx` (V6a): the Guide's figures F1–F5 (`FlowFigure`, `StepsFigure`, `UsesFigure`, `LatestFigure`,
  `RegexFigure`; test ids `serial-guide-fig-flow|steps|uses|latest|regex`, `serial-guide-f2-line|step|left|value`,
  `serial-guide-f3-tile`, `serial-guide-file` with `data-format`, `serial-guide-f5-regex|piece`), drawn by
  `SerialViews.tsx`'s `fig:` blocks; `h:<part>` blocks are the chapter's part headings. Words `serialGuide.captures.*`
  and `serialGuide.fig.*`; styles in `SerialGuide.module.css` ("the chapter's figures").
- Harness `ui-v6a.mjs` (`v6aGuide` in area guide, `v6aPhone` in area phone); `ui-u4b.mjs`'s section list names the
  chapter.

### Module line (modules.md)

- `lib/serial/page/guideFigures.ts` (V6a): what the Guide's F2–F5 show, run by the engine (`figureSteps`,
  `figureUses`, `figureLatest`, `figureRegex`, `LAB_LINE`, `LAB_CAPTURE`); `guideFigures.test.ts`. Loaded with the
  Guide's part only.

### Backlog (other.md; next free BL634)

- **BL634** The capture builder's `?` on each step opens the Guide's part on that step's kind group (which lines,
  narrow it down, read it as, modifiers): CaptureSteps hands the step's kind to `onGuide`, the Guide gets an id per
  group. (V6a, D631.)
