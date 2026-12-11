# Serial monitor: notes from S6a (open items before S6b's measurements, 2026-12-09)

S6 was split by the coordinator: S6a fixes what was known to be open, so S6b (the whole harness, budgets on a quiet
machine, the soak, the real Pico 2) measures settled code. Decisions D265–D273 (rows below, for decisions-build-3.md).

## 1. `history.test.ts`: 6699 rows instead of 50 000 (D265), and two timing tests (D266)

- **Cause (code, not only the test):** D45's batch check reads the real CPU clock (`performance.now`) and pauses a
  logger whose batch passes `batchLimit` (50 ms). D152's catch-up handed a logger a fixed slice of 8192 store lines as
  one batch. On a loaded machine one slice of the CSV test's regex logger took over 50 ms, so the logger was paused as
  too slow after line 6699 of the first slice (the "6699" of the failure) and wrote nothing more. A visitor's Record
  with "include the lines already shown" on a slow or busy PC could do the same: the logger paused for a cost it chose
  itself (the slice size), not for a slow rule.
- **Fix (`lib/serial/logger/logger.ts`):** a history slice also ends, without a pause, once it has used
  `HISTORY_SHARE` (0.5) of the batch limit (`Logger.process(b, deadline, yieldAt)` now returns the lines it went
  through; `LoggerSet.catchUp` moves `backlog` by that count, and the share check takes the time of the last line
  gone through). A busy machine slows the catch-up instead of pausing the logger; a single line that alone passes
  the limit still pauses it (D45 unchanged for live batches).
- **Tests:** the two content tests now run with a CPU clock that stands still (`new Rig({ cpu: () => 0 })`): they
  check what is logged, and with the real clock a loaded machine could end a slice early and the five new lines of
  the first test would not finish the catch-up. Two new tests: a clock of 1 ms per reading ends each slice after
  about 25 lines, never pauses, and the catch-up finishes over the next batches with every line once and in order;
  a clock of 60 ms per reading still pauses with `batch`.
- **Evidence:** `node scripts/run-unit-tests.mjs lib/serial/logger/history.test.ts` **20 of 20** (5 tests each) under
  the lock.
- **`lib/serial/port.test.ts` (failed once at 10.6 ms):** the pacing check measured each written piece from the first
  piece's write. The schedule is absolute, so a first piece written late (Node's timers on Windows under load) made
  the next gap short (10.6 of 15 ms) although nothing was early. Now each piece is measured from a time taken before
  `SerialLink.open` (the schedule starts after it), against the same lower bound `15 k − 0.5` ms: never a false
  failure from a late timer, and a link that does not pace still fails (its four pieces would come within a few ms).
- **`lib/serial/page/colorRules.test.ts` (failed once under load):** the "60 rows a frame under 1 ms" check is now
  the best of up to three rounds of 400 frames (it stops at the first round that passes). A busy moment no longer
  fails it; code that is slow fails every round. Measured: median 69 µs, p95 94 µs.

## 2. The "N lines hidden" bar row (D269, D270-harness)

- **Traced** (a scroll, mouse and focus trace in the row's detail, kept for failures): in failing runs the paused,
  filtered view **moved by itself**. Before the click, scroll events alternated the scroller between two positions
  two rows apart (`st 10149 ↔ 10185`, top line 143707 ↔ 143727) while the view's own model stayed put: the browser's
  **scroll anchoring** moved the scroller as the rows' DOM changed, and the view took that scroll for the visitor's,
  so the bar under the pointer showed another line at the moment of the click and the wrong nine lines opened
  (`143748…143756` instead of `143738…143746`). After the click a second jump came (566 px up) as the bar's button,
  which took the focus at the press, was drawn again in another place. With anchoring off (tried from the harness
  first) the alternation was gone but the jump after the click stayed (2 of 6), from the focus and from Playwright's
  own element click, whose scroll-into-view scrolls the scroller for a button in the sticky layer.
- **A visitor saw the same:** a paused filtered view on a busy port could shift by rows by itself, and a click on a
  bar could open the stretch next to the one clicked, or move the view.
- **Fix (page):** `styles/SerialTerminal.module.css` `.scroller { overflow-anchor: none }` (the view alone places the
  content, D269); `TerminalView.onDown` takes a press on a bar: `preventDefault` (no focus to the button, no text
  selection) and the focus stays on the terminal; the click then opens the lines as before.
- **Fix (harness):** the row waits until the selection Escape cleared is gone, finds the bar, waits until it has
  stood still for two frames and is the element under its centre, and clicks there with the mouse (as a visitor
  would); the row's line is read at that moment. On a failure the detail keeps the last poll, the view's state and
  the trace.
- **Evidence:** before the fix 2 of 5 and 3 of 6 runs failed with the trace above; after it, area select **8 of 8
  runs, every row PASS** (19 rows each).

### Two other rows of area select seen failing on the way (D268, D272)

- `Shift+PgUp from the caret line` failed 4 of 6 runs: "38 lines (36 in sight)". **Cause (page):** a page for the
  keys was `screenRows − 1`, where `screenRows` counts part rows (`ceil(670 / 18) = 38`), so PgUp moved 37 rows with
  36 whole rows in sight: past the line at the top, with no line of the previous screen kept. Since S5d2's status note
  the scroller is 670 px, which made it show. **Fix:** a page is the rows wholly in sight but one,
  `floor(viewport / rowHeight) − 1` (D268), for PgUp, PgDn and Shift+PgUp/PgDn alike.
- `10 000 lines copied …` then `menuCopy` threw (1 of 6): the harness had set the mirror to 2 blocks for the copy,
  so a batch of the fire hose dropped the block in sight and its rows were placeholders for one round trip when the
  row looked for line Y−5 at once. **Fix (harness):** it waits up to 3 s for the row (D272). With the default 64
  blocks the rows in sight are not dropped.

## 3. `terminalView.ts` split (D267)

- `components/Serial/terminalRows.ts` (10.8 kB, new): `RowPainter` holds what a row element is and what is written into
  it: `newRow`, `write` (spans, colour rules, the time column's width), `partialRow` (the open line), `hiddenBars`
  (the "N lines hidden" bars), `highlights` (selection and find ranges), `newStyles`, `resetTimeWidth`, `dispose`;
  `TermWords` and `RowEl` live there (`TermWords` re-exported from terminalView.ts, so the public API is unchanged).
- `components/Serial/terminalView.ts` 39.8 → **31.8 kB**: the window, the frame and the pool, the hit test, the
  events, the bar's click (it changes the rows list and the window, so it stays with them).
- Areas terminal, select, find and values pass on the split (below).

## 4. Area start picks its language (D270)

- `openArea(…, { lang })` in `ui-lib.mjs` sets `site.lang` once per context (a switch the area makes lasts through its
  reloads). Area start's parts 1–6 open with `lang: 'en'`; a new part 7 opens with `lang: 'nb'` and checks the start
  screen's words, the seven cards' Norwegian names, `<html lang="nb">`, that none of the English words are left, and
  the language button back to English; and without Web Serial, the note in Norwegian. Three new rows; area start 12 rows.

## 5. The plotter's flaky case: BL600

`lib/plotter/worker/sliced.test.ts` (case 962, 11.2 ms against 10 ms under load): not changed; backlog **BL600** in
docs/backlog/plotter.md.

## 6. D253, loggers on a saved log: BL601 and a line in the editor (D271)

- Backlog **BL601** in docs/backlog/other.md (feed a finished source's lines once so such a logger writes its file).
- The logger editor says it on a saved-log tab (`e.port` starts with `file:`): "This is a saved log: the preview reads
  its lines, but a logger does not run over a finished file yet." / "Dette er en lagret logg: forhåndsvisningen leser
  linjene, men en logger kjører ikke over en ferdig fil ennå." (`serialLoggers.ed.fileNote` in serialLoggers.ts and
  serialLoggersNb.ts; `data-testid=serial-le-filenote`). Area files' Log this value row now checks the note.
- **Backlog ids:** this branch's index said next free BL600, so BL600 and BL601 were taken and the index says BL240.
  `main` is at BL450 and `inl-dnl-2` at BL462 or later: **the coordinator gave the serial monitor the block BL600–BL699 (D273)** (in the two backlog
  rows, this file and the decisions' rows).

## A harness row made robust on the way (D270)

- Area find, `a slow scan (20× slower CPU) shows its progress after 150 ms`, failed once ("progress at −1"): the row
  looked for the progress note once a frame, and at 20× slow-down frames came so seldom that a note shown from 150 ms
  to the scan's end (~445 ms) fell between two. A MutationObserver now notes when the page adds it (next run:
  progress at 276 ms, PASS).

## Measured

| Check | Result |
|---|---|
| `history.test.ts` | 20 of 20 runs, 5 tests each |
| `port.test.ts` + `colorRules.test.ts` | PASS (12 tests) |
| Area select after every fix | 8 runs in a row, 19 of 19 rows each |
| Areas terminal, find, values, start, files | 65 rows, 64 PASS: the one FAIL was values' B-LATENCY with four tiles (p95 21.2 ms against 20, the hose alone 20.8 ms: load, as fix1 saw); values again alone: 20 of 20 PASS (p95 19.0 ms). Start 12 of 12 (EN and NB), files with the editor note PASS |
| `npm run verify` twice | both PASS: 1043 tests, 1040 pass, 3 skipped, 0 fail; check:repo (budgets, parity); static export of 69 routes |
| Files over 40 kB | none (check:repo): terminalView.ts 31.8 kB, terminalRows.ts 10.8 kB |

**Other steps in the worktree meanwhile:** from about 22:00 the worktree also held changes that are not S6a's (notes-S6c1.md,
notes-S6c2.md, about 60 changed files such as LoggersPanel.tsx, the serial word files, counts.ts, exampleSeed.ts,
ui-shellfix.mjs). The two verify runs and the last area runs (terminal, find, values, start, files) ran on the tree
with them; area select's 8 of 8 ran before most of them. S6a's own files: logger.ts, history.test.ts, port.test.ts,
colorRules.test.ts, terminalView.ts, terminalRows.ts (new), SerialTerminal.module.css (one rule), LoggerEditor.tsx (the
note), serialLoggers.ts and serialLoggersNb.ts (one key), ui-lib.mjs, ui-start.mjs, ui-select.mjs, ui-find.mjs,
ui-files.mjs, docs/BACKLOG.md, backlog/plotter.md, backlog/other.md and this file.

## For the coordinator to merge

- **decisions-build-3.md**, rows:

| D265 | **A history slice ends early, never pauses:** D152's catch-up slice (at most 8192 lines) also ends once it has used half of D45's batch limit (`HISTORY_SHARE`), without a pause; the next batch goes on from there; a line that alone passes the limit still pauses the logger | Chosen 2026-12-09 (S6a) | On a loaded machine one 8192-line slice passed 50 ms and the logger was paused as too slow after line 6699 |
| D266 | **Timing tests that load cannot fail:** the pacing test measures each piece from a time before the schedule began (lower bound only); the colour rules' frame budget is the best of up to three rounds; tests about content use a CPU clock that stands still | Chosen 2026-12-09 (S6a) | port.test 10.6 ms and colorRules failed once under load; a regression still fails every round |
| D267 | **terminalView.ts split:** the rows' DOM (`RowPainter`: row elements, spans, open line, hidden-line bars, highlights) is terminalRows.ts; TerminalView keeps the window, frame, pool, hit test and events, and its API | Chosen 2026-12-09 (S6a) | 39.8 kB of the 40 kB budget; now 31.8 + 10.8 kB |
| D268 | **A page for the keys is the rows wholly in sight but one** (`floor(viewport / rowHeight) − 1`), for PgUp/PgDn and Shift+PgUp/PgDn | Chosen 2026-12-09 (S6a) | `ceil` counted part rows: PgUp moved 37 rows with 36 whole in sight (area select 4 of 6) |
| D269 | **The view alone places the terminal's content:** the scroller has `overflow-anchor: none`; a press on a "N lines hidden" bar keeps the focus on the terminal (no focus to the button) | Chosen 2026-12-09 (S6a) | Scroll anchoring moved a paused filtered view by two rows back and forth, so a click opened the stretch next to the one clicked; the focused button moved the view after the click |
| D270 | **Harness rows wait on the page, not on luck:** area start names the language it starts in (`openArea` `lang`) and reads the start screen in Norwegian too; the hidden-lines bar is clicked where it has stood still for two frames; the find progress note is seen by a MutationObserver | Chosen 2026-12-09 (S6a) | The rows assumed English, clicked a point read before the page settled, or polled too seldom at 20× slow-down |
| D271 | **A saved log's logger says it does not run:** the logger editor shows one line on a saved-log tab until BL601 | Chosen 2026-12-09 (S6a) | D253; a visitor should not wait for a file that never fills |
| D272 | **The select area waits for a row after a long copy** (the mirror held 2 blocks there, so the block in sight could be a placeholder for a round trip) | Chosen 2026-12-09 (S6a) | Harness race, 1 of 6; default caches keep the rows in sight |
| D273 | **The serial monitor’s backlog block:** its ids are BL600–BL699 (as fft uses BL300–BL399 and inl-dnl BL400–BL499), recorded in docs/BACKLOG.md’s header; BL600 and BL601 are the first | Chosen 2026-12-09 (coordinator, after S6a) | The branch’s own counter (BL238) was behind main (BL450) and inl-dnl-2 (BL462): ids would collide at the merge |

- **modules-page.md**, the Terminal line: "[terminalView.ts](../../components/Serial/terminalView.ts) (31.8 kB):
  `TerminalView` (…as now…); [terminalRows.ts](../../components/Serial/terminalRows.ts) (10.8 kB, S6a, D267):
  `RowPainter` (the row elements and what is written into them: spans with colour rules, the open line, the hidden-line
  bars, the selection and find highlights), `TermWords`, `RowEl`".
  LoggerEditor's line: "+ the saved-log note `serial-le-filenote` (D271)".
- **modules.md**, logger.ts's line: "…`HISTORY_SLICE`, `HISTORY_SHARE` (D265: a slice ends early at half the batch
  limit, without a pause), `Logger.backlog`; `Logger.process` returns the lines it went through"; the harness lines:
  `ui-lib.mjs` `openArea` takes `lang` (D270); area start 12 rows (Norwegian from the first paint, with and without Web
  Serial).
- **plan.md**: a row `| S6a | Open items before S6b: the history slice that paused a logger under load (D265), timing
  tests (D266), terminalView.ts split (D267), PgUp's page (D268), the hidden-lines bar and scroll anchoring (D269),
  area start in EN and NB (D270), the saved log's editor note (D271), BL600, BL601 | **Done** 2026-12-09
  ([notes-S6a.md](notes-S6a.md)) |`; S6's row: "split into S6a (done) and S6b".
- **BACKLOG ids**: done, block BL600–BL699 (D273).
