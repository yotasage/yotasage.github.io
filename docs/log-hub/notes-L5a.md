# Step L5a: the loggers' shared page parts in `components/Logging/` (2026-12-31)

Built on `logging-engine` from `a5b6d793`. The first half of L5: the parts of the loggers' page that need little of the page around
them moved from `components/Serial/` to the new [`components/Logging/`](../logging/modules.md#a-pages-parts-componentslogging), so
that a second tool can show them. The serial monitor looks and works as before.

## What each part took from the serial monitor

| File | Took | Now |
| --- | --- | --- |
| `LoggerRow.tsx` (what one row holds, when it is written) | Nothing but words and styles | Moved unchanged |
| `LoggerCaptures.tsx` (the values a logger picks, its own captures, `Section`, `Field`) | The type of the preview's state; `captureText.ts` | The type is in `host.ts`; `captureText.ts` moved with it. The pin to a tile and the way to the capture builder were optional properties already |
| `LogsFolder.tsx` ("Reconnect folder", the question before a logger is deleted) | Six members of `useLoggers` and `useLogs` | `LoggersHost` |
| `DestSection.tsx` ("Saves to") | Seven members | `LoggersHost` |

None of them knows a port, a tile, a raw log or a simulated device.

## The host

`components/Logging/host.ts`, types only. `LoggersHost`: `list`, `logs`, `setDraft`, `setDest`, `asking`, `cancelRemove`, `remove`.
Its `logs` is a `FolderHost`: `canPick`, `folder`, `note`, `choose`, `reconnect`, `clearNote`. Each part names the few members it uses.

**Optional**, as properties of the part that shows them; left out, they are not shown: `pin` (the button that makes a tile),
`openCapture` (a value's capture as a link; else plain text), `newCapture` ("New capture…") and `waiting`, all in `ValuesSection`;
`pin` in `CapturesSection` too. A browser without a folder picker says `canPick: false` and gets downloads.

## Decisions (the Log hub's numbers)

- **D131.** The host keeps the names the serial monitor's object has had all along, so that object is a `LoggersHost` as it is. No
  adapter: `components/Serial/loggerHost.ts` comes with L5b, which has something to put in it.
- **D132.** What only one tool has is an optional property of the part that shows it, not an optional member of the host: a missing one
  then shows in one place, and the host stays a list of what every tool must have.
- **D133.** `SerialLogs.module.css` moved whole and is now `LoggingFolder.module.css`. `SerialLoggers.module.css` keeps its name until L5b: most of
  it goes with the editor and the panel, some of it (the left column, Record) stays. `SerialPorts.module.css` is not split: the
  parts use its button, its dialog and its red text, and four other files do too, in rules shared with the ports' own buttons.
- **D134.** The check of the parts is a page of its own, not a unit test: the repo has none for components, and a folder that is picked, a
  dialog and a focus need a browser. No dependency was added.

## The check that they work alone

Area `parts` of `npm run ui` (`scripts/harness/serial/ui-logging-parts.mjs`, 10 rows, about 3 s; it needs no site). The page is
`scripts/harness/logging/parts.tsx`: a second tool in small, with the smallest host, no pins, no builder and no ports. It is compiled
strictly and put into one script with React, so the list of files that came along is known: 51 of the repo's, none of the serial
monitor or Instrument control. Each part is then used as a visitor would. `npm run typecheck` reads the page too, so `verify` fails when a
part begins to need more. `check:repo` now refuses an import from a tool in `components/Logging/` as in `lib/logging/`; tried with one put in.

## Results

| | Before | After |
| --- | --- | --- |
| Unit tests | 3,144, 3 skipped, 0 failed (Node 22: 4 skipped) | The same; `verify` passed |
| First load (B-JS) | 116.0 kB in 5 files | 116.0 kB in 5 files (measured once, with all the moves in) |
| `useLoggers.ts` | 31,530 B | 31,123 B |
| `npm run ui` | 437 rows | 447 rows (10 new), 439 PASS, 8 FAIL, all time limits on a busy PC (below) |

- **Styles:** `cssorder.mjs`: no two stylesheets load in another order. It leaves out a renamed sheet, so it was run once more with the old
  name mapped to the new one: the same.
- **Look:** `stylediff.mjs` on the serial monitor's page, 48 comparisons without a difference; and 57 with the loggers' own states opened,
  in Light and Dark: a new logger with values picked, a CSV row with names, a template with a wrong name, a rename, a logger with
  captures of its own, two captures that do not go together, "Saves to" with no folder picked and with one, the question before a
  logger is deleted. No difference either. The same states looked at in pictures, before and after, in Light and Dark at 1440 and 390 px.

**The rows that failed.** Other programs used the PC. The eight: B-LATENCY at 1 line a second (47.9 ms of 20), at full speed (p95 25.7)
and with four tiles (28.8); B-FIND (145 ms of 100) and its filter (173 ms); frames with colour rules (p95 33.4 ms of 20) and
wrapped at 390 px (83.2); the pacing of a paste (3.5 ms off, 2 allowed). The six areas they are in were then run three times against the
build before the step and three times against this one, in turn, with the processor at 100 % most of the time (medians 99, 100 and 57 % before,
100, 100 and 99 % after): the old build failed 8, 5 and 2 of 159 rows, the new one 6, 4 and 4. So no difference is shown, but these limits were
not seen kept on a quiet PC. The filter's row did not fail again with either.

Four failures in those runs came with the new build only. The bookmark's jump is BL842 and the slow scan's progress BL843. The repeating
macro had sent four times where the check allows three: it waits a fixed 2.6 s, which a busy PC can stretch past the fourth (four sent,
four answered, none after the stop; not proven). "Log this value" on a line
scrolled sideways took the value of another line, once in three runs. The check looks the line up and then double-clicks where it was, while
new lines move it (as BL845, which now names it): with a delay of 1.1 s put between the two, the build before the step fails the same way.
Without it both builds passed that area twice more, 38 of 38 rows.

**Found on the way, not changed:** BL850 (a logger with captures of its own loses the section when its only capture is made a pattern)
and BL851 (some fields of the logger editor are the browser's bare boxes). Both were so before.

## For L5b

- **Move** `LoggerEditor.tsx`, `LoggersPanel.tsx` (without `RecordTools`, which is the serial toolbar's), and grow the host: `LoggerEditorHost
  extends LoggersHost` with `draft`, `preview`, `canSave`, `blocked`, `refusals`, `live`, `sourceFor`, `saveDraft`, `closeEditor`, `edit`,
  `newLogger`, `start`, `stop`, `resume`, `setColour`, `renameValue`, `awaitCapture`. `Draft` and the type of `live` go to `host.ts` as `PreviewState` did.
- **`components/Serial/loggerHost.ts`** then holds what differs: the port field as the slot `sourcePicker` (`PortField`, `portChoices`, `DEVICE_IDS`,
  the first port picked for a logger made without one), the label of a port (`portLabel`), `capabilities.raw` (the format's fourth choice and
  its note), the names kept for watches (`checkLoggerValues` of `modelRead.ts`; without them `checkEntryParts`), and the note about a saved log
  (`file:`). Make its object with `useMemo`, as `useLoggers.ts` does with its own.
- `LoggersPanel.tsx` also takes `formatBytes` (`usePorts.ts`), `FoldHead` and `LoggersLight` (`SectionFold.tsx`), `activeLoggers`
  (`lib/serial/page/values.ts`) and `Popover`. It is in the first load, where a file more costs 1 kB: measure after each move.
- `scripts/harness/logging/parts.tsx` is the place to show the editor and the panel with a small host.
- The parts are drawn inside an element with the studio's tokens (`.studioRoot`); nothing else of the page is needed.

## For the hub's step

- **Words that name the serial monitor's things** (`lib/ui/i18n/serialLoggerEd.ts`, and the same in Norwegian): `serialLoggers.row.field.source`
  ("port"), `row.templateHint` (`{port}`), `row.unknown` ("the time, port, line …"), `row.badHeader` ("… or port"), `row.namesHint` ("for tiles
  and other loggers"), `ed.noValues` ("in the terminal"), `ed.newCaptureTitle` and `ed.newCaptureWaits` ("Inspector › Capture"). `{port}` is part of
  the kept templates, so only the words around it can change. The `serialLogs.*` words used here name nothing serial.
- **The words must be registered by the tool:** the parts use `serialLoggers.*` and `serialLogs.*`; only `captureText.ts` registers its own.
- **Styles:** a page of the hub that shows these parts imports `SerialLoggers`, `SerialPorts`, `LoggingFolder` and `PlotterInspector`
  `.module.css`, and `check:repo` then asks for the numbers of `firstcss.mjs` (BL755).

## Not checked

`npm run check`, `perf`, `soak`, `background`, the real board and Instrument control's page (nothing in `lib/` changed), Firefox and Safari.

## Checked again by the coordinator (2026-12-31)

The six areas with the time limits once more, on a quiet PC (6 to 20 % load): 161 rows, 160 PASS, 1 FAIL, which is the latency with four tiles, a
p95 of 20.4 ms of 20 (BL776). The other seven that failed on the busy PC kept their limits.
