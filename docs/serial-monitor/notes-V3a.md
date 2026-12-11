# Notes from V3a: the capture builder in Inspector › Capture

Step V3a of [feedback-2.md](feedback-2.md) (R24–R27; "The builder", "Where it lives", "Examples"; D502, D503, D508).
Decisions D580–D589 below, for the coordinator to merge into [decisions-build-6.md](decisions-build-6.md).

## What changed

- **The builder** (`components/Serial/CaptureBuilder.tsx`, lazy, with `CaptureSteps.tsx`, `CaptureValue.tsx`,
  `CaptureRegex.tsx`; styles `styles/SerialCapture.module.css`; words `serialCapture.b.*` in
  `lib/ui/i18n/serialCapture.ts` and `serialCaptureNb.ts`): one capture of `settings.captures`, edited as a draft and
  applied as one undo entry. From the top: the sample line with the value marked and "◂ n of m ▸" through the shown
  port's last 200 lines the capture finds (a paste field with no port shown); the steps as cards (a menu of the kinds
  that fit at that place, the step's fields, "ignore upper/lower case", ↑ ↓ ×, `?` to the Guide, what the step leaves
  of the sample with the kept part marked, the check's message under the step it is about); "+ Add a step" with only
  the kinds that fit; the value: name, unit, modifiers (V1a's catalogue), the result `= 31.25 °C` run as the worker runs
  it, "Used by" with its tiles and loggers as links; "As a regular expression" (folded) with Explain (pieces listed,
  each marked in the regex while pointed at or focused) and Edit; the examples while the capture is new or has no steps.
  A hand-written regex opens as a regex field with Explain and a row per group (name, unit, modifiers); a pairs capture
  as a row per label (label, name, unit, modifiers).
- **Library** (`lib/serial/page/captureBuild.ts`, tested by `captureBuild.test.ts`): the kinds that fit at a place
  (D520's order), new steps, moves; "Capture this value" (`suggestedCapture`: V1a's `suggestSteps`, the list's own
  capture when it has the same steps, a free name by `uniqueValueName`, `suggestRule` when no steps find it); an example
  as a capture of the list (`exampleCapture`, V5a's catalogue); Edit (`toRegex`); a regex's columns written out
  (`regexWithColumns`); the capture as the engine runs it (`engineSpec` through `pickCaptures`, `lineRunner` with
  mods.ts loaded); its value spans and the terminal's `markerOf`; Apply (`applyCapture`: checked as a capture from
  outside, names free among the other captures, a renamed value carried to its tiles and loggers by `renameValue`).
- **Inspector › Capture** (`RightTab` `capture`, after Tile; `serial.rt.capture`): shown while a capture is open in the
  builder (`useCaptureEdit.ts`, first load: the ask and the draft, so a draft outlives its tab). `openCapture(id | null,
  pick?)` in SerialTool.tsx replaces V2b's stand-in (which still records `window.__serialCaptureOpened` for V2b's rows):
  every opening selects the tab and opens the sidebar. Called from the Captures section (V2b), "Comes from" and the
  logger editor's Values (V2b's links), Inspector › Tile's "Edit the capture" (`useValues.editCapture` now opens the
  tile's value's capture; the button shows whenever the list has the value), and "Capture this value".
- **Capture this value**: the terminal's menu and the selection's floating action (now a bar of two buttons,
  `serial-pick-bar`, placed by pickButton.ts as before: Log this value, Capture this value).
- **Marks in the terminal** (D582): `TerminalView.setMarker(fn)`; the row painter asks the marker only for drawn text
  rows, once a line (cached by line number and text), and draws the spans as the `serial-cap` highlight (CSS Custom
  Highlight API, as find's). Set by the builder while it is shown and the Inspector open; cleared when it unmounts.
- **Fixed on the way: the terminal's selection and find highlights were not drawn in the built page.** The built CSS
  module hashes the highlight names as it hashes class names (`.rows ::highlight(serial-find)` became
  `::highlight(_6jl0Qq_serial-find)`), while terminalRows.ts registered the bare names, so the ranges were there (the
  harness counted them) but no style matched. terminalRows.ts now registers each highlight under the module's prefix
  (taken from `css.rows`); the harness looks them up by their ending (ui-find, ui-select, ui-terminal, ui-wrap, ui-v3a).
  Seen in a screenshot of the built page: the capture marks and a Select all are drawn now, before the fix neither was.

## Decisions

| # | Decision | Status | Why |
|---|---|---|---|
| D580 | **The builder edits a draft and applies it** as the logger editor does: "Add to the list" (new) and Cancel, Apply and Revert (in the list); each applied change one undo entry (`commitParts`): `Added the capture …`, `Changed the capture …`. A draft without edits follows the list on undo and redo (a capture undone away becomes new again); a draft with edits keeps them. A new draft whose id another place took gets a free id | Chosen 2026-12-11 (V3a) | Consistency with the logger editor; a half-typed step never reaches the worker |
| D581 | **Capture this value** opens the builder with `suggestStep`'s steps for the clicked or selected value as a new capture (not in the list until applied), the line as its sample; the list's own capture with the same steps opens instead; a taken name gets a free one (`temp_2`); no steps: a regex from `suggestRule`. In the terminal's menu after Log this value, and beside it in the selection's floating bar | Chosen 2026-12-11 (V3a) | R24's done-when: the lab board's temperature with no regex typed |
| D582 | **Terminal marks** are a highlight (`serial-cap`) over the drawn rows only, asked of a marker made once from the capture's regex with indices (steps: the compiled regex; pairs: a label=number finder), cached per line, set only while Inspector › Capture is shown with the sidebar open: no cost otherwise. A hand-written regex marks only after the trial worker passed it | Chosen 2026-12-11 (V3a) | The find highlights' path; the per-frame cost is one regex per newly drawn line |
| D583 | **Edit** puts the compiled regex (with the value's unit, read and modifiers as its column) in the list in place of the steps, one undo entry (`Made the capture … a regular expression`); undo brings the steps back, also for a capture that was new (the draft keeps the steps as `prior`). Unapplied step edits are applied with it | Chosen 2026-12-11 (V3a) | feedback-2.md "Edit turns the steps into a hand-written regex (Undo brings the steps back)" |
| D584 | **Inspector › Capture** is a right-sidebar tab after Tile, shown while the builder has a capture (`useCaptureEdit`'s ask), selected by every opening (D381's rule); its state (ask and draft) lives on the page so switching tabs keeps a draft; × and Escape close it (InspectorFrame), dropping unapplied edits as the logger editor's × does. "Edit the capture" in Inspector › Tile opens the tile's value's capture | Chosen 2026-12-11 (V3a) | D380–D383; R31's first place |
| D585 | **The builder is one component for both places**: `layout="wide"` (sections side by side, examples in a grid) and `frame={false}` (no Inspector head) for V3b's Captures view; it reads the list, the hub and the shown port's mirror from props and assumes nothing of its parent | Chosen 2026-12-11 (V3a) | D503 |
| D586 | **The sample** is the line a capture was opened from (or an example's, or a pasted line) until ◂ ▸ choose one of the shown port's last 200 lines the capture finds (read again every second while shown); with nothing chosen, the newest such line. "n of m" counts those lines; "– of m" when the sample is not one of them | Chosen 2026-12-11 (V3a) | The logger preview's 200 lines (B-PREVIEW) |
| D587 | **A value's name** is checked as typed (a name, not reserved, not another capture's value); a change of name in a capture of the list is applied as `renameValue`, so its tiles and loggers follow in the same undo entry | Chosen 2026-12-11 (V3a) | D553 |
| D588 | **Use** of an example puts its capture (free names) in the draft; the sample is the port's newest line the capture finds when one is shown and has such a line, else the example's own sample line. The examples show while the capture is new or has no steps | Chosen 2026-12-11 (V3a) | feedback-2.md "Examples (R26)"; V5b may refine |
| D589 | **Highlight names carry the CSS module's prefix** (`<hash>_serial-sel`, `-find`, `-cur`, `-cap`, from `css.rows`), so the built page's hashed `::highlight()` rules match; the harness finds them by their ending | Chosen 2026-12-11 (V3a) | The selection, find and capture marks were unstyled in the built page |

## Verification

- `npm run verify` passes (unit tests 1441 pass, among them captureBuild.test.ts: the steps' order, Capture this value
  on the lab board, Edit, F5's Explain, the marker, every example's stated values, Apply with a rename).
- `npm run check` (scripts/harness/serial): 169 rows, 166 PASS, 0 FAIL, 3 SKIP.
- `UI_ONLY=start,terminal,select,find,wrap,loggers,values,phone,keys,bjs,perf npm run ui`: 250 rows, 246 PASS, 3 FAIL,
  1 SKIP; the phone fails were this step's (fixed: the contrast row's double click landed on the selection bar of the
  theme before, and the 390 px row's result showed `(25.1)` beside `25.10`) and passed again in `UI_ONLY=phone`
  (40 of 40); `UI_ONLY=values,select,find,wrap` after the last changes 107 of 107. The third, perf's "B-TYPE: the find
  field at B-RATE" (p95 21.6 and 22.5 ms of 20), failed the same way in earlier steps' logs (p95 23.8, 27.5) and is
  left as it was; the V3a perf rows with the builder open pass: B-RATE 1199 frames p95 16.9 ms at 15 013 lines/s with
  43 values marked, B-SCROLL by wheel p95 16.9 ms.
- B-JS (`bjs`): 118.0 kB of 120 together with V2b's Captures section (116.9 after V2a).

## What V3b needs

- Place `CaptureBuilder` (lazy.tsx) in the Captures view with `layout="wide"` and `frame={false}`, the same `ed`
  (`useCaptureEdit`'s return, `cap` in SerialTool.tsx), hub, settings, history, mirror, viewRef. An edit in one place is
  seen in the other because both read the same draft. The marks follow whichever is mounted and `open`.
- The sample shows one line; the wide view may want several (the `matched` lines are computed already).
- The strip's offer (D509) is V2a's and V2b's; the builder opens pairs captures as rows of labels.

## For the coordinator to merge

### Module lines (modules-page.md)

- `components/Serial/CaptureBuilder.tsx` (lazy): the capture builder over one capture of the list (draft, Apply,
  sample, sections, marks in the terminal), Inspector › Capture; `layout`/`frame` for the Captures view.
- `components/Serial/CaptureSteps.tsx`: the step cards, "+ Add a step", what each step leaves (`Marked`).
- `components/Serial/CaptureValue.tsx`: the values' name, unit, modifiers (`ModsList`), result and "Used by".
- `components/Serial/CaptureRegex.tsx`: "As a regular expression", Explain (loads explain.ts), Edit, the regex field,
  the examples.
- `components/Serial/useCaptureEdit.ts` (first load): the builder's ask and draft, `openCapture`.
- `components/Serial/terminalRows.ts` / `terminalView.ts`: `setMarker` and the `serial-cap` highlight.
- `components/Serial/Terminal.tsx`, `TermMenu.tsx`: Capture this value (menu item, the pick bar's second button).
- `styles/SerialCapture.module.css`.

### Module lines (modules.md)

- `lib/serial/page/captureBuild.ts`: the builder's logic (order of steps, suggestion, examples, Edit, engine spec and
  line runner, spans and marker, Apply); `captureBuild.test.ts`.
- `lib/serial/page/layoutExtras.ts`: `RightTab` `capture`.

### For V6

- The steps' `?` opens the Guide and brings its section "Logging" (`serial-guide-logging-h`) into sight; **V6 retargets
  it** to its chapter on captures (`GUIDE_ID` in components/Serial/CaptureBuilder.tsx).

### Backlog (for the coordinator to number)

- The builder's sample shows one line; several lines with their values (as the logger preview's last lines) would show
  at a glance where a capture fails (the wide view first).
- A step's fields could show their texts' spaces visibly (`T1·`), as notes-V1a.md suggests; inputs cannot, so a hint
  under the field would be needed.
- The pairs capture's marks in the terminal are a label=number finder, not the engine's own reading of the line
  (`readValues`), so a pair the engine reads in another form (two tokens `temp: 21.4`) may be unmarked.
- Number fields of modifiers are uncontrolled (they keep what is typed while it is no number): Revert does not reset a
  modifier row that stays in place.
