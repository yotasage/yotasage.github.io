# Serial monitor: notes from S5p (logic for the page steps, 2026-12-09)

The pure logic S5b, S5c, S5d and S5e need, written and tested in Node beside S5a1, in `lib/serial/page/` (framework-free,
every module with its tests). Decisions D100–D109 below.

## What is there and who uses it

| Module | For | What it gives |
|---|---|---|
| `escapes.ts` | S5b send bar, macros, S5c copy "as escapes" | `encodeSend(text, escapes, lineEnd)` → bytes or `{ code, at, end }` of the first bad escape (mark it in the field); `escapeBytes(bytes)` and `escapeText(line)` back to text that sends the same bytes; `defaultSendEnd(detected, profileEnd, vendorId)` (the mirror's `counters.lineEnd`) |
| `keys.ts` | S5b "Type in terminal" | `keyBytes(KeyboardEvent, { enter, backspace, appCursor })` → bytes or null (null: let the page or browser have the key) |
| `history.ts` | S5b | `SendHistory` (add, search for Ctrl+R, withPrefix), `HistoryWalk` (Up/Down from a draft, optional prefix walk), `historyFor(map, key)`, `readHistories`/`writeHistories` for `serial.history` |
| `macros.ts` | S5b | `Macro`, `checkMacro(s)`, `macroFromPreset`, `read/writeMacroSets` for `serial.macros` (per profile id or `device:<id>`), `fKey(e)`, `keyMap`, `assignKey` (returns the macro that lost the key, for the undo label), `keyConflicts`, `freeKey`, `KEY_NOTES` (F-keys the browser may take), `macroBytes`, `connectCommands(list, end)` → `{ texts, bad, raw }` for `SourceSpec.connectCommands`, `RepeatSchedule` |
| `colorRules.ts` | S5b | `ColorRule`, `SUGGESTIONS`, `ruleFromPreset`, `themeColour`, `ruleError`, `check/read/writeRules` for `serial.colours`, `ColorRuleSet(rules, theme).apply(text, rowModel, out)` → `RuleSpans` (spans with `fg`/`bg` = 1 + index in `set.colours`), `paused` and `errors` |
| `tiles.ts` | S5c values strip, Inspector | `TileSpec` (value or counter), `tileFromPreset`, `tilesForCapture` (the editor's pins), `checkTiles`, `formatValue`, `siDefault`, `ageParts`, `windowStats`, `TileStats` (feed on every `values` event), `tileView(spec, track, stats, now, comma)`, `sparkPath`, `RateMeter` |
| `loggerCheck.ts` | S5e, S5d | `checkLoggerSpec(x)` → the spec rebuilt from known fields, or `{ code, detail }` |
| `session.ts` | S5e | `Session`, `writeSession`, `readSession(text)` → `{ session, problems }` or `{ error }`, `sessionFileName`, `checkParts` (shared with link.ts), `DEVICE_IDS` |
| `link.ts` | S5d | `encodeLink(setup)` → `{ value }` or `{ error: 'too-long', length }`, `withLink(hash, value)`, `linkValue(hash)`, `decodeLink(hash)` → `{ setup, problems }` or `{ error }`, `linkSummary(setup)`, `linkProfileOf(profile)` |
| `undo.ts` | S5b–S5e | `UndoHistory` (push with a join key, undo, redo, seal, labels, subscribe), `attachHub(history, settingsHub)` |

## Measured (Node 26 on the workstation, with S5a1's builds running beside)

| Row | Result | Budget |
|---|---|---|
| Colour rules: 6 rules (the three suggestions, a line rule, a number rule with many matches, the lab board's rule) over 60 rows of lab-board, boot-log and long lines with two ANSI runs each, 400 frames | median 70–183 µs, p95 135–408 µs a frame (three runs) | ≤ 1 ms a frame |
| The lab board example's link (logger, colour rule, tile, the console's three macros, a filter) | 577 characters | ≤ 8000 |
| Unit tests | 35 tests in 6 files; `npm test` 970 tests, 967 pass, 3 skipped, 0 fail | all pass |

Checks against independent answers: escapes round-trip 3000 random byte strings (invalid UTF-8, surrogates, overlongs,
BOM, C1) and 2000 random strings against TextEncoder; colour rules against a per-character brute force on 4000 lines
(each with and without ANSI runs) under 400 random rule sets and orders; decimal rounding against BigInt arithmetic on 5000 numbers; window and
running statistics against plain sums; the session round trip of every example's setup and a damaged file with twelve
kinds of damage; link round trips (compressed and plain), an inflate bomb, a too-long setup, corrupt and newer links.

## For the page steps

- **S5b, colour rules:** build one `ColorRuleSet` when the rules or the theme change; per drawn row call `apply(row.text,
  row, out)` and draw `out`'s spans instead of the row's own: class from `spanStyle` as before, plus an inline colour
  `set.colours[fg - 1]` / `set.colours[bg - 1]` when non-zero. Cache by the row's `key` if needed (not needed for the
  budget). A rule in `set.paused` took over 20 ms on one line and is off until the set is rebuilt: show it in the
  editor. Try a new rule's regex in the D45 throwaway worker before saving it, as the logger editor does.
- **S5b, repeats:** the worker has no repeat command yet. Running repeats there (a page timer is throttled to ≥ 1 s in a
  background tab) needs a small addition to `lib/serial/worker/` (S4b's files): a `repeat { id, source, bytes, every,
  count }` / `stopRepeat { id }` command that runs a `RepeatSchedule` on the worker's clock and posts the count for the
  button. Not done here (engine files are not this step's).
- **S5b, commands on connect:** `SourceSpec.connectCommands` is `string[]` and the worker encodes each as UTF-8
  (`worker/sources.ts:156`), so a macro whose bytes are not UTF-8 (`\xFF`) cannot ride; `connectCommands()` lists those in
  `raw` and the editor should say so. A small change in S4b's files would lift it: accept `(string | Uint8Array)[]`
  and pass bytes through. Bad escapes are in `bad`. The profile's own `connectCommands` (D57) and the flagged macros are
  both sent; decide in S5b whether the profile's list is shown as macros.
- **S5b, keys:** `keyBytes` returns null for F1–F12 (macros, `fKey`), Ctrl+Shift+C/V (copy, paste) and Meta. Escape
  sends 0x1B, so "Type in terminal" needs its own way out for keyboard users (the toggle's key, or Ctrl+] as telnet).
- **S5c, tiles:** call `stats.observe(track)` for each tile on every `values` event (a ring holds 512, so more than 512
  records between two calls are partly missed by the "since start" figures; the fire hose's watch gives about 250 a
  frame). `tileView` takes the line clock's now (the times in `ValueTrack`). The minus sign is U+2212; pass `comma` for
  Norwegian. `ageParts` gives `{ n, unit }` for the words ("2 s ago").
- **S5e and S5d:** before loggers from a session file or a link run, show what came (`problems`, `linkSummary`: loggers
  that start by themselves, texts sent on connect, repeating macros) and try their regexes in the D45 trial worker.
  A session's `view` is read with S5a1's `parseView`; sources reopen ports by profile id through D27's path.
- **Words needed** (S5d, `lib/ui/i18n/serial*.ts`): escape error codes, `KEY_NOTES`, `ProblemCode` and session parts,
  `LinkError`, age units.
- **New `localStorage` keys:** `serial.history`, `serial.macros`, `serial.colours` (the storage manager lists `serial.`).

## For the coordinator to merge

**modules.md** (a section "Logic for the page (S5p)" under `lib/serial/`):

- `lib/serial/page/escapes.ts`: send-bar escapes, text ↔ bytes with the error's place, default send line end (D100).
- `lib/serial/page/keys.ts`: "Type in terminal" key → bytes (D101).
- `lib/serial/page/history.ts`: send history per port, walks, Ctrl+R search, kept form `serial.history` (D102).
- `lib/serial/page/macros.ts`: macros, F-keys, commands on connect, repeat schedule, kept form `serial.macros` (D103).
- `lib/serial/page/colorRules.ts`: colour rules, suggestions, themes, applied to a row's spans, kept form `serial.colours` (D104).
- `lib/serial/page/tiles.ts`: values-strip tiles, exact decimal and SI formatting, window and running statistics, sparkline, rate (D105).
- `lib/serial/page/loggerCheck.ts`: a logger spec from outside, checked and rebuilt (D106).
- `lib/serial/page/session.ts`: the session file `.serial.json`, its checked reader (D107).
- `lib/serial/page/link.ts`: settings in a link `#cfg=…` (D108).
- `lib/serial/page/undo.ts`: the undo history and the settings hub's plug (D109).

**decisions-build.md** rows:

| D100 | **Send escapes (S5p):** `\r \n \t \\ \0 \e`, `\xHH` as one raw byte (`\xFF` sends 0xFF), `\uHHHH` and `\u{H…}` as UTF-8 (a pair of `\u` surrogates joined); any other `\` is an error with its place and nothing is sent; literal text is UTF-8, a lone surrogate U+FFFD. Bytes back to text escape every byte that is not valid UTF-8 as `\xHH` and hidden characters (controls, format, separators, private use, unassigned) as `\u`, so text → bytes → text is exact. No `$` hex forms (ux.md does not ask) | Chosen 2026-12-09 (S5p) | An unknown escape passed through would send something other than what the visitor meant; tested on 5000 random inputs |
| D101 | **Type in terminal keys (S5p):** printable keys as UTF-8, Alt as an ESC prefix, Ctrl+letter and xterm's Ctrl+symbols as C0 codes, Ctrl+Alt as AltGr (the character typed), Enter as the chosen end (CR by default), Backspace DEL (BS by option, Ctrl swaps), xterm cursor, Home/End and `~` keys with modifier parameters, application cursor mode by option; F1–F12, Ctrl+Shift+C/V and Meta are not sent | Chosen 2026-12-09 (S5p) | PuTTY's and xterm's defaults, which device shells (MicroPython, Zephyr) read; a Norwegian `@` is AltGr+2 |
| D102 | **Send history (S5p):** per port key (profile id or `device:<id>`), 200 entries, a repeat moves to the newest, '' and texts over 4096 characters not kept; a walk keeps the draft and gives it back past the newest, a prefix walk shows only entries starting with the draft, an entry equal to the draft is skipped; Ctrl+R finds a part, case folded; `serial.history` keeps the 64 ports used last; never in a session file or link | Chosen 2026-12-09 (S5p) | Shells' habits (bash, fish); what was typed can be a password |
| D103 | **Macros (S5p):** id, name, text, escapes, own line end or the profile's, one F-key (giving it takes it from the macro that had it), repeat every N ms (≥ 10) N times or until stopped, send on connect; kept per profile in `serial.macros`. A repeat keeps its grid (start + k·every) and skips sends more than one interval late (counted, not sent, not counted against N): never a burst. Commands on connect go as text (the protocol's `string[]`), so a macro with non-UTF-8 bytes is left out and named | Chosen 2026-12-09 (S5p) | A woken tab must not fire a backlog of pings at a device |
| D104 | **Colour rules (S5p):** plain or regex (no `u`, as D37), line or matches, text or background, first in the list wins where two overlap; the rule's colour replaces the device's for its target and keeps bold and the rest; light-set swatch slots drawn as the theme's slot; suggestions (error/fail, warn, ok/pass) off until added; an example's rule colours the whole line; a rule whose one exec on one line passes 20 ms is turned off and named | Chosen 2026-12-09 (S5p) | Measured: 6 rules over 60 rows 70–183 µs median a frame (budget 1 ms); checked against a per-character brute force |
| D105 | **Tile numbers (S5p):** formatted from the decimal text (the captured text, or the double's shortest form), rounding half away from zero on the written digits, SI prefixes by moving the point; automatic decimals keep the text's own, with SI at most 4 significant digits and never finer than written; SI on by default for SI units (not `C`, `°C`, `%`); minus U+2212, decimal comma for Norwegian. Window: the last minute or the last 100 values when fewer came; since start kept by the tile; stale past 3 × the median of the last 64 intervals; counter rates over the last second | Chosen 2026-12-09 (S5p) | A captured 31.20 must not show as 31.2 or 31.199999; checked against BigInt rounding |
| D106 | **A logger spec from outside (S5p):** rebuilt from the known fields only, each bounded (names 64, patterns 1024, 32 steps, 64 columns, sizes from 1 kB), regexes compiled with the engine's checks; a field out of bounds is left out, a bad shape or regex leaves the logger out with its reason | Chosen 2026-12-09 (S5p) | A file or link must not reach the worker with fields the engine never checks; D45's trial still runs before it starts |
| D107 | **The session file (S5p):** `{ format: 'serial-monitor-session', v: 1, saved, sources, profiles, loggers (spec and on), macros, colours, tiles, filters, view }`; each part and entry checked on its own, the bad ones left out and named (part, index, name, code); refused only when not JSON, not a session or over 8 MB; a later version is read as far as it goes with a note; no received data and no send history; ports by profile id | Chosen 2026-12-09 (S5p) | One bad rule must not cost the visitor the rest of a setup |
| D108 | **Settings in a link (S5p):** `#cfg=1z<base64url of deflate-raw JSON>` (CompressionStream, no library; `1j` plain when shorter or not available), short keys, at most 8000 characters with "too long" and the length, inflated at most 256 kB, read with the session's checks; holds an example or a profile (with its device IDs or for any port), loggers, colour rules, macros, tiles, filters; `linkSummary` lists what would start or be sent before anything runs | Chosen 2026-12-09 (S5p) | The lab board's setup with three macros is 577 characters; links pasted into chat stay whole |
| D109 | **Undo (S5p):** entries are a label and two closures that set the state before and after; a change with the same key within 1 s of the last joins it (undo goes to the state before the first), an undo, redo or `seal()` (blur, Enter) ends the joining; 200 entries; changes made while an entry is undone or redone are not recorded; the settings hub plugs in by its `onCommit` and `restore`, keyed by part and changed fields | Chosen 2026-12-09 (S5p) | A font stepped five times is one Ctrl+Z, as in the plotter |

**plan.md** row: `S5p | Logic for the page steps (send escapes, keys, history, macros, colour rules, tiles, session file, link, undo) | Done 2026-12-09`

## Files of this step

`lib/serial/page/{escapes,keys,history,macros,colorRules,tiles,loggerCheck,session,link,undo}.ts`,
`lib/serial/page/{escapes,history,colorRules,tiles,session,link}.test.ts`, `docs/serial-monitor/notes-S5p.md`.
