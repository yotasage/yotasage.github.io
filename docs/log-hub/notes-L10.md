# Step L10: the capture builder in `components/Logging/` (2026-12-31)

Built on `logging-engine` from `b6f9449c`. The capture builder and its parts moved from `components/Serial/` to
[`components/Logging/`](../logging/modules.md#a-pages-parts-componentslogging). A second tool can now build a capture by steps or by a pattern, try it on its own
lines, apply it, edit it and log with it, without ports, tiles or a terminal. The serial monitor looks and works as before, but for one line in a rare case (D141).

## What moved

| To | What |
| --- | --- |
| `components/Logging/` | `CaptureBuilder.tsx`, `CaptureSteps.tsx`, `CaptureValue.tsx`, `CaptureRegex.tsx`, `CaptureLines.tsx`; with them `useCaptureEdit.ts` (which capture is open, and its draft) and `InspectorFrame.tsx` (head, ×, Escape, focus), which had nothing serial in them |
| `lib/logging/worker/` | The regex trial: `trial.ts`, `trial.worker.ts`, `trialClient.ts` with their two test files, and `spawnTrial.ts`, cut out of `lib/serial/worker/spawn.ts` |
| `lib/logging/page/loggerRow.ts` | `pickAwaited`: a new capture's values picked in the logger draft that waits for it, out of an effect in `useLoggers.ts` |
| `styles/` | `SerialCapture.module.css` is `CaptureBuilder.module.css`, unchanged |

Stayed: `CaptureRows.tsx`, `CapturesPanel.tsx`, `CapturesView.tsx`, the lazy load in `lazy.tsx`, every word key and test id.

## The host

`CaptureBuilderHost` in `components/Logging/host.ts`; every member is needed:

| Member | What |
| --- | --- |
| `list` | The captures list |
| `lines` | A function that gives the newest lines (some 200), asked once a second while the builder is shown; `null` when there are none to show, which gives a field to paste a line in. It must be the same function as long as the lines come from the same place |
| `apply(capture, { isNew, edit })` | Puts the capture in the list with what uses its values, as one change to undo; gives it as the list has it, or the problem |
| `used(value)` | The loggers that use a value, and `tiles` for a tool that has them |

Beside it `ed` (from `useCaptureEdit`), `open` and `onLogger` are needed. **Optional**, and not shown when left out: `onTile` (tiles are then not named at all),
`onGuide` (the `?` on each step), `mark` (marks the values in lines the tool shows itself; gives back what takes them away), `layout`, `frame`.

The serial monitor's side is `components/Serial/SerialCaptureBuilder.tsx`, loaded with the builder: the shown port's lines, Apply with the tiles
(`captureApply.ts`) as one undo entry, "Used by" with tiles, the terminal's marks, and the way to the Guide's part.

## Decisions (the Log hub's numbers)

- **D139.** The regex trial is not in the host. The builder starts the shared trial itself, so a tool cannot leave it out or forget it. There is one trial per page,
  shared by the logger editor, the builder and an opened session file, as before.
- **D140.** Apply is one call that a tool answers later: the serial monitor first loads its model part, and only then knows the list it adds to. That is why
  a clash of ids is the tool's to solve (`isNew`), not the builder's.
- **D141.** When a browser can make no worker, the builder ran a typed pattern on the page without a word. It now says what the logger editor says in that case: "The
  pattern could not be tried in a worker here; it runs as it is." (`serialCapture.b.untried`). This is the step's one visible difference.
- **D142.** `useCaptureEdit.ts` and `InspectorFrame.tsx` moved whole rather than being handed over: a second tool would have needed a copy of each.

## Results

| | Before | After |
| --- | --- | --- |
| Unit tests | 3,144, 3 skipped, 0 failed (Node 22: 4 skipped) | 3,145 (one new, for `pickAwaited`), 3 skipped, 0 failed (Node 22: 4 skipped); `verify` passed |
| First load (B-JS) | 116.2 kB in 5 files | 116.2 kB in 5 files, after the moves and at the end |
| `CaptureBuilder.tsx`; `useLoggers.ts` | 24,070 B; 30,729 B | 22,064 B; 30,408 B |
| `npm run check` | 183 rows | 184 rows: 181 PASS, 0 FAIL, 3 SKIP. The one more is an old row that the last step's run had lost to a crash |
| `npm run ui` | 453 rows | 460 rows (7 new, area `parts`): one full run: 448 PASS, 12 FAIL (below) |

- **Renders and matches,** 15,000 lines a second, 20 s, counted through React's own hook and in `RegExp`:

  | Shown | Renders before | After | Matches before | After (two runs) |
  | --- | --- | --- | --- | --- |
  | The builder with steps | 20 | 20 | 92,967 | 89,417; 100,950 |
  | The builder with a pattern | 20 | 20 | 88,404 | 83,102; 92,476 |
  | The Captures view with a pattern | 20 | 20 | 85,020 | 85,676; 89,409 |
  | No builder | 0 | 0 | 36,048 | 36,576; 36,554 |

  Once a second, as the builder reads the lines, and never for a batch. The matches follow what the terminal happens to draw.
- **Look:** 24 states of the builder (steps, a pattern, pairs, errors, a pattern that runs away, an example, a new capture, a pasted line; beside the terminal and in the Captures
  view) at 1440 and 390 px, Light and Dark: the page's HTML is the same in 96 of 96, apart from the streaming lines, digits and class prefixes, and the pictures looked at are
  the same. `stylediff.mjs`: no difference in these states (102 comparisons), nor in the serial monitor's own, the plotter, the FFT, the INL & DNL analyser and
  Instrument control (146); 19 differ in a size only, from other numbers in the lines and tiles.
- **Styles:** `cssorder.mjs`, after the move and at the end: no two stylesheets of any page load in another order (with the renamed sheet and entry file mapped).
- **The parts alone** (area `parts`, 23 rows): 88 files of the repo came along, none of the serial monitor or Instrument control. The small tool opens the builder from its logger
  editor, makes a capture by steps, which the waiting logger picks, and one by a pattern; a pattern that would never end is stopped after 1 s in the trial's
  own worker while the page's longest pause is 21 ms; it logs with both, and a value renamed in the builder is renamed in the logger, which goes on in a
  new file. A browser without workers gets the note of D141. No tile, port, Guide or terminal control shows, at 390 and 1200 px, Light and Dark.

**The rows that failed.** Another program (Blender) was rendering on the PC on and off that night; the load was under 25 % when the full run began, and was not written down during it.

- *Eleven rows with a time limit* in the areas `terminal`, `find`, `rules`, `files` and `wrap`, all of the fire hose or 1 M lines (frames of up to 367 ms where 17 are usual). The
  areas were then run alone, on this build and on the one before the step in turn: ten passed in both. The eleventh is the next one.
- *The terminal's latency at full speed* (p95 of 20 ms allowed). Four runs each, in mixed order: 20.4, 20.2, 21.0 and 19.5 ms before the step; 21.4, 23.1, 19.1 and 20.0 ms
  after. It sits at its limit in both builds (BL776). The same with four tiles failed once (20.7 ms, under 93 % load) and passed in the full run.
- *"The confirmed touch opens at 1200…"* (`connect`): the check reads the page's message once, a moment before it is there, and passes when it is run again (now BL855).
- *The bookmark's jump* (`find`) failed in one of the runs alone, as BL842 describes, and passed in the full run.

## For L6

Nothing here touches the logs' page logic. `InspectorFrame.tsx` is there if the logs' parts want a head with a ×.

## For the hub's page

- `scripts/harness/logging/tool.tsx` is a whole host for list, editor and builder: Apply is `applyInLists`, then the loggers planned again, the open draft
  brought along and `pickAwaited`. It keeps no undo; the builder promises one in the note under "As a regular expression" (`serialCapture.b.editNote`).
- A regex in the captures list was tried when it was made. One from elsewhere (a file, a link, storage) was not: try it with `trialRegex` before the preview or a
  logger gets it, as `useLoggers.ts` and `useSession.ts` do.
- **Words that name the serial monitor's things,** beside those in [notes-L5a.md](notes-L5a.md) and [notes-L5b.md](notes-L5b.md): `serialCapture.b.noPort` ("belongs to no
  port: tiles and loggers…", shown always), `b.noLines`, `b.paste`, `b.pasteHint` (port, device), `b.trying` ("the port's lines"), `b.usedNone` ("no tile or logger
  yet"), `b.exHint` ("with no device"), `b.as.time` ("the device's clock"), `b.editNote` ("Undo"), `v.intro` and `v.lines` (port, tiles; only wide).
- **Styles:** the page needs `CaptureBuilder.module.css` beside those listed in notes-L5b.md; the parts import it themselves.

## Found on the way, not changed

**BL854: a pattern can still stop the page** (solved 2027-01-01: [notes-BL854.md](notes-BL854.md)). It is tried in the worker on the lines of that moment only. The builder and the terminal's marks then run it on the lines
that come later on the page, without a limit. On the lab board `x(?<n>(\w+\s?)+)~` is accepted, and one sent line of an x and 29 letters stopped the page for 9
to 10 s, in the build before the step and in this one. It matters more for the hub, whose lines come from elsewhere: solve it before its page.

## Not checked

`npm run perf`, `soak`, `background`, `npm run test:timing`, the real board, Firefox and Safari, a screen reader. In the small tool: the wide layout and the
field to paste a line in (both checked in the serial monitor only).
