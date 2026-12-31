# Step L5b: the loggers' list and editor in `components/Logging/` (2026-12-31)

Built on `logging-engine` from `332a2ea9`. The second half of L5: the list of loggers (`LoggersPanel.tsx`) and the logger editor with its
live preview (`LoggerEditor.tsx`) moved from `components/Serial/` to [`components/Logging/`](../logging/modules.md#a-pages-parts-componentslogging).
A second tool can now list, make, edit, start, stop and delete loggers. The serial monitor looks and works as before. With this step L5 is done.

## The host

`LoggerEditorHost` in `components/Logging/host.ts` (types only) is `LoggersHost` of L5a with:

| Member | What |
| --- | --- |
| `live` | The counters, outside React: `subscribe`, `get`, `infos` by logger, `files` by logger name |
| `draft`, `preview`, `canSave` | The logger in the editor (`EditorDraft`: `entry`, `isNew`, `base`; `add` and `waitFor` may be left out), its preview, whether it can be saved |
| `blocked`, `refusals` | Loggers that lack a value they pick, and loggers the engine refused, with why (`{}` when a tool has none) |
| `sourceFor`, `sourceLabel` | The state of what a logger reads, and its name as shown |
| `capabilities.raw` | Whether bytes as they came can be logged; the format is not offered without it (D55) |
| `newLogger`, `edit`, `closeEditor`, `saveDraft` | The editor |
| `start`, `stop`, `resume`, `setColour`, `renameValue` | A saved logger, and a value of the captures list |

Every member is needed. **Optional are properties of the parts**, and what is left out is not shown:

- the list: `head` (an element in place of the plain title), `folded`, `onLogs` with `logCount` (the line to the saved logs);
- the editor: `sourcePicker` (an element: the field that chooses what the logger reads), `note` (a word under the buttons), `refuse` (names
  the tool keeps for itself), `pin`, `pinned`, `openCapture`, `newCapture`.

## The serial monitor's side

- `components/Serial/loggerHost.tsx` (first load): `useLoggerHost` (what `useLoggers` gives, with the port's name and the raw format),
  `portLabel`, `LoggersHead` (the section's fold with its light and count) and `RecordTools` (the toolbar's Record).
- `components/Serial/SerialLoggerEditor.tsx` (loaded with the editor): the Port field, the first port picked for a logger made without one, the
  note about a saved log, the names kept for the hidden watches, pins and the capture builder.

## Decisions (the Log hub's numbers)

- **D135.** The serial monitor's host object is made once each time the loggers change, never for a batch: the counters come through `live`. It adds
  two members to what `useLoggers` gives; `useLoggers.ts` got smaller.
- **D136.** What differs in the middle of a part is handed over as an element. The part draws it again only when the tool makes a new one, so an
  element that shows something of the live counters listens itself. The fold's count and the Port field do, and are drawn less often than before.
- **D137.** `newCapture` is a property of its own beside `openCapture`: the serial monitor's makes the draft wait for the capture first, and that is
  not a member every tool must have.
- **D138.** `formatBytes` is in `lib/logging/page/bytes.ts`; four other tools have one of their own, each rounding differently, and none was the
  same. `SerialLoggers.module.css` moved whole and is `Loggers.module.css` (the left column and Record, both the serial monitor's, are in it still).
  The two shared parts use a few rules of `Serial.module.css` (a section's head, the round ×): not split, as with `SerialPorts.module.css` (D133).

**The stylesheets of all studio tools hang on which sheets a lazy part loads.** In the first two arrangements the captures list and the Logs view
no longer loaded the sheets that came with the old `LoggersPanel.tsx`. The bundler then packed the sheets anew, and rules changed their winner in *other* tools:
one in the INL & DNL analyser, and in the second arrangement six (FFT, INL & DNL, the serial monitor's captures list). `cssorder.mjs` named them. With Record,
the port's name and the host in one file every part loads the sheets it did, and nothing changed. So: run `cssorder.mjs` after every move, not only after a change
to a stylesheet, and look at all pages, not at one.

## Results

| | Before | After |
| --- | --- | --- |
| Unit tests | 3,144, 3 skipped, 0 failed (Node 22: 4 skipped) | The same; `verify` passed |
| First load (B-JS) | 116.0 kB in 5 files | 116.2 kB in 5 files (116.1 after the moves, 116.2 with the serial monitor's side in one file) |
| `useLoggers.ts` | 31,123 B | 30,729 B |
| `npm run ui` | 447 rows | 453 rows (6 new); one full run: 451 rows, 449 PASS, 2 FAIL (below) |
| `npm run check` | not run | 183 rows: 178 PASS, 2 FAIL (below), 3 SKIP |

- **Renders**, four loggers at 15,000 lines a second each, 20 s, counted through React's own hook for developer tools:

  | | Before | After |
  | --- | --- | --- |
  | The list | 78 | 77 |
  | The list with the editor open | 78 and 78 | 76 and 76 |
  | The section's fold with its light; the Port field | 78; 78 | 0; 0 |
  | The section folded: its frame, its head | 77, 77 | 75, 0 |

- **Look:** 16 states of the list and the editor (running, waiting, paused, stopped and blocked loggers, folded; saved and new CSV, text and raw loggers, a move to
  another port, a bad regex, a saved log, no port shown) at 1440 and 390 px, Light and Dark: the page's HTML is the same in 64 of 64, apart from times, counts and the
  class names' prefixes, and so are the pictures of them that were looked at. `stylediff.mjs`: no difference in the serial monitor (78 comparisons with these states, 57 with
  L5a's, 48 with its own) nor in the plotter, the FFT, the INL & DNL analyser and Instrument control (98).
- **Styles:** `cssorder.mjs`: no two stylesheets of any page load in another order (with the renamed sheet's old name mapped to the new one).
- **The parts alone** (area `parts`, 16 rows): 65 files of the repo came along, none of the serial monitor or Instrument control. A second tool with loggers of the real engine makes
  a CSV logger of a picked value, sees its preview, starts, stops and starts it again (its two files hold the rows of the time it ran), changes it, and deletes it after the
  question; no port field, raw format, pin, builder, fold or logs line shows, and it fits 390 and 1200 px in Light and Dark.

**The rows that failed.** Other programs used the PC on and off.

- *The terminal's latency at full speed* (p95 of 20 ms allowed): 20.6 ms in the full run, 20.5, 21.5 and 20.3 alone. The build before the step and this one were then run four times in
  turn: 21.3, 19.0, 29.1, 27.0 ms before; 21.1, 18.8, 20.3, 26.3 ms after. So the step did not slow it; it sits at its limit (BL776). In these runs the frames while scrolling and
  following failed now and then with both builds, too.
- *The area `folder`* stopped on a file the browser had removed while the check read it, a fault of the check (now BL853). Alone right after: 10 of 10.
- *The preview's count* in `loggers` failed once in a later run at the end, as BL848 describes; passed in the full run and three times alone (62 of 62 each).
- *`npm run check`:* the copy to a folder took up to 1.1 s where 150 ms are allowed, and a new page crashed after ten renderers had been killed. Alone, twice: no
  failure (76 and 6 ms at 100 MB). The step changed nothing in the storage.

## For L10 (the capture builder)

- `openCapture(id)` and `newCapture()` are where the builder is reached from the editor; a draft that waits (`EditorDraft.waitFor`) is shown by the shared
  editor, but the picking of the new values is still in `useLoggers.ts` (an effect on the captures list). A second tool with a builder needs that too.
- First load: 116.2 of 120 kB. `CaptureRows.tsx`, `LogsView.tsx` and the editor import `loggerHost.tsx`; keep that, or run `cssorder.mjs`.

## For L6

- `formatBytes` is shared now. The list shows the number of saved logs through `logCount`, so the panel knows nothing of the logs' page logic.

## For the hub's page

- `scripts/harness/logging/tool.tsx` is a whole host in 90 lines, to copy the shape from. What it leaves out: the trial of a regex in a worker before the preview
  (`PreviewState` has the states for it), undo, and counters told at most four times a second. The class that does the last, `LoggerLive` in
  `useLoggers.ts`, knows nothing serial and can move when the hub needs it.
- The list scrolls inside its place: put it in a column (`display: flex`, `flex-direction: column`) of some height, or its rows are cut off.
- The editor closes on Escape from anywhere on the page unless a dialog, a menu or a phone sheet is open.
- **Words that name the serial monitor's things, beside those in [notes-L5a.md](notes-L5a.md):** `serialLoggers.none` ("Record logs every line… Log this value"),
  `newTitle` ("of the port shown"), `editTitle` ("in the Inspector"), `startLater`, `state.noPort` and `state.portWaits` (a port that opens), `stopTitle` and `deleteTitle`
  ("Ctrl+Z"), `ed.close` ("back to the port"), `ed.everyLine` ("of the port"), `ed.noLines` ("once the port sends lines"), `ed.pinEvery` (tiles; only with `pinned`);
  `serialLogs.openTitle` ("the Logs tab"; only with `onLogs`), `serialLogs.remove.text` and `serialLogs.dest.browserHint` ("in Logs", "Undo").
- **Styles:** a page that shows the list and the editor imports `Loggers`, `Serial`, `SerialPorts`, `LoggingFolder`, `PlotterInspector` and `ColorSwatchPicker`
  `.module.css`.

## Found on the way, not changed

BL852: the preview of a raw logger shows a text logger's counts and a CSV sample, and the note about a saved log touches the panel's edge. BL850 and BL851 stay open.

## Not checked

`npm run perf`, `soak`, `background`, the real board, Firefox and Safari; the latency's limit on a PC that stays quiet for a whole run.
