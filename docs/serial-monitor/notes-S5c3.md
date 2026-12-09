# Serial monitor: notes from S5c3 (values strip, tiles, keep awake, 2026-12-09)

What S5d and S5e2 need. Decisions D165–D176 (below, for decisions-build-2.md).

## What changed

- **Values strip** (`components/Serial/ValuesStrip.tsx`, above the terminal's tabs): one tile per pinned capture
  column or counter, in its logger's colour (`entry.colour`, D163) as a left bar and the sparkline: label, the value in
  large type with its unit (SI prefix when on), a sparkline of the window, min, max and mean of the window, the age
  ("2 s ago", "just now") and "stale" with the value dimmed past its limit; "No match yet" before the first value,
  "No logger named …" when its logger is gone. ▾ folds the strip to one line of chips (kept, undoable). "+ Lines/s"
  adds a counter tile of the port shown. One row that scrolls sideways at every width (at 390 px: 95 px high, inside
  the page). Nothing is drawn while there is no tile and no offer.
- **Live drawing outside React** (`components/Serial/tileBoard.ts`, D167): the board takes every `values` event of the
  client and calls `TileStats.observe(track)` for each tile of that logger, then writes the tiles' parts
  (`[data-f=value|unit|age|min|max|mean|spark|note]`) at most four times a second, only what changed, and not while
  the tab is hidden. Each paint relinks tiles to worker keys (name → entry → `lo.placedKey(id)`), so an edited logger
  (a new worker key, D154) is picked up and its ring caught up. React draws the frames only when the tiles change.
- **Inspector › Tile** (`components/Serial/TileInspector.tsx`): label (typed keystrokes join into one undo entry until
  the field is left), unit, decimals (as captured or 0–9), SI prefixes (as the unit, on, off), the window (10 s, the
  default minute-or-last-100, 10 min, 1 h), which of min, max, mean and the sparkline show, stale after (automatic or
  seconds), where it comes from with "Edit the logger", ← → and Remove. A click on a tile opens it (D169).
- **Pins** in the logger editor's Captures rows (`TilePin` beside each column's unit; `LoggerEditor` takes a `pin`
  render prop). On a saved logger a pin is its own undo entry; on a new draft it is kept in the draft (`Draft.pin`,
  `lo.setPins`) and the tiles are added when the logger is saved, joined to that undo entry (`lo.pinned`, D166).
  "Log this value" opens its draft with the value's column pinned, so Start gives the logger and its tile together.
- **"Values in these lines"** (D26, D170): once a second the newest 20 non-empty lines of the open port shown go
  through `suggestValues`; labelled lines (`temp=21.4,hum=48.2`, `temp: 21.4`) give an offer bar in the strip:
  "Values in these lines: temp, hum, press [Show them as tiles] [Not now]". One click adds a started CSV logger
  (`values`, columns time + the names, `capture: { kind: 'values', names }`) and a tile per value, one undo entry. The
  terminal menu has "Values in these lines" for a selection (its newest 200 lines the page holds; unlabelled number
  lines too), with the wait "Looking for values in the lines" while the suggest module loads.
- **Long runs** (D11, D171, D172, in `useValues.ts`): while any worker logger is running, armed or paused, the screen
  is kept awake (`navigator.wakeLock.request('screen')`, asked again on `visibilitychange` when shown), a shared Web
  Lock `serial-monitor-loggers` is held and `beforeunload` asks before leaving. The status line shows a chip only then:
  "Screen kept awake" (click: let it sleep), "Screen may sleep" (click: keep it awake; also when the browser has no
  Wake Lock or refused it, with the reason in its title). The setting is the hub part `awake` (`serial.awake`), undoable.
- **Hub parts** (`lib/serial/settings.ts`): `tiles: { list, collapsed }` kept under `serial.tiles` by
  `lib/serial/page/tilesCodec.ts` (handed in as `{ tiles: TILES_CODEC }` beside the rules' codec; read back through
  S5p's `checkTiles`), and `awake: { on }` under `serial.awake`.
- **lib**: `tiles.ts` gains `windowMs` and `hide` on `ValueTileSpec` (checked by `checkTile`, used by `tileView`),
  `TILE_STATS`, `WINDOWS`, `windowOf`, `countOf` (D168); `page/values.ts` (framework-free: `valuesSpec`,
  `valuesEntry`, `pinsFor`, `pinOf`, `renamedTiles`, `hasValuesLogger`, `activeLoggers`, `moved`);
  `UndoHistory.join(change, label)` adds a change to the last entry (undone before it, redone after it).
- **Small edits in shared files:** `useLoggers.ts` (`Draft.pin`, `openDraft(…, pin)`, `setPins`, `pinned`, the call
  in `saveDraft`, `logValue` pins its column), `LoggerEditor.tsx` (`pin` prop, one line in the Captures rows),
  `Terminal.tsx` + `TermMenu.tsx` (`onValuesIn`, the menu item), `SerialStatusLine.tsx` (`extra` slot on the right),
  `SerialWait.tsx` (kind `values`), `SerialTool.tsx` (the hook, the strip, the Inspector choice, the chip),
  `ui-lib.mjs` (beforeunload dialogs accepted, D174), `ui.mjs` (area `values`).
- **Fixed in the view** (`terminalView.ts`, D176): a change of the terminal's height while following the fire hose
  (the strip appearing, a bar, the window) stopped the view following for good: the browser's scroll for the size
  change comes before the ResizeObserver's call, so it read as the visitor leaving the end. `onScroll` now takes a new
  size first, and for 300 ms after a resize of a following view a scroll keeps it at the end. Found by this step's
  latency row (the strip appearing on the hose froze the drawn lines at ~276 000 while the store went on).
- `useValues` hands React only changes of the running count (logger states ride on every batch, D60) and of the offer.
- Words `lib/ui/i18n/serialValues.ts` (EN, NB; registered in `lib/ui/i18nRegister/serial.ts` and `translations.ts`).

## Measured (`UI_ONLY=values npm run ui`, Edge 158 headless, S5e1's work beside)

| Row | Result |
|---|---|
| Log this value → Start | the editor's pin for `temp` pressed; logger and tile added; one undo removes both, redo brings both back running |
| The tile against the board's record | 14 values matched to their store lines and found in the board's own record (Node `simulate` from the seed, from tick 3): last 25.76, min 25.19, max 25.76, mean 25.48, each equal to the record's exact decimals (mean rounded half away from zero); age "just now"; "since start" n 14 |
| Keep awake | idle: 0 requests, no lock, no leave warning, no chip; running: requested and held, chip "Screen kept awake", Web Lock held, `beforeunload` prevented; hidden (released by the "browser") then shown: asked again (2 → 3 requests); the chip lets it sleep (kept `off`), undo keeps it awake again; every logger stopped: released, no lock, no warning, no chip |
| Tile settings | decimals 1 (25.76 → 25.8), window 10 s, mean hidden, label typed: each undone and redone |
| Pins | unpin, undo, redo, undo from the editor's pin |
| Reload | tiles kept equal; they fill again when the port opens |
| Weather station (Arduino-style) | offer "Values in these lines: temp, hum, press" within 12 s; one click: logger `values` (temp,hum,press) running, 3 tiles equal to the newest line (20.4 47.9 1013.5); offer gone |
| Terminal menu over a selection | a logger and 3 tiles; one undo removes them |
| Themes and 390 px | tiles differ in Light and Dark/HC; at 390 px the strip ends at 390 px, the page stays 390 px wide and the tiles scroll |
| Following through a resize | window 95 px lower while following the hose: drawn 281 414 → 296 726 in 1 s, still following; the strip appearing: 304 498 → 319 814, following (before the fix: stuck at ~276 000, following lost) |
| B-LATENCY with four tiles on the fire hose | in a page of its own, as area terminal opens it (lab board, then the hose): the hose alone p50 12.1, p95 18.1 ms; with a watch logger of four captures, no tiles p95 18.5 ms; with its four tiles 430 frames, p50 12.2, p95 18.6, max 21.6 ms (p95 ≤ 20); paints 0.16 ms each (max 0.9); the `seq` tile within one line of the store's end. Earlier runs under the other agent's load gave p95 21.4–26.3 ms with and without tiles alike |
| Area terminal beside it | B-LATENCY 1 line/s max 9.1 ms; at B-RATE p95 18.5 ms |
| Area values | 14 of 14 PASS; with terminal 31 of 31 (151 s); session rows pass |
| Unit tests | values.test.ts 5 tests, tiles.test.ts +1 (window and hidden statistics) |
| Page chunk | the serial monitor's page chunk is 96.9 kB gzip with S5c3 and S5e1's work in progress (12 first-load scripts 247.2 kB with the framework); S5d measures B-JS |

## Other areas run beside it

- `npm run verify` passes (1017 tests pass, 3 skipped; check:repo; static export of 69 routes).
- Areas terminal (16 of 16) and loggers pass. Area **select** fails its row '"Log this value" from the menu
  (right-click selects the word)' in three runs in a row late in this step (the right-click picks the `C` after the
  value, so the editor proposes `v0`), also with this step's view change taken out; earlier runs of select failed
  other rows by turns (the filtered copy, the hidden-lines bar). Not traced: the worktree also held S5e1's work in
  progress; the coordinator should run `UI_ONLY=select` on the merged tree.

## For S5d and S5e2

- **Phone (S5d):** the strip is a sideways-scrolling row (95 px high unfolded at 390 px); fold it by default below
  768 px or keep it, and host Inspector › Tile in the right sheet (`values.selected` decides it, before `lo.draft`).
  The keep-awake chip sits at the status line's right end.
- **Session files and links (S5d/S5e):** the tiles part is `hub.get().tiles` (`{ list, collapsed }`); apply a session's
  tiles with `hub.set('tiles', { list: checkTiles(x) }, label)`. Tiles name their logger (D165), so add the loggers
  first. `awake` is a page setting, not part of a session.
- **Recovery (S5e2):** a logger that resumes after a reload runs again under keep awake and the Web Lock at once (they
  follow the client's `loggers` events).
- **Left for later (backlog):** the tile's unit from the line for "Log this value" (`T1 31.25 C` → `°C`, today the
  unit is set in the editor or Inspector); a sparkline for counter tiles; tiles of a deleted logger stay (D175) and a
  rename while the logger is deleted is not followed; the examples' preset tiles (`DeviceEntry.tiles`) are not seeded
  because their loggers are not seeded either.

## For the coordinator to merge

**modules.md** (page part, after S5c2's line):

- S5c3, values (and `terminalView.ts`'s follow through a resize, D176): `useValues.ts` (the tiles part with undo, pins and their join to a logger's save, the offer and
  "Values in these lines", keep awake, the Web Lock and the leave warning, `window.__serialValues`; D165–D175);
  `tileBoard.ts` (`TileBoard`: values events → `TileStats`, paints at 4 Hz outside React, `view(id)` for the harness);
  `ValuesStrip.tsx` (the strip, the offer, `TilePin`, `AwakeChip`); `TileInspector.tsx` (Inspector › Tile);
  `styles/SerialValues.module.css`; `lib/ui/i18n/serialValues.ts`. lib: `page/values.ts` (`valuesSpec`, `valuesEntry`,
  `pinsFor`, `pinOf`, `renamedTiles`, `hasValuesLogger`, `activeLoggers`, `moved`), `page/tilesCodec.ts`
  (`TILES_CODEC` for `serial.tiles`); `tiles.ts` gains `windowMs`, `hide`, `WINDOWS`, `TILE_STATS`, `windowOf`,
  `countOf`; `undo.ts` gains `UndoHistory.join`; `settings.ts` gains the parts `tiles` and `awake`; test
  `page/values.test.ts`. Harness `ui-values.mjs` (area `values`).

**decisions-build-2.md** rows:

| D165 | **Tiles name their logger (S5c3):** a value tile keeps the logger's name and the column (S5p's `TileSpec`, as session files and links carry it); the strip is the hub part `tiles` (`{ list, collapsed }`) kept under `serial.tiles` through `tilesCodec.ts` and read back with `checkTiles`; a logger renamed in the editor takes its tiles along (derived, not an undo entry of its own, so the rename's undo takes them back the same way) | Chosen 2026-12-09 (S5c3) | Portable setups; area values: reload keeps the tiles |
| D166 | **Pins join their logger's save:** "Log this value" opens its draft with the value's column pinned, and the editor's pins on a new logger are kept in the draft; when the logger is saved its tiles are added and joined to that undo entry (`UndoHistory.join`), so one undo takes back the logger and its tiles; a pin on a saved logger is its own entry | Chosen 2026-12-09 (S5c3) | ux.md "Save starts it; a tile appears in the values strip"; area values: undo removes both, redo brings both |
| D167 | **The strip is drawn outside React:** a `TileBoard` feeds `TileStats.observe` on every `values` event and paints the tiles' parts at most four times a second, only what changed and not while the tab is hidden; each paint relinks tiles to worker keys (an edited logger is a new key) | Chosen 2026-12-09 (S5c3) | D119; 8 tiles paint in 0.20 ms; B-LATENCY p95 19.1 ms on the fire hose |
| D168 | **A tile's window and statistics:** `windowMs` (10 s, 1 min, 10 min, 1 h; the default minute also takes the last 100 values when fewer came, the others only their time) and `hide` (min, max, mean, sparkline); the strip keeps a logger's last 512 values, which the Inspector says | Chosen 2026-12-09 (S5c3) | design.md "Values strip"; S5p's `windowStats` |
| D169 | **A click on a tile opens Inspector › Tile** (its one home), which takes the right pane before the logger editor and the port; "Edit the logger" there opens its logger; opening a logger closes the tile's settings | Chosen 2026-12-09 (S5c3) | design.md "One home per control" (design.md's "selects its logger" is one click further) |
| D170 | **"Values in these lines":** once a second the newest 20 non-empty lines of the open port shown go through `suggestValues`; labelled lines give an offer in the strip unless a values logger of that port already takes those names or "Not now" was chosen for them; one click adds a started CSV `values` logger and a tile per value as one undo entry; the terminal menu offers it for a selection (its newest 200 lines the page holds, unlabelled number lines too) and says so when there are none | Chosen 2026-12-09 (S5c3) | D26; area values: the weather station's lines in one click |
| D171 | **Keep awake is a setting with a chip:** the hub part `awake` (`serial.awake`, on by default); while a logger runs the status line shows "Screen kept awake" (a click lets it sleep, an undo entry) or "Screen may sleep" (a click keeps it awake; also when the browser has no Wake Lock or refused it, the reason in its title); the lock is asked when the tab is visible and asked again when it is shown | Chosen 2026-12-09 (S5c3) | D11 ("a chip on the status line that turns it off"); no forced modes |
| D172 | **"A logger runs" for D11** is a worker logger running, armed or paused, from the client's `loggers` events; while one does, a shared Web Lock `serial-monitor-loggers` is held and `beforeunload` asks before leaving | Chosen 2026-12-09 (S5c3) | An armed logger waits for its start line and needs the tab alive too |
| D173 | **Counter tiles:** "+ Lines/s" in the strip adds a tile of the port shown (by its D130 key) with the lines per second over 2 s and the total; the Inspector switches it to bytes received | Chosen 2026-12-09 (S5c3) | S5p's `RateMeter`; the fire hose's preset tile |
| D174 | **The harness accepts the leave warning** (`ui-lib.mjs` accepts `beforeunload` dialogs, dismisses others), so reloads while loggers run go on as a visitor's "Leave" | Chosen 2026-12-09 (S5c3) | Playwright dismisses dialogs by default, which cancels the navigation |
| D175 | **Deleting a logger leaves its tiles**, which say "No logger named …" until the logger comes back (undo, or one of that name) or the tile is removed | Chosen 2026-12-09 (S5c3) | Keeps a logger's delete one change of one part |
| D176 | **A following view stays at the end through a size change:** the terminal's scroll handler takes a new scroller height first (the browser's scroll for it comes before the ResizeObserver), and for 300 ms after a following view is resized a scroll keeps it following | Chosen 2026-12-09 (S5c3) | The strip appearing on the fire hose stopped the view at ~276 000 lines; after: following, B-LATENCY p95 18.6 ms with four tiles |

**plan.md** row: `S5c3 | Values strip and tiles, Tile Inspector, pins, "Values in these lines", keep awake, Web Lock and leave warning | Done 2026-12-09`
