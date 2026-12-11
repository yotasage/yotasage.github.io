# Serial monitor: notes from S2b (engine: the terminal view's logic, 2026-12-09)

Framework-free, in `lib/serial/view/`, tested in Node. Rules: D70–D78 below. No DOM code: S5a owns the elements.

## The API S5a uses

- **Rows come from a `RowSource`** (`source.ts`): the read-only part of `LineStore` (`size`, `dropped`, `has`, `text`,
  `time`, `endTime`, `deviceTime`, `flags`, `runs`, `oldestTime`, `findFlag`) plus optional `want(from, to)` and
  `version`. A `LineStore` is one; S4b's page mirror implements it. `has(n)` false = not loaded: placeholder row.
- **`ViewWindow`** (`window.ts`): `sync(lo, hi)` after each batch (rows = line numbers, or a filtered list's running
  index); `frame()` → `{ from, to, first, last, y, spacer, scrollTop, following, newRows }`; set the spacer's height
  and, when `|el.scrollTop − scrollTop| ≥ 1`, `el.scrollTop`. Events: `onScroll(el.scrollTop, isTouchPan)`,
  `wheel(deltaY, deltaMode)` (true → `preventDefault`; only above the cap), `scrollBy`, `scrollToRow(r, align)`,
  `pause()` (selection, find), `follow()` (End, the pill), `frozen` (Space), `resize(viewport, rowHeight, dpr)`
  (font size), `rowAt(y)`. **`FramePacer.frame(added, screenRows, following, dirty)`** per rAF: paint or skip.
- **`Selection`** (`select.ts`): `click(src, line, col, 'char'|'word'|'line')` (detail 1/2/3), `extend` (drag,
  shift-click), `selectAll(src, rows?)`, `key(src, move, pageRows, rows?)`, `drop(store.first)` after each batch,
  `rowRange(n, len)` → `rs`, `re`, `reol`; `version` bumps on change. Columns are UTF-16 offsets (the DOM's).
  `colAtCell`/`cellOf` for an x-based hit test.
- **`buildRows(src, from, to, ctx, models, lineOf?, lo?)`** (`rows.ts`) fills reused `RowModel`s: `kind`
  (text, clear separator, placeholder), `text`, `time`, `dir` (`▸`/`·`), `cls` tokens (`bm gap sent note err cut
  paused marks wide cur clear ph`), `gapMs`, spans (`spanStart/End/Style`), find `match` pairs, selection part, and
  `key` (rewrite the row element only when it changes). `StyleKeys.get(id)` → `{ cls, fg, bg }` (tokens `f0–f15`,
  `g0–g15`, `fbg`, `gfg`, `b d i u k h s m`; CSS text for 256/24-bit colours). One `want()` call per frame for
  missing rows.
- **`copyRange(src, range, opts, rows?)`** (`copy.ts`): `{ text, lines, missing }`; options `time` (a `TimeStyle`
  or `TimeFormatter`), `marks: 'shown'|'hidden'|'escapes'` (needs `attrs: store.styles.attrs`), `eol`, `direction`,
  `clearText`, `gapText` (`SAVE_WORDS` English). Long selections over a mirror: run it in the worker.
  **`TextSave`** (D28): `new TextSave(store, { header: saveHeader(…), rows?, time, … })`, drive with
  `runSliced(save, { onProgress })`, then `new Blob(save.parts)`; `lost` counts lines dropped mid-save.
- **`TimeFormatter`** (`time.ts`): forms `absolute` (`HH:MM:SS.mmm`, `date` option), `relative` (`H:MM:SS.mmm`
  from `start`), `delta` (`+S.mmm` to the previous shown row), `device`; `decimals` 0–6.

## Measured (Node 26, the workstation; the view's tests print them)

| Row | Result |
|---|---|
| `buildRows`, 60 rows with times, find, selection and styles | 51–54 µs per frame |
| Copy of 1 M lines of 80 characters, plain (`textRange`) | 31–33 ms |
| Copy of 1 M lines with relative times | 308–324 ms |
| Save of 1 M lines with absolute times, 8 ms slices | 237–368 ms in 23–36 slices |

## Left for later steps

- S5a: Wrap mode needs rows of varying height; the window assumes a fixed row height (wrap would map lines to
  cell rows by `cellOf` and the view width). The time column's width is the page's (`ch` units by form).
- `LineStore` has no `version`: S5a compares `size`/`dropped` and its own bookmark changes, or S4b's mirror counts.

## For the coordinator to merge

**modules.md** (under `lib/serial/`):
- [view/source.ts](../../lib/serial/view/source.ts) (2 kB): `RowSource`, the read-only subset of `LineStore` the view reads (D70).
- [view/window.ts](../../lib/serial/view/window.ts) (11 kB): `ViewWindow` (capped spacer, follow, drop, wheel, `frame()`), `SPACER_CAP`, `FramePacer` (D71–D73).
- [view/select.ts](../../lib/serial/view/select.ts) (15 kB): `Selection`, `LINE_END`, `wordAt`, `wordEdge`, `graphemeEdge`, `snap`, `cellWidth`, `cellOf`, `colAtCell` (D75).
- [view/copy.ts](../../lib/serial/view/copy.ts) (13 kB): `copyRange`, `markEscapes`, `TextSave`, `saveHeader`, `SAVE_WORDS` (D76, D28).
- [view/rows.ts](../../lib/serial/view/rows.ts) (10 kB): `buildRow(s)`, `RowModel`, `newRow`, `StyleKeys`, `styleKey`, `ROW_*` (D77, D78).
- [view/time.ts](../../lib/serial/view/time.ts) (5 kB): `TimeFormatter`, `TimeStyle`, `civil` (D74).
- Tests: `view/{window,select,copy,rows}.test.ts`.

**decisions.md:**

| D70 | **RowSource:** the view reads the read-only subset of `LineStore` with the same names; `has(n)` false inside the kept range means "not loaded" (a placeholder row and one `want(from, to)` per frame); `version` is optional (LineStore has none: it would need bumps in append, drop, `setFlags` and `setDeviceTime`) | Chosen 2026-12-09 (S2b) | One view over a store in Node and S4b's page mirror |
| D71 | **Capped spacer:** 15 M px; above it scroll positions map proportionally to content (both ends exact), a scroll event within 1 px of the asked position is the browser's echo, any other is a thumb position unless the page marks it a touch pan (moved by its own pixels); wheel steps above the cap are the window's, in their own pixels | Chosen 2026-12-09 (S2b) | Firefox drops elements over about 17.9 M px (research-storage-view §2.2); a scaled wheel step would jump 12 rows at 10 M lines |
| D72 | **Follow and drop:** any move off the end stops following and counts rows arriving after ("N new lines"); a move back to the end resumes; Freeze holds the view; rows dropped at the top shift the offset so the rows in sight stay put; a font size change keeps the top row | Chosen 2026-12-09 (S2b) | ux.md Autoscroll |
| D73 | **Frame pacer:** while following, a frame in which more rows arrived than fit on the screen is skipped unless the previous one was, so at most every second frame paints; any other change paints at once | Chosen 2026-12-09 (S2b) | research-storage-view §2.4: 13 ms median at 4× slow-down |
| D74 | **Time text:** absolute `HH:MM:SS.mmm` (local, optional date), relative `H:MM:SS.mmm` from the session start, delta `+S.mmm` to the previous shown row (empty on the first), device `H:MM:SS.mmm`; truncated as Date's fields; 0–6 decimals (default 3); the zone offset looked up per quarter hour | Chosen 2026-12-09 (S2b) | Checked against Date at 20 000 instants |
| D75 | **Selection:** (line, UTF-16 column) anchor range and focus, units char/word/line; words end at white space, brackets, quotes, `,;=|` and D3 marks, so `31.25`, `-4.5e-3` and `12:34:56` select whole; dropping cuts it (`clipped`) and empties it when wholly gone; on WIDE lines columns snap to graphemes and up/down keep the cell column (East Asian wide and emoji two cells) | Chosen 2026-12-09 (S2b) | ux.md "Log this value" selects a number |
| D76 | **Copy and save:** lines joined by LF or CRLF, optional D74 time and `▸`/`·`; D3 marks shown, hidden, or as the send bar's escapes (`\r \n \t \xHH`, other backslashes doubled); plain copies with one decode per block; a save is slices into Blob parts with a `#` header, lines dropped during it counted as lost | Chosen 2026-12-09 (S2b) | 1 M lines: 33 ms plain, about 0.3 s with times |
| D77 | **Row model:** reused models with typed span arrays and a key per row (the page rewrites a row element only when its key changes); styles as class tokens for the theme's 16 colours and attributes, inline CSS for 256 and 24-bit colours, inverse video swapped in the key | Chosen 2026-12-09 (S2b) | 51–54 µs per 60-row frame |
| D78 | **Find highlights:** the occurrences of the find query in each drawn row from a private copy of the matcher's global regex (zero-length matches skipped, at most 256 per row), painted by the page with the CSS Custom Highlight API; the line find stepped to gets `cur` | Chosen 2026-12-09 (S2b) | D14, D37 |

**plan.md** (after S2):

| S2b | Engine: the terminal view's logic (window and capped spacer, follow, frame pacer, selection, copy and save, row model, find highlights) | **Done** 2026-12-09 ([notes-S2b.md](notes-S2b.md)) |
