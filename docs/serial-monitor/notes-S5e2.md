# Serial monitor: notes from S5e2 (recovery on load, the session file, save the terminal, 2026-12-09)

The second half of milestones.md §S5e (S5e1 did the folder, Saves to, Logs and Firefox's downloads). Decisions
D195–D209 (below, for decisions-build-2.md).

## What changed

- **Recovery on load** (D7, D195, D196, D209). `useLogs` gains `checked` (the kept folder and its permission have been
  looked at); `useSession` asks `lo.logs.scan()` once on load after it, then offers the earlier visits' `interrupted`
  and `unsaved` files once each (`lib/serial/page/recoverOffer.ts`: `offerRows`, `offerKind`, the offered keys kept in
  `serial.recoverSeen`, 256). The note (`RecoverBar` in `SessionUi.tsx`, at the top of the stage, above the start
  screen) names each file, why it is there and its size: a folder logger's file is **resumed** by itself when the folder
  is ready (`lo.logs.save(row)`: S3b's `saveKept` joins the parts already copied and the rest of the journal into the
  file and removes the `.parts` folder, then a rescan); while the folder asks it waits for Reconnect folder and then
  resumes; any other file gets **Save what was kept** (to the folder, the picker if none) and **Download**; Dismiss
  hides the note (the log stays in Logs). A file with parts in the folder says how many and where until it is saved.
- **The session file** (D107, D197–D201, D205, D206). `lib/serial/page/sessionApply.ts`: `sessionOf(parts, open)`
  (the hub's parts and the open sources as a `Session`), `sessionPatterns` (every regex of loggers, colour rules and
  filters), `STRESS_LINES`, `withoutRunaways`, `sessionSummary` (what starts, what is sent on connect, what repeats,
  folder loggers), `planOpen` (the parts after the open, the examples and port profiles to open, the plan's own
  left-outs), `portKeyOfProfile`, `normalSession`. `session.ts`: `SessionLogger` gains optional `port`, `portName`,
  `colour`, `dest`; `FilterSpec` gains `on: false` for a filter turned off (files from S5p still read; links unchanged).
  `useSession.ts`: Save session (the save picker inside the click, else a download), Open session (`<input type=file>`,
  `readSession`, every pattern in S4c's trial worker over the open ports' newest 200 lines and the stress lines as the
  wait `session.trial`, the review), `confirm` (every hub part restored together and **one** undo entry "Open session
  <name>", then the examples opened and the ports reopened by profile through `usePorts.reopenProfiles`, D27's path,
  refactored out of the reload effect). `SessionReview` (native modal `<dialog>`): what it holds, Left out with each
  reason (the reader's problems, runaways and patterns that do not compile, a logger without a port, filters of a port
  not open), What will run (the "Start the loggers that were on" box, the loggers that start, the texts sent on
  connect, the repeating macros, folder loggers with "Choose folder…"), Open / Cancel.
- **Save the terminal** (D28, D202–D204, D207). `saveTerminal.ts`: all lines of the shown port's store or the filtered
  view's lines (`rd.filterHandle()`, new in `useReading`), with or without times (the time column's form; absolute when
  it is off), through S5c1's `copyLong` (blocks the page does not hold fetched with `SerialClient.rowsFor`), a wait
  `session.terminal` with share, time left and cancel; the picker first in Edge and Chrome, a download elsewhere;
  `window.__serialSave` for the harness.
- **Where:** Save ▾ on the toolbar after Undo and Redo (design.md's `[Save ▾]`): Save session…, Open session…, Save the
  terminal (All lines of this port (n), The filtered view (n lines), With times, kept in `serial.saveTimes`).
- **Words** `lib/ui/i18n/serialSession.ts` (EN, NB), registered in `lib/ui/i18nRegister/serial.ts` and
  `lib/ui/translations.ts`; `SerialWait.tsx` words the `session.*` waits. Styles `styles/SerialSession.module.css`.
- **Fixed on the way (D208):** text on the accent (`data-primary` buttons, the start screen's Connect) used
  `--pl-on-accent`, always white: 1.27:1 on High Contrast's yellow and 2.98:1 in Dark. `SerialLoggers`, `SerialPorts`
  and `Serial.module.css` now use `--pl-accent-ink` (white in Light as before, dark in Dark, black in High Contrast).
  `SerialSelect`, `SerialSend` and `SerialTerminal.module.css` still use `--pl-on-accent` (left for S5d: another agent
  had those files open).
- **Tests and harness:** `lib/serial/page/sessionApply.test.ts` (6 tests: the round trip of a setup with every example,
  a port profile, loggers of each destination and a filter turned off; ids and merging; a logger's port; the trial's
  patterns and runaways; the summary; the recovery offer). Areas `recover` (`ui-recover.mjs`) and `session`
  (`ui-session.mjs`); `ui-logs.mjs` exports `worstContrast`.

## Measured (`UI_ONLY=recover,session npm run ui`, Edge 158 headless, next start on 3050, another agent's runs beside)

17 rows PASS (68.7 s with the build; the run before the D208 fix had the review's contrast at 2.98 Dark and 1.27 High
Contrast).

| Row | Result |
|---|---|
| A killed tab (page closed without unload, its worker gone) and the page again in the same profile | both files offered: the browser logger's `interrupted` (Save what was kept, Download), the folder logger's `resume` |
| The folder logger, killed after its first part (`record-2-….parts/000001.txt` in the stand-in folder) | resumed by itself: 1408 B equal byte for byte to the journal (whole lines), parts folder gone, "Resumed: saved to the folder as …" |
| "Save what was kept" and Download of the browser logger | 1408 B each, equal to the journal |
| A reload | neither offered again (0) |
| The note's contrast; 390 px | worst 16.65 Light, 16.96 Dark, 16.39 High Contrast; scroll width 390, note shown |
| Save session (two examples, a recorded logger, a colour rule, a filter, font 15) | `serial-….serial.json`, 1138 characters, no received data or history |
| Save the terminal: all lines, all with times, the filtered view (`T1`), filtered with times | 27, 27, 39, 39 lines, 0 differ from the store (times checked against each line's own time) |
| Open session in a fresh profile | the review lists "Start when their port is open: record" with no logger running yet; Open and the two examples in 1.22 s |
| The round trip: saved again in the fresh profile | 1138 characters, deep-equal to the first file without `saved` |
| Undo after Open session | one entry "Open session …": one undo gives 0 loggers, 0 rules, font 13 (the fresh setup), redo the opened setup exactly |
| A file with `^(?<x>(.+)+Z)$` in a logger's capture and `macros: 7` | trial 1.10 s; Left out names "Macros: not in a form this page reads" and the logger (capture, over 1003 ms); the other logger and both rules open; the runaway is never added |
| The review's contrast; 390 px | worst 6.29 Light, 6.29 Dark, 16.14 High Contrast; the dialog 362 px wide, scroll width 390 |

`npm run verify` passes (1023 unit tests; the first run had port.test.ts's pacing row at 29 ms under the other agent's
load, passed on the rerun). `sessionApply.test.ts`: 6 of 6.

## For S5d

- **Link import shares the session's checks:** decode with `decodeLink` (its problems), then the same steps as a file:
  `sessionPatterns` over a Session built from the link's setup, the trial (`useSession`'s loop: lift it into a
  function taking a `Session` and a name), `withoutRunaways`, the review (`SessionReview` reads `review.summary`; the
  link's own words from `linkSummary` fit beside it), and `planOpen` + `confirm`'s one undo entry. A link's loggers
  have no port: `planOpen` gives them the shown port (`fallback`), else the setup's example. `openText(text, name)` is
  the seam: a link can call a sibling `openSetup(session, problems, name)` that skips `readSession`.
- **Phone:** the note and the review work at 390 px (measured); Save ▾ sits in the toolbar's scrolling row.
- **Storage manager (D19):** `serial.recoverSeen` and `serial.saveTimes` are new `serial.` keys.
- The remaining `--pl-on-accent` uses (SerialSelect, SerialSend, SerialTerminal) want `--pl-accent-ink` too (D208).
- Not done: a header in saved terminal files (the file is the lines exactly as a copy gives them; D202); dragging a
  session file onto the page.

## For the coordinator to merge

### modules.md (the page part, after S5e1's line)

- S5e2, sessions and recovery: `useSession.ts` (Save session, Open session with the trial and the review, `confirm` as
  one undo entry, Save the terminal, the recovery offer on load, `window.__serialSession`; D195–D209);
  `SessionUi.tsx` (`SaveMenu` on the toolbar, `RecoverBar`, `SessionReview`); `saveTerminal.ts` (`saveTerminal`,
  `pickSave`, `writeOut`, `terminalFileName`, `window.__serialSave`); `styles/SerialSession.module.css`;
  `lib/ui/i18n/serialSession.ts`. `usePorts` gains `reopenProfiles` (D27's path as a function), `useLogs` `checked`,
  `useReading` `filterHandle()`. lib: `page/sessionApply.ts` (`sessionOf`, `sessionPatterns`, `STRESS_LINES`,
  `withoutRunaways`, `sessionSummary`, `planOpen`, `portKeyOfProfile`, `normalSession`, `exampleSourceId`),
  `page/recoverOffer.ts` (`offerKind`, `offerRows`, `readSeen`, `writeSeen`, `SEEN_KEY`); `page/session.ts`'s
  `SessionLogger` gains `port`, `portName`, `colour`, `dest` and `FilterSpec` `on`. Test `page/sessionApply.test.ts`.
  Harness `ui-recover.mjs` (area `recover`), `ui-session.mjs` (area `session`).

### decisions-build-2.md

| D195 | **Recovery on load:** the earlier visits' interrupted and unsaved files are offered once each in a note at the top of the stage (above the start screen): a folder logger's file is finished in the folder by itself when the folder is ready ("Resumed: saved to the folder as …"), waits for Reconnect folder while the folder asks, and any other file has "Save what was kept" (to the folder) and Download; Dismiss hides the note and the log stays in Logs; the offered keys are kept in `serial.recoverSeen` (the newest 256) | Chosen 2026-12-09 (S5e2) | D7's "resumed" or "save what was kept"; a log the visitor asked to go to a folder goes there without a click |
| D196 | **The leftover parts folder:** a restart leaves `<file>.parts/` in the folder; the resume or "Save what was kept" joins its parts with the rest of the journal into the file and removes it; until then the note says how many parts it holds and where | Chosen 2026-12-09 (S5e2) | S3b's `saveKept`; the folder must not fill with parts nobody explains |
| D197 | **The session's trial:** every regex of a file (logger rule steps, captures, start and stop patterns, colour rules, filters) runs in S4c's trial worker over the open ports' newest 200 lines and five stress lines (long runs that make `(.+)+X`-style patterns explode), before the review offers Open; a runaway or a pattern that does not compile leaves its entry out, named with where and how long | Chosen 2026-12-09 (S5e2) | D45, D156; a file opened with no port open must still catch a runaway |
| D198 | **The review before anything runs:** a modal dialog lists what the file holds, what was left out and why, which loggers will start, the texts sent on connect and the repeating macros; "Start the loggers that were on" (on by default) opens every logger stopped when unticked; Open or Cancel | Chosen 2026-12-09 (S5e2) | D33, D22 (show before running); no forced modes |
| D199 | **Sources from a session:** examples open as from the menu; ports reopen by profile id through D27's path (`reopenProfiles`) where this browser still grants them, else the page says which port to connect; opening sources is not part of the undo entry (connects never are) | Chosen 2026-12-09 (S5e2) | D27; undo.ts's rule |
| D200 | **Open session is one undo entry:** the hub's parts (port profiles, macros, colour rules, tiles, loggers, filters, view) are restored together and recorded as one entry "Open session <file>"; undo puts the earlier setup back, redo the opened one | Chosen 2026-12-09 (S5e2) | D20; one action, one Ctrl+Z |
| D201 | **Folder loggers from a file** keep "Saves to: folder": the folder itself cannot be in a file, so with no folder their lines wait in this browser (S5e1) and the review offers "Choose folder…"; with the page's folder ready they copy there | Chosen 2026-12-09 (S5e2) | D181, D183; changing them to "In this browser" would change the setup the file holds |
| D202 | **Save the terminal's file:** the lines exactly as a copy of them gives (S5c1's copyLong: marks as shown, "screen cleared" lines in words), each ending in a line feed, no header; with times in the time column's form (absolute when the column is off), or none; named `serial-<port>[-filtered]-<date>-<HHmm>.txt` | Chosen 2026-12-09 (S5e2) | D28; a header would make the file differ from the lines; the name carries port and time |
| D203 | **Where saving lives:** Save ▾ on the toolbar after Undo and Redo (design.md's `[Save ▾]`): Save session…, Open session…, then Save the terminal: all lines of the shown port, the filtered view (named with its count; off without a filter) and "With times" (kept in `serial.saveTimes`, on at first); Open uses a file input (every browser) | Chosen 2026-12-09 (S5e2) | design.md "The shell" |
| D204 | **Writing a file:** where the browser has a save picker (Edge, Chrome) it opens first, inside the click, and the wait follows; Cancel saves nothing; no picker (Firefox) or one refused downloads | Chosen 2026-12-09 (S5e2) | research-storage-view §1.4; the picker needs the click |
| D205 | **What a session replaces:** loggers, colour rules, tiles and filters become the file's; port profiles and macro sets merge by id (the file's win); the view is the file's when it has one; opened loggers get ids no logger has (the worker sees new loggers); a logger without a port goes to the shown port, else the file's first source; filters of a port that is not open are left out and named | Chosen 2026-12-09 (S5e2) | The review says so; tiles name loggers, so a merge could tie them to the wrong logger |
| D206 | **The session file's additions (still v1):** a logger keeps its port key and name, colour and destination; a filter turned off carries `on: false`; files without them are read as before (the shown port, a new colour, this browser, on) | Chosen 2026-12-09 (S5e2) | The round trip; D107's reader leaves unknown fields out, so older pages read the new files |
| D207 | **A filtered save waits for its filter:** a filter still scanning is waited for (the wait shows its share as the first half of the bar) so the file holds every line it shows | Chosen 2026-12-09 (S5e2) | Every wait is shown |
| D208 | **Text on the accent uses `--pl-accent-ink`:** primary buttons and the start screen's Connect wrote `--pl-on-accent` (always white: 1.27:1 on High Contrast's yellow, 2.98:1 in Dark); `--pl-accent-ink` is white in Light, dark in Dark and black in High Contrast | Chosen 2026-12-09 (S5e2) | Measured in area session; SerialSelect, SerialSend and SerialTerminal follow in S5d |
| D209 | **The look for logs on load:** once the kept folder's permission is known (`useLogs.checked`), the page scans for earlier visits' logs once (not only when Logs is opened), so the note can offer them | Chosen 2026-12-09 (S5e2) | D7; the recovery offer needs the list at load |

### plan.md

| S5e2 | Page: recovery on load ("resumed", "save what was kept"), the session file (save, open with the trial and a review, one undo entry), save the terminal (D195–D209) | **Done** 2026-12-09 ([notes-S5e2.md](notes-S5e2.md)) |
