# Notes from step H1: the headline strip's model

Step H1 of [milestones-3.md](milestones-3.md) (D40–D46, [notes-H0.md](notes-H0.md)). The files and their exports are
in [modules-headline.md](modules-headline.md); this is the API the page steps call.

## The API for H2a, H2b and H2c

- **State.** The page holds one `HeadDoc` (`lib/inl/headline/config.ts`). At start: `keptHeadline()` (memory/prefs.ts)
  gives `{ doc, dropped }`; a session opened gives `parseSession(text).value.headline` (absent: keep the current doc)
  and `dropped`; then `withSources(doc, sourceIds)` drops a reference to a source that did not open. Name every
  dropped path in the status note.
- **Edits.** `const next = editHead(doc, edit)`. When `next !== doc`: `headUndoLabel(edit, t)` is the undo entry's
  words, or null for `collapse` and `meter` (views: no entry). Then `setKeptHeadline(next)` (plain DAC static removes
  the record; the reference is never kept). The session file takes `headline: doc` in `sessionText`'s input; it writes
  nothing for plain DAC static. An INL or DNL limit is refused by `editHead`: edit the Inspector's `limits` instead.
- **Customize… and menus.** `PRESET_IDS`, `presetOf(doc.tiles)` (`'custom'` otherwise) with words
  `inl.head.preset.*`; `FIG_IDS` with `FIGS[fig].dac` / `.adc` ("(not in this source)" when null for the shown
  kind); `unitsOf(fig, kind)` for the unit switch (the first is the row's own); `FIGS[fig].limit` for what Limit… may
  offer (`lohi`, `lo`, `hi`, `mono`; `inspector` opens the Inspector's field; `own` and null: no Limit…);
  `limitText(limit, t)` for its words.
- **Tiles.** `stripView(t, rows, doc, ref?)` with `rows = { kind, tiles, limits, name }`: `tiles` exactly what the rail
  draws for the shown source (DAC: `summaryTiles(...)` plus `missingTile(...)`; ADC: `adcTiles(t, a)`), `limits` =
  `limitsOf(x.edit.stages)`. Each `TileView` gives the label, `big` / `rest` (value) or `DASH` with `reason`, `sub`,
  `state` (`pass`/`fail`/null) and `limit`, `delta`. A tile is a button only when `value !== null`; its target is
  `home` (the row's `data-k`), `folded` says whether More figures must open first.
- **Words.** The strip's chunk imports `lib/ui/i18nRegister/inlHeadView.ts` (English of the sub-lines, reasons,
  limits and differences); the labels, presets, units and undo words are in the first load (`inlHead.ts`). Norwegian
  of both loads with the analyser's other Norwegian words.
- **Volt forms (H2a).** In ResultTiles' `inl`, `dnl` and `offset` rows: `const f = voltForm(valueLsb, line.lsb)`,
  `sub: withVolt(sub, f)`, `data.v: String(f.v)`. Until then a tile in V is "—" ("This row has no value in V").

## What H1 changed beside the folder

- ResultTiles' rows carry the numbers the tiles read: `data-value` on lsb, zero, offset, rms, readings, levels and
  cm, `data-pct` on offset and gain, offset's `data-code`, the verdict's `data-checked`, the pick's `data-code`
  (attributes only; nothing on the page reads differently).
- `logName`, `logColour` and `shownPair` moved to `components/Inl/logLook.ts` (LogsPanel re-exports them), so the
  unit tests build the rail's rows in Node without the panel's CSS.
- The session reader's result gains `dropped` when parts of `headline` were left out.

## Choices made in H1

- A tile's unit that the shown source kind lacks (V or % FS on an ADC log) falls back to the row's own unit; the
  stored unit stays for the next DAC source.
- Δ is written in the shown text's decimals and, for volts, its prefix ("−0.115 mV"); counts without decimals.
- The pick tile's label is "Code 37" from the row's `data-code`; in Customize… and undo words it is "Picked code".
- An ADC log has no verdict row, so its INL/DNL tiles have no colour (BL443); an ADC stepped test's LSB limit is in V
  whatever the input's unit (BL442).

## Measured

B-JS 116.4 kB gzip after H1 (114.6 at V6d): config.ts comes with memory/prefs.ts and the first-load words with
`lib/ui/i18nRegister/inl.ts`, so the model and its words take 1.8 kB of D46's 2.5 kB; view.ts and its words are not
in the first load yet (H2a's strip chunk). `npm test` 1015 pass, `npm run check:repo`, the harness `npm run check`
(goldens unchanged) and `npm run verify` pass.
