# Serial monitor: notes from step U1a (the title bar and the left column's folds)

U1a builds the owner's R13 (Start), R17's title-bar tabs (not the Logs view itself) and R21 (collapsible Ports and
Loggers with activity) from [feedback-1.md](feedback-1.md), and makes the phone's sheets follow. The right sidebar's
tabs (R16) are U1b. Decisions D346–D356 (D357–D359 unused); one backlog item, BL606 (B-JS).

## What was built

- **Start** (R13, D354): the title bar's Examples button became **Start** (`serial-start-button`; the test id
  `serial-examples-button` is gone and its two harness uses, ui-start.mjs and ui-offline.mjs, now click Start). It is
  there at every width, before a port, with ports open and on the Logs and Guide tabs (where it goes back to the
  Monitor). It is pressed (`aria-pressed`) while the start screen shows; a press then closes the start screen when a
  source is behind it, and with no source (the start screen is the page) it moves the focus to its first button.
- **Tabs Monitor · Logs · Guide** (R17, D346, D347, D355): the site's PillTabs (`size="sm"`, `idPrefix="serial-ws"`,
  tabs `serial-ws-monitor|logs|guide`, tab ids `serial-ws-tab-<id>`, panels `serial-ws-panel-<id>`) in PlotterShell's
  `.titleTabs` after the title and the session name, then Start. The chosen tab is kept in `serial.layout` (`view`),
  never an undo entry. Arrows, Home and End are PillTabs' own (arrows wrap). Logs and Guide are
  `SerialViewPanel` (components/Serial/SerialViews.tsx, `serial-view-logs|guide`), a part loaded on first use
  (lazy.tsx, preloaded when the page is idle; its wait lies over the Monitor as the view does) with its words in
  `serialViews.ts` + `serialViewsNb.ts` (registered by `lib/ui/i18nRegister/serialViews.ts`, D332's way): a heading and
  one line saying the view comes in a later step. SerialShell wraps the toolbar row and `main` in `#serial-ws-panel-monitor`
  (`serial-monitor-view`, role tabpanel); on another tab it gets `inert` and `data-away` (visibility hidden) and the
  view lies over it (`.wsView`, absolute, inset 0), so the Monitor keeps its layout: the terminal is the same node with
  the same size and scroll, ports read on and loggers write on. The status line stays under every tab; its port and
  loggers chips go back to the Monitor first. The skip link goes to the shown tab's panel. The shell carries
  `data-view`.
- **Keys on other tabs** (D349): the Monitor's page keys (useReading's Ctrl+F, Ctrl+Shift+F, Ctrl+B, Alt+↑↓, Ctrl+Z/Y,
  the F-key macros; SerialTool's Ctrl+= / − / 0) act only while the Monitor is shown (`monitorShown()` in
  useSerialLayout.ts reads the shell's `data-view`). On the Logs and Guide tabs an Escape stops at the shell (and, when
  the body has the focus, at the window's capture phase), so it never reaches the document-level handlers that would
  close the hidden Inspector, the logger editor's draft or the start screen; a view's own handlers below the shell
  still get it. `?` opens the key map on every tab.
- **Folds** (R21, D350–D352): the Ports and Loggers headers are fold buttons (`FoldHead` in
  components/Serial/SectionFold.tsx: caret, title, `aria-expanded`; `serial-ports-fold`, `serial-loggers-fold`),
  the sections' other buttons (Connect +, New logger +) beside them. Folded, the body is left out and the section takes
  its header's height (`.foldable[data-folded]` in Serial.module.css). Ports folded shows RX and TX of all ports
  together (`serial-ports-rx-all`, `serial-ports-tx-all`) and "N open" (`serial-ports-open-count`, sources in state
  open); Loggers folded a writing light (`serial-loggers-light`, lit for LIT_MS after any logger's lines or bytes
  changed) and "N running" (`serial-loggers-running`, `activeLoggers` as the status line's chip). The Logs list stays
  folded under Loggers (U3 moves it). The folds are kept in `serial.layout` (`folded: { ports, loggers }`) at every
  width. All lights run on one timer: components/Serial/lightTimer.ts (`onLightTick`, `LIGHT_MS` 100, `LIT_MS` 160),
  which PortsPanel's tick (now over the sources, rows or not) and the Loggers header share; it runs only while a user
  is added.
- **Phone** (D348, D353): the title bar is in the plotter's two rows again (D302's one row is replaced): home, the title
  whole, theme and language; then the tabs, Start and the settings (the palette and Keys still give way). The folds
  work in the sheets; the bottom bar's Ports and Loggers and the status line's loggers chip (`showLeft`) unfold the
  part they open, so a sheet never opens on a bare header. Another tab closes an open sheet; the bottom bar stays (so
  the Monitor keeps its height) and goes back to the Monitor before it opens a sheet.
- **Storage** (D356): lib/serial/page/layoutExtras.ts (`SerialView`, `SERIAL_VIEWS`, `FoldPart`, `LayoutExtras`,
  `DEFAULT_EXTRAS`, `parseExtras`, `withExtras`; test layoutExtras.test.ts) reads and writes the tab and the folds
  beside the plotter's fields (its `parseLayout` keeps only its own); a layout from before U1a reads as Monitor with
  nothing folded. The Files tab's line for `serial.layout` says so.

## Decisions

| ID | Decision | Status | Reason |
|---|---|---|---|
| D346 | **Title-bar tabs Monitor · Logs · Guide** with the site's PillTabs (`serial-ws` prefix, `size="sm"`) after the title and the session name, at every width; the chosen tab is layout kept in `serial.layout` (`view`), not an undo entry; arrows (wrapping), Home and End are PillTabs' own | Chosen 2026-12-10 (U1a) | R17; as the INL & DNL analyser's "Analyser · Theory" (the studio tools look as one) |
| D347 | **Another tab lies over the Monitor:** the toolbar row and the body stay laid out under the view, `inert` and `visibility: hidden`, never unmounted or resized, so the terminal keeps its node, size, scroll and selection and the ports and loggers run on; the status line stays under every tab and its chips go back to the Monitor first | Chosen 2026-12-10 (U1a) | "Switching keeps the Monitor's state"; display:none would lose the scroll and resize the terminal |
| D348 | **The phone's title bar in two rows** (the plotter's phone rule): home, the title whole, theme, language; then the tabs, Start, settings; the palette and Keys still give way below 768 px. Replaces D302's one row | Chosen 2026-12-10 (U1a) | Tabs and Start do not fit one row at 390 px; the plotter and the INL & DNL analyser do the same |
| D349 | **The Monitor's keys act on its tab only** (Ctrl+F, Ctrl+Shift+F, Ctrl+B, Alt+↑↓, Ctrl+Z/Y, F-key macros, Ctrl+= / − / 0; `monitorShown()`); on the Logs and Guide tabs Escape stops at the shell so it never closes what is hidden (Inspector, logger editor, start screen); `?` works everywhere | Chosen 2026-12-10 (U1a) | A key must not change what the visitor cannot see |
| D350 | **Ports and Loggers fold by their header** (a button with caret and title, `aria-expanded`), kept in `serial.layout` (`folded`) at every width, not an undo entry; folded, the body is left out and the section takes its header's height | Chosen 2026-12-10 (U1a) | R21; folds are layout, as the panels' open states |
| D351 | **A folded header shows activity:** Ports, RX and TX of all ports together and "N open" (sources open); Loggers, a writing light (lit 160 ms after any logger's lines or bytes changed) and "N running" with the status line chip's count (running, armed or paused) | Chosen 2026-12-10 (U1a) | R21; the same count in both places |
| D352 | **One light timer for the page** (lightTimer.ts, 100 ms, lit 160 ms): the port rows, the folded Ports header and the folded Loggers header; it runs only while one of them is shown | Chosen 2026-12-10 (U1a) | R21 "the same 100 ms timer as the rows' lights (D119)" |
| D353 | **Phone sheets and folds:** the folds work in the sheets; the bottom bar's Ports and Loggers and the loggers chip unfold the part they open; another tab closes an open sheet, and the bottom bar (kept, so the Monitor keeps its height) goes back to the Monitor before it opens one | Chosen 2026-12-10 (U1a) | A sheet that opens on a bare header looks empty; no forced mode: the fold stays a choice inside the sheet |
| D354 | **Start** replaces Examples (`serial-start-button`): in the title bar at every width, before a port, with ports open and on every tab (going back to the Monitor); pressed while the start screen shows, when a second press closes it if a source is behind it (else the focus goes to the start screen) | Chosen 2026-12-10 (U1a) | R13; the start screen holds Connect, the examples and Open a saved log |
| D355 | **Logs and Guide are plain views for now** (`SerialViewPanel`: a heading and one line that they come in a later step), no placeholder features; a part loaded on first use with its own words (as D332), its wait over the Monitor; U3 and U4 fill them | Chosen 2026-12-10 (U1a) | The brief: no placeholder features; B-JS ≤ 120 kB, and U3's and U4's views will be large |
| D356 | **The tab and the folds ride in `serial.layout`** beside the plotter's fields, read and written by lib/serial/page/layoutExtras.ts; a layout from before reads as Monitor with nothing folded | Chosen 2026-12-10 (U1a) | The plotter's `parseLayout` keeps only its own fields; the plotter's file stays unchanged |

## One home per control

Start is the start screen's home in the title bar (Port ▾ still lists the examples as a shortcut); the tabs and the
folds are layout, each with one control. No control lost its home: Connect + and New logger + stay in their headers
(shown also when folded).

## Driving it in the harness

New rows are in scripts/harness/serial/ui-u1a.mjs, run after each area's own rows (`also(run, ...more)` in ui.mjs):

- `start` (u1aStart): Start before a port, with the lab board open, pressed/unpressed, opening and closing the start
  screen at 1440 px; Start from the Logs tab.
- `connect` (u1aConnect): Ports folded with the lab board: no rows, RX of all ports lit, "1 open"; the fold kept in
  `serial.layout` across a reload; unfold.
- `loggers` (u1aLoggers, `examples: true` so the lab board's loggers run): Loggers folded: the writing light blinks,
  "N running" equals the chip's `data-n`, Logs stays; kept across a reload.
- `keys` (u1aKeys, 1440×560 so the terminal overflows): the tab keys (→, End, Home, ← wrapping, →); Logs and back keeps
  the same scroller node (`__u1a` mark), its scroll and size, the port reading, the undo button's state; Ctrl+F on
  Logs opens no find bar; the Guide tab kept across a reload.
- `phone` (u1aPhone, 390 px): two title rows with the tabs and Start below the title, everything within 390 px; Start
  with a port open; Ports folded in its sheet with its RX light; the bottom bar unfolds it; the Logs tab within the
  width and the bottom bar's Loggers going back to the Monitor with its sheet.
- Changed rows: ui-shellfix.mjs's phone row now wants two title rows (≤ 96 px high); ui-start.mjs and ui-offline.mjs
  click Start.
- Handles: `[data-testid=serial-shell]`'s `data-view`; `serial-monitor-view` (inert while away); `serial-view-logs|guide`.

## Results

- `npm run ui` with `UI_ONLY=start,connect,loggers,phone,keys,bjs` (next build, next start on 3050): **102 rows, 101
  PASS, 1 FAIL** (224 s): every row of the five areas passes, the 13 new ones included; the FAIL is area bjs.
- **B-JS 120.1 kB** against 120 (116.2 at f1a4ff0e), measured with U2a's work in progress in the same tree. U1a's part,
  estimated from the sources' gzip: PillTabs about 0.8 kB, the folds and lights about 0.5 kB, the shell, layout and
  title bar about 0.8 kB; the Logs and Guide views were made a lazy part (−0.2 kB). The rest is U2a's logger changes
  (capture.ts, loggers.ts). BL606 below: U3's Logs view, a lazy part, takes the Logs list (LogsPanel, LogsFolder and the
  serialLogs words, about 2 kB) off the first load, which brings B-JS back under the budget with room.
- `npm run verify`: typecheck PASS; `npm test` 1064 pass, 2 fail, neither U1a's: `session: a damaged file keeps its good
  parts…` (U2a's logger check, in progress) and `a send of every sample: the copy counts` (a plotter timing test under
  load). U1a's two tests pass. verify stops there, so check:repo and build:export ran on their own: check:repo 1 FAIL,
  U2a's `oldForms.test.ts` importing a missing `./oldForms.fixture` (named `oldFormsFixture.ts` in the end) at that moment (EN/NB parity and every other check
  PASS); `npm run build:export` PASS (69 routes).
- Screens: .local/serial-shots/u1a-*.png (Ports and Loggers folded at 1440, the phone's title bar, Ports folded in its
  sheet, the Logs tab at 390 px).

## Notes for U1b (the right sidebar's tabs)

- The right column is composed in SerialTool.tsx's `right=` prop as one chain: Colour rules (`rd.rulesOpen`) → Macro
  (`rd.macroEdit`) → Tile (`values.selected`) → Logger editor (`lo.draft`) → Port (`named`), each part drawn in
  InspectorFrame.tsx (head, ×, rail, Escape on the document, focus in and back). The effect after `draftId` closes rules
  and macro when a tile or a logger opens. R16's tabs replace that chain with a list of the parts that have something
  to show; a tab list above InspectorFrame's head is the place, with PillTabs (`variant="subtle"` or `size="sm"`) as
  the title bar uses.
- On a phone the right pane is a sheet: SerialShell draws `SheetHead id="right"` with `serialPhone.rightTitle` above
  `right`; the tabs go under that head.
- `monitorShown()` (useSerialLayout.ts) says whether the Monitor tab is shown; any new document-level key handler of
  the Inspector should check it as useReading does (D349), though SerialShell already stops Escape on other tabs.
- The Logs view (U3) replaces `SerialViewPanel` for `logs` in SerialTool's `view=` prop (keep it a lazy part: B-JS was
  at the limit after U1a); it lies over the Monitor in `.wsView` (absolute, scrolls itself) and keeps
  `id="serial-ws-panel-logs"` and `aria-labelledby="serial-ws-tab-logs"`.

## For the coordinator to merge

- **decisions-build-4.md:** the eleven rows D346–D356 of the table above, as they are.
- **plan.md**, the U1 row: `| U1 | Header and sidebars: Start button, title-bar tabs Monitor · Logs · Guide, right
  sidebar tabs, collapsible Ports and Loggers with activity ([feedback-1.md](feedback-1.md)) | U1a **Done** 2026-12-10
  (Start, the tabs with Logs and Guide as views over the Monitor, the folds with activity, the phone's two-row title
  bar; D346–D356, [notes-U1a.md](notes-U1a.md)); U1b (right sidebar tabs) next |`
- **modules-page.md**, a new section after "Long lines and the key map":
  `## The title bar's tabs, Start and the folds (U1a)` with the lines:
  - `SerialTitleBar.tsx` takes `start: { shown, onStart }`, `view`, `onView` (PillTabs `serial-ws-*`; Start
    `serial-start-button`, D354); `SerialViews.tsx` (default `SerialViewPanel`, the Logs and Guide views, lazy part
    `SerialViewPanel` in lazy.tsx with the wait `serialPhone.loading.view`; words `serialViews.ts` + `serialViewsNb.ts`,
    `lib/ui/i18nRegister/serialViews.ts`; D355); SerialShell
    takes `view` (the other tab's view over the Monitor, `#serial-ws-panel-monitor` inert and hidden, D347), sets
    `data-view`, closes the phone's sheets on another tab and stops Escape there (D349, D353).
  - `useSerialLayout.ts` returns `view`, `setView`, `folded`, `setFold`; `showLeft` unfolds; exports `monitorShown()`
    (D349). lib `page/layoutExtras.ts` (`SerialView`, `SERIAL_VIEWS`, `FoldPart`, `LayoutExtras`, `DEFAULT_EXTRAS`,
    `parseExtras`, `withExtras`; test `layoutExtras.test.ts`, D356).
  - `SectionFold.tsx` (`FoldHead`, `PortsLights`, `LoggersLight`, D350, D351); `lightTimer.ts` (`onLightTick`,
    `LIGHT_MS`, `LIT_MS`, D352); `PortsPanel.tsx` and `LoggersPanel.tsx` take `folded`, `onFold`; `PhoneSheets.tsx`'s
    `useSerialSheets` takes `onShowPart` (D353).
  - Styles: Serial.module.css `.views`, `.monitorView`, `.wsView`, `.wsHead`, `.wsNote`, `.startBtn`, `.foldable`,
    `.foldBtn`, `.foldCaret`, `.foldTitle`, `.foldSummary`, `.foldCount`; SerialPhone.module.css's title-bar rule (two
    rows, D348). Words `serial.shell.start*`, `serial.ws.*`, `serial.fold.*` in serial.ts + serialNb.ts
    (`serial.shell.examples*` gone).
  - Harness: `ui-u1a.mjs` (rows in areas start, connect, loggers, keys and phone).
  - And in the S6c2 lines: "puts the title bar in one row (D300, D302)" becomes "puts the title bar in one row (D300,
    D302; two rows since U1a, D348)"; in the S5a1 lines, SerialTitleBar's "Examples" is now "Start".
- **design.md:** the shell sketch's title bar line becomes
  `| title bar 36: home · "Serial monitor" · session name · [Monitor · Logs · Guide] · Start · … · theme · EN/NB · help |`;
  under "The shell", after "Left panel, two sections": "Each section's header folds it (U1a, D350); folded, Ports shows
  RX and TX of all ports and the open count, Loggers a writing light and the running count (D351)." "Phone layout"
  gains: "The title bar is in two rows: home, title, theme, language; then the tabs, Start and settings (D348)."
- **ux.md:** in "The start screen" (1.): "Start in the title bar brings it back at any time, also with ports open and
  from the Logs and Guide tabs (R13, D354)."
- **howto.md:** step 4 of the first minute becomes "Choose **Start** in the title bar to come back to the start
  screen and open another device; each one is a tab above the terminal." and a line after it: "The tabs **Logs** and
  **Guide** in the title bar are for the saved logs and a guide to the page; both come in a later step. The **Ports**
  and **Loggers** headers fold their sections; folded, they still show when data comes in and when a logger writes."
- **Backlog** (docs/backlog/other.md, next free BL607): `| BL606 | Serial monitor | B-JS 120.1 kB after U1a with U2a
  in progress (116.2 at S6e): the Logs list (LogsPanel.tsx, LogsFolder.tsx, the serialLogs words) moves off the first
  load into U3's Logs view, a lazy part (about 2 kB) | U1a area bjs; U3 |`
- **feedback-1.md**: no change (U1's row stays; U1b finishes it).
