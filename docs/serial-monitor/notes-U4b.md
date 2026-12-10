# Notes from U4b: the Guide, and tiles that name their logger (R18, R20's words, BL607)

Step U4b of [feedback-1.md](feedback-1.md) (the owner's R18 and the words of R20; U4a built R20's controls). Decisions
D480–D490, backlog BL614; BL607 closed.

## What was built

- **The Guide tab** (`components/Serial/SerialViews.tsx`, still the lazy part `SerialViewPanel` of U1a, fetched when
  idle with the others): a readable page over the Monitor. A contents list (`serial-guide-toc`, links
  `serial-guide-toc-link` with `data-target`) in a sticky column beside the text; at 700 px and less a "Contents" fold
  (`serial-guide-toc-btn`, 40 px, closed at first, closed again after a jump). A jump scrolls the view to the heading
  and gives it the focus without touching the address (the hash carries settings links, S5d3). The sections
  (`serial-guide-section`, `data-section`), in R18's order: **The first minute** (a CSS sketch of the page and four
  steps with the lab board), **Ports** (connect, settings, reconnect, profiles, BOOTSEL), **Logging** (Log this value,
  Record, New logger, the editor, captures, a logger's port, where files go, the Logs tab and its tabbed reader as U3b
  built it, keep awake and recovery), **Tiles and their loggers** (a CSS sketch logger → pinned column → tile; hover,
  Inspector › Tile, Edit the logger, pins, rename, + Lines/s), **Reading tools** (find, filter, colours, marks, wrap,
  time, freeze, select, macros), **Sessions and links**, **Keys** (the key map's own table, `KEY_TABLE` with the
  serialKeys words, and "Open the key map", `serial-guide-keymap`), **Pausing and signals** (a table of what goes on
  meanwhile for Freeze, a logger's Stop, the port's Pause, Close, DTR off and RTS off: port open, lines shown and kept,
  logged, the device notices; then a line each, from notes-U4a.md, and the Signals section as the toggles' home).
- **Words:** `lib/ui/i18n/serialGuide.ts` + `serialGuideNb.ts` (15.5 kB each), registered by the part through
  `lib/ui/i18nRegister/serialGuide.ts`; in `lib/ui/translations.ts` in place of serialViews. `serialViews.ts`,
  `serialViewsNb.ts` and `i18nRegister/serialViews.ts` are gone (their one line was the placeholder). The words carry a
  small markup read by `rich()`: `{{test-id|Name}}` (a control named as the page labels it, bold, `data-control`),
  `**bold**`, `` `code` ``. The Norwegian names the controls by their Norwegian labels.
- **Styles:** `styles/SerialGuide.module.css` (only `--pl-*` tokens; Light, Dark and High Contrast follow).
- **A tile names its logger and column (R18):** `ValuesStrip.tsx`: a value tile's title is "T1: logger temperature,
  column temp. Its settings in the Inspector" (`serialValues.tileOf`; counters keep `tileTitle`). `TileInspector.tsx`:
  **Comes from** is the first section (`serial-ti-from` with `data-logger`, `data-column`), with **Edit the logger**
  (`serial-ti-logger`); a tile whose logger was deleted says "Logger X (removed), column Y" without the button
  (`serialValues.ins.loggerGone`).
- **BL607 closed:** `useValues.ts`: `select()` no longer closes the logger editor, a draft no longer clears the
  selected tile, and `editLogger` no longer lets go of the tile. The Tile and Logger tabs are open at once; Edit the
  logger selects Logger with Tile one click away; New logger or Log this value with a tile selected keeps the Tile tab.
- **A click on the selected tile** (`ValuesStrip`'s `tileShown`, from SerialTool: Tile is the shown tab and the column
  is open) closes its tab as before when Tile shows, and brings Tile forward when another tab shows.

### Small edits in shared files

- `SerialTool.tsx` (2 lines): `<ValuesStrip … tileShown={shown === 'tile' && L.rightOpen} />` and
  `<SerialViewPanel t={t} view="guide" onKeys={keys.show} />`.
- `scripts/harness/serial/ui.mjs` (2 lines): the import of ui-u4b.mjs; in `AREAS`, `values: also(runValues, u4bValues)`,
  `u4bLoggers` at the end of `loggers`, and the new area `guide: u4bGuide`.
- `scripts/harness/serial/ui-u1a.mjs` (1 line): the kept-tab row looks for the Guide's "The first minute" instead of
  the placeholder's "later step".
- `scripts/harness/serial/ui-phone.mjs` (2 lines): before "Inspector opens the port's settings as a sheet" the row now
  closes the logger editor too (`__serialLoggers.api.closeEditor()`), since after BL607 letting go of the tile no longer
  closes the editor that "Log this value" opened earlier in the area (it showed the Logger tab in Port's place).

## Decisions

| ID | Decision | Status | Why |
|---|---|---|---|
| D480 | **The Guide is one readable page in the Guide tab:** short paragraphs and lists in R18's order (the first minute, ports, logging, tiles and their loggers, reading tools, sessions and links, keys, pausing and signals), in the page's own words, facts from howto.md and the step notes as built; at most 68 characters a line | Chosen 2026-12-10 (U4b) | R18; ux.md "Words" |
| D481 | **The Guide stays the lazy part `SerialViewPanel` (SerialViews.tsx)** with its words and styles in its chunk; nothing of it is in the first load | Chosen 2026-12-10 (U4b) | B-JS ≤ 120 kB; D355 |
| D482 | **Its words are files of its own, serialGuide.ts and serialGuideNb.ts, registered by the part** (D332, D236); the placeholder's serialViews words are removed | Chosen 2026-12-10 (U4b) | The brief; a long text out of the first load |
| D483 | **The contents list is a sticky column beside the text; at 700 px and less a "Contents" fold (40 px, closed at first, closed after a jump).** A jump scrolls the view and focuses the heading without changing the address | Chosen 2026-12-10 (U4b) | The hash is the settings link's (S5d3), so `#section` must not reach it; a jump that keeps the focus behind is lost for keyboard users |
| D484 | **Controls are named in bold as the page labels them, not as links that switch to the Monitor.** The words mark each one `{{test-id|Name}}`, so the harness checks that every named control exists | Chosen 2026-12-10 (U4b) | The brief left links optional. Many controls exist only in some states (a port open, a tile selected, a logger open), and a link that sometimes does nothing is worse than a name; the Monitor is one click away. BL614 |
| D485 | **A tile names its logger and column on hover (its title) and first in Inspector › Tile (Comes from), with Edit the logger;** a deleted logger's tile says "(removed)" without the button | Chosen 2026-12-10 (U4b) | R18 "it is not clear how a tile is tied to its logger" |
| D486 | **BL607: the Tile and Logger tabs are open at once.** Selecting a tile never closes the logger editor, an opened editor never lets go of the tile; each opening only selects its own tab (D381) | Chosen 2026-12-10 (U4b) | R16 "the others stay one click away"; Edit the logger keeps the tile one click away |
| D487 | **A click on the selected tile closes its tab only while Tile is the shown tab; otherwise it brings Tile forward** | Chosen 2026-12-10 (U4b) | With both tabs open, a click on a tile whose settings are behind the Logger tab means "show it", not "close it" |
| D488 | **Two small sketches in CSS (where things are; logger → pinned column → tile) and the pausing table; no images.** Each sketch is `role="img"` with its words as the label | Chosen 2026-12-10 (U4b) | R18 "small inline illustrations only where they help"; self-hosted, theme-following |
| D489 | **"Pausing and signals" is a table of what goes on meanwhile** (port stays open, lines shown and kept, logged, the device notices: Yes, No, It may) for Freeze, a logger's Stop, the port's Pause, Close, DTR off and RTS off, then a line each and the Signals section as the toggles' home | Chosen 2026-12-10 (U4b) | R20: tell them apart at a glance; the words carry the meaning, the colours only help |
| D490 | **The Keys section shows the key map's own table** (KEY_TABLE and the serialKeys words, loaded with the Guide) **with "Open the key map"** | Chosen 2026-12-10 (U4b) | One table for both places, so a key added to the map is in the Guide too |

## Backlog

- **BL614** (Serial monitor): "Show me" links from the Guide: a named control switches to the Monitor and opens or
  focuses it, where it exists in the present state (else says what to open first). Source: U4b, D484.
- **BL607** is done (D486): move its row from docs/backlog/other.md to docs/backlog/done.md.

## Results

- `npm run ui` with `UI_ONLY=guide,values,loggers,phone,keys,bjs` (Edge headless, next start on 3050, U3b's work in
  progress in the same tree): **122 of 122 PASS** (`.local/u4b-ui3.log`); after the last change (a jump scrolls only the
  Guide's view, D483) areas guide, keys and bjs again: **29 of 29 PASS** (`.local/u4b-ui4.log`). U4b's own rows: 7 in
  guide, 4 in values, 1 in loggers, and U1a's kept-tab row in keys.
- **B-JS 119.8 kB** (≤ 120). U4b's share, measured by a build of the same tree with U4b's first-load edits taken out
  (ValuesStrip, useValues, serialValues words, SerialTool's two props): 119.7 kB, so U4b adds about 0.1 kB. An earlier
  run of the tree measured 120.4 kB while U3b's work was mid-way; it fell to 119.8 with U3b's later edits.
- The Guide's part: the words 15.5 kB raw per language; nothing of it in the first load.
- `npm run verify` passes (typecheck both configs, 1090 of 1093 unit tests pass, 3 skipped, check:repo with EN/NB
  parity, build:export with 69 HTML routes), with U3b's work in progress in the tree.
- One flaky timing row seen once: values' B-LATENCY with four tiles at p95 20.3 ms (limit 20) in the second run; 17.7 ms
  in the final run.
- Shots in `.local/serial-shots/`: `u4b-guide-1440.png` (1440 px viewport, its left 1000 px), `u4b-guide-390-light.png`,
  `-dark.png`, `-hc.png` and `-hc-signals.png` (the pausing table; the harness scrolls the page itself for that shot).
- Not done: links from the Guide to the controls (BL614, D484).

## For the coordinator to merge

- **decisions-build-4.md:** the rows D480–D490 above, after U4a's D440–D449 (and U3b's D460–D469 if in).
- **docs/backlog/other.md → done.md:** BL607's row, with "Done 2026-12-10 (U4b, D486)". **BL614** as above in
  other.md; the serial monitor's next free id becomes BL615.
- **plan.md, U4's row:** append "U4b **Done** 2026-12-10: the Guide tab (the first minute, ports, logging, tiles and
  their loggers, reading tools, sessions and links, keys, pausing and signals) in English and Norwegian, a part loaded
  on first use, with a contents list that folds at phone width; each tile names its logger and column on hover and in
  Inspector › Tile with Edit the logger; the Tile and Logger tabs open at once (BL607); D480–D490,
  [notes-U4b.md](notes-U4b.md). **U4 done.**" With U3b's row done too: **U1–U4 done.**
- **modules-page.md**, a section after "DTR, RTS and Pause on the port rows (U4a)":
  "## The Guide and the tiles' loggers (U4b)
  - `SerialViews.tsx` (lazy part `SerialViewPanel`: the Guide, `GUIDE` sections, `rich` markup, `ShellSketch`,
    `TileSketch`, `SignalsTable`, `KeyTable`; prop `onKeys`; test ids `serial-guide-toc`, `-toc-btn`, `-toc-link`,
    `-section`, `-signals`, `-keys`, `-keymap`, `-fig-shell`, `-fig-tile`; D480–D490). Words `serialGuide.ts` +
    `serialGuideNb.ts` (`lib/ui/i18nRegister/serialGuide.ts`; serialViews words removed). Styles
    `SerialGuide.module.css`.
  - `ValuesStrip.tsx`: a value tile's title `serialValues.tileOf`, prop `tileShown` (D487). `TileInspector.tsx`: Comes
    from first (`serial-ti-from`), `serialValues.ins.loggerGone`. `useValues.ts`: `select` and `editLogger` leave the
    other tab open (BL607, D486).
  - Harness `ui-u4b.mjs` (`u4bGuide` in area guide, `u4bValues` in values, `u4bLoggers` in loggers)."
  In the U1a section, replace "`SerialViews.tsx` (default `SerialViewPanel`, the Logs and Guide views, … words
  `serialViews.ts` + `serialViewsNb.ts`, `lib/ui/i18nRegister/serialViews.ts`; D355)" with "`SerialViews.tsx` (the
  Guide since U4b)".
- **design.md:** in "One home per control", the Values tile row's shortcut cell: "pin on a capture in the logger editor;
  the tile's title names its logger and column (U4b)"; and a line under the table: "The Guide tab names each control
  by its label and place; it is no home of any control (D484)." The Values strip paragraph: replace "A click on a tile
  selects its logger." with "A click on a tile opens Inspector › Tile, which names its logger and column with Edit the
  logger; the Tile and Logger tabs can be open at once (D485–D487)."
- **ux.md**, "Words": add "The Guide (U4b) uses the same words as the controls, names each control as it is labelled,
  and explains a term the first time (DTR, RTS)."
- **howto.md:** in "The first minute"'s last paragraph replace "the **Guide** comes in a later step." with "the
  **Guide** tab explains the page section by section, in English and Norwegian." In "Values strip" add after "Click a
  tile for its settings": "(its logger and column come first, with **Edit the logger**; the Tile tab stays open beside
  the logger's)". Under "Connecting a real port" after the DTR line: "The Guide's **Pausing and signals** tells Freeze,
  a logger's Stop, the port's Pause, Close, DTR and RTS apart."
