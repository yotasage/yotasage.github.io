# INL & DNL analyser: module map, the headline strip (phase 6)

Part of [modules.md](modules.md). The model of step H1 ([milestones-3.md](milestones-3.md), D40–D46,
[notes-H0.md](notes-H0.md)); H2a–H2c add the page's lines here. API for the page steps: [notes-H1.md](notes-H1.md).

## lib/inl/headline/ (framework-free)

- [config.ts](../../lib/inl/headline/config.ts) (first load, D46): `FIG_IDS` (23), `FigId`, `FIGS` (per figure: the
  rail row's key on a DAC source and on an ADC log, the units on each with the row's own first, `LimitKind`
  `inspector`/`own`/`mono`/`lohi`/`lo`/`hi`, whether a Δ applies), `unitsOf(fig, kind?)`, `isFig`; `HeadTile`
  (`fig`, `unit?` only when not the row's own, `limit?`), `HeadLimit` (`{ lo?, hi?, unit }` kept in the unit typed, or
  `{ mono: true }`), `HeadDoc` (`v: 1`, `tiles`, `collapsed?`, `meter?`, `reference?`), `HEAD_LIMITS` (32 tiles, a
  160-character reference, 8 kB kept), `INL_HEADLINE_KEY`; `PRESET_IDS`, `PRESETS` (D41), `DEFAULT_HEAD` (DAC
  static), `presetOf(tiles)` (limits do not count), `plainHead(doc)`; `HeadEdit` (add, remove, move, unit, preset,
  limit, reference, collapse, meter), `editHead(doc, edit)` (the same object when nothing changes or the edit is
  refused: an INL/DNL limit, a unit or bound the figure has not, lo > hi, a bad reference), `headUndoLabel(edit, t)`
  (null for collapse and meter, views), `limitText(limit, t)`, `goodLimit`; the stored forms: `sanitize(v, path)`
  (bad parts dropped and named by path; no object or not v 1: null), `headKeptText` / `parseHeadKept` (`remove` for a
  damaged record; the reference never kept), `headlineJson` (undefined for plain DAC static) / `readHeadline`,
  `withSources(doc, ids)` (a reference to a source that did not open dropped and named).
- [edit.ts](../../lib/inl/headline/edit.ts) (K13a, BL499, out of config.ts): `editHead`, `headUndoLabel`, `figOf`, `shownTiles`; used by HeadlineStrip.tsx and headline/view.ts, off the first load.
- [headSession.ts](../../lib/inl/headline/headSession.ts) (K12, BL883, out of config.ts): `headlineJson`, `readHeadline`, `withSources`.
- [view.ts](../../lib/inl/headline/view.ts) (the strip's chunk): `HeadRows` (`kind`, the shown source's rail tiles,
  the Inspector's `limits`, `name`), `TileView` (label, `home` row key, `folded`, `find` `value`/`sub` with `part`,
  `value` exactly the row's, `big` + `rest`, `sub` in words, `reason` for "—", `number` from `data-value` /
  `data-pct` / `data-v`, `state` pass/fail, `limit` words, `delta` words and `deltaValue`), `tileView(t, rows, tile,
  ref?)`, `stripView(t, rows, doc, ref?)`, `splitValue`, `partOf(sub, unit)`, `DASH`; H3: `limitEdge(x, lo, hi, shown)`,
  the comparison ("0.4771 > 0.477") when the value as shown and the limit's text read the other way than the verdict,
  put in `limitShort` (`inl.head.limEdge`) and `limit` (`inl.head.limitEdge`). INL/DNL take their colour from
  the verdict row's `data-inl-fails`/`data-dnl-fails`; the verdict tile its own `data-state`; Δ of magnitudes for
  max |INL| and |DNL|, in the shown text's decimals and prefix.
- [volt.ts](../../lib/inl/headline/volt.ts): `voltForm(lsb, lsbV)` → `{ text, v }` and `withVolt(sub, form)`: the
  volt forms H2a puts on the DAC rows `inl`, `dnl`, `offset` (sub-line part after " · ", and `data-v`).
- Tests: `config.test.ts` (presets and `presetOf`, every edit one undo label in EN and NB, no-change edits, limits in
  words, `sanitize` naming dropped parts, the kept record through prefs.ts on a stand-in `localStorage`, the session
  field: older files byte for byte, round trips, bad parts named), `view.test.ts` (on the owner-like pair, A, B and the
  sine, ramp and stepped ADC tests built with ResultTiles' `summaryTiles` + `missingTile` and adcView's `adcTiles`:
  every figure's value equals its row's or is "—" with a reason in EN and NB, 16/15/15/10/9/8 computed (H1b: the stepped
  test's gain error; a histogram's gain row gives its own reason); folded homes
  and the pick; % FS and V parts; the presets on every source; each limit flips exactly at its value; INL/DNL agree
  with the verdict; Δ equals the rows' `data-value` difference).

## The page (H2a)

- [HeadlineSlot.tsx](../../components/Inl/HeadlineSlot.tsx) (first load): the part `head` (`part('head', …)` of
  lazyPart.tsx) and `prefetchHead()` (InlTool's mount effect; not with `?inlSlowParts`); `useHeadDoc()` → `{ doc, edit }`
  (`keptHeadline` once, `editHead` then `setKeptHeadline` on each change; no undo entry yet: H2b wires `headUndoLabel`
  into the session's undo); `HeadToggle` (`inl-headline-toggle`, `aria-pressed` while shown; `collapse` edit);
  `HeadlineSlot` (InlTool's stage, first child on every tab): nothing when collapsed, else the strip with the shown
  source's rows (`dacRailTiles` of ResultsRail.tsx with the pick, or `adcTiles`; the Inspector's `limitsOf`), or a
  placeholder `inl-headline-slot` of the strip's height (PartLoading `head` inside) until the chunk and a result are
  there.
- [HeadlineStrip.tsx](../../components/Inl/HeadlineStrip.tsx) (the chunk; imports view.ts and
  `i18nRegister/inlHeadView.ts`): `HeadInput` (`kind`, `id`, `name`, `tiles`, `limits`); the strip `inl-headline`
  (`role=region` named `inl.head.region`, `data-preset` of the shown tiles, `data-source`, `data-kind`, `data-phone`,
  `data-more` start/end), its row (sideways scroll, measured by a ResizeObserver), tiles `inl-head-tile` (`data-fig`;
  buttons with `data-home`, `data-folded`, `data-unit`, `data-state`; "—" tiles are divs with `data-dash` and
  `inl-head-why`), values `inl-head-value`, the hint `inl-headline-more`. `openRow(view)`: the shown group
  (`[data-testid=inl-rail] section[data-shown]`), More figures opened when `folded`, the row scrolled into its own
  scrolling panel (never the page), `data-flash` on it alone for 1.6 s, focus on its `inl-rail-go` (else the row).
- K13b (BL446, BL447): HeadlineStrip.tsx `inl-head-row` (`role=toolbar`, `inl.head.tiles`, roving tabindex: ← → Home
  End, one Tab stop) and `inl-head-preset` under Customize… shown only while every tile fits (`presetFits`,
  `.row[data-measure]`, a probe); [lib/inl/headline/roving.ts](../../lib/inl/headline/roving.ts) (`rovingIndex`,
  `presetFits`), test roving.test.ts.
- view.ts `shownTiles(doc, kind)`: DAC static as it comes shows ADC static on an ADC log.
- [styles/InlHeadline.module.css](../../styles/InlHeadline.module.css): the strip and placeholder (76 px, 73 with
  `data-phone`), tiles, fade and hint; the row's flash is `.row[data-flash]` in InlResults.module.css.
- ResultTiles.tsx: the `inl`, `dnl` and `offset` rows end their sub-line with the volt form (`voltForm`, `withVolt`)
  and carry `data-v`; the report's summary shows it too. InlShell.module.css clamps the status note to two lines on a
  phone (`.noteText`, `data-more` while "Details" is open).

## The page (H2b)

- [headState.ts](../../components/Inl/headState.ts) (first load): the views outside undo (`HeadFlags` collapsed and
  meter: `setHeadFlags`, `useHeadFlags`), `headTiles(doc)` (the doc without its views), `headOf(head, flags)` (the
  whole doc that is kept and written to a session file).
- useInlSession.ts: `InlEditState.head` holds the tiles, units, limits, reference and `chosen` (each change one undo
  entry; a change of only it or the looks analyses nothing again); `setBaseHead(doc)` puts the kept strip in the edit
  when the page opens (no entry); Close all and `setBase` keep it. session.ts's `sessionText` leaves `head` out of
  the file's `edit` (the file has the whole doc once, in `headline`); `sessionHead(s, ids)` gives the file's tiles,
  views and what `withSources` dropped. useSessionFile.ts applies it with the file's edits (one undo entry; a file
  without one keeps the page's) and names every dropped part in its message (`inl.head.droppedFile`); exportRun.ts
  and useInlMemory.ts write `headline: headOf(edit.head)`.
- HeadlineSlot.tsx: `useHeadDoc(x, note)` → the doc (kept record read once into `setBaseHead` and the flags, dropped
  parts named once through `note`, the toolbar's message; each change kept); `HeadToggle` sets the flag; `HEAD` is
  exported for the rail's pins.
- HeadlineStrip.tsx (chunk `head`): `headEdit(x, t, edit, kind)` (collapse and meter set the flags; a preset or the
  reference edits the strip itself, anything else the strip shown on `kind`; `editHead`, then one `commitWith` labelled
  `headUndoLabel`); `Pin` (`inl-pin-<fig>`, `aria-pressed` while the figure is on the strip shown for the kind; the
  rail draws it once the chunk is there: ResultsRail.tsx `usePart(HEAD, false)`, open groups only, every row whose key
  `figOf` maps); tiles in a `.cell` with their ⋮ (`inl-head-menu`, `data-fig`, also the cell's context menu), the
  verdict word (`inl-head-verdict`, Pass or Fail) before the limit in the sub-line (`inl-head-sub`), and Customize…
  (`inl-head-customize`, `data-preset` auto/dac/adc/production/custom, its name says the preset) at the strip's end,
  outside the row that scrolls; both open the part `headEdit`.
- [HeadlineEdit.tsx](../../components/Inl/HeadlineEdit.tsx) (part `headEdit`): `Pop` (fixed under its anchor, portalled K8: its popups are portalled into the nearest `main`.
  into the studio shell for the theme's tokens, Escape and a press outside close it, Tab kept inside a dialog, arrows
  in a menu); Customize… (`inl-head-cz`: radios `inl-head-preset-auto|dac|adc|production|custom`, the list
  `inl-head-cz-list` of `li[data-fig]` with `data-on` for the strip's own, `inl-head-cz-tick`, `-drag` (pointer drag
  and ArrowUp/Down), `-up`, `-down`, `-unit`; `inl-head-reset`); the tile menu (`inl-head-menu-list`, items
  `inl-head-menu-unit-<u>`, `-left`, `-right`, `-remove`, `-limit`, `-customize`); Limit… (`inl-head-limit`, fields
  `inl-head-limit-lo|hi|mono`, `-set`, `-clear`, `-cancel`; INL and DNL commit the Inspector's `stages.limits` with
  its own undo words).
- config.ts (H2b): `chosen` (DAC static chosen or reached by an edit shows as it is on an ADC log), `autoHead`
  (By source), `shownTiles` (moved from view.ts, which re-exports it), `figOf(kind, rowKey)`, the preset `auto`.
- Styles: the cell, ⋮, Customize…, verdict colours (`color-mix` of good/bad with ink, ≥ 4.5:1 in every theme) and the
  pin in InlHeadline.module.css; the editors in [InlHeadEdit.module.css](../../styles/InlHeadEdit.module.css).

## The page (H2c)

- HeadlineSlot.tsx: `HeadlineSlotProps` gains `sources`, `adcAll` and `note` (InlTool's `headNote`, the toolbar's
  message); the strip gets every prop and `railOf` (`RAIL`: `dacRailTiles`, `adcTiles`, handed over so the chunk imports
  no first-load module: an import of ResultsRail from the chunk cost 0.3 kB of B-JS by splitting its scope-hoisted
  module out).
- HeadlineStrip.tsx: `RefSource`, `refsOf` (the other sources of the shown kind: DAC sources by short name, "B0" or
  "A0 − B0"; ADC logs with a result), `refRows` (the reference's rows exactly as its rail group draws them, no pick),
  `stripView(t, rows, shown, ref)`; `headEdit(…, label?)` (the reference's undo words name the source, not its id);
  the drop of a reference whose source went away (compared between settled renders: `phase` ready and not busy; one
  undo entry and `inl.head.refGone` through `note`); `meterFit(w, h, values, family)` → `{ cols, rows, fs, stack }`
  (canvas-measured value widths); the meter view (`data-meter` on `inl-headline`, `data-fs`, a spacer `h.slot`, the
  stage's scroll set to 0 and `overflow: hidden` while open and restored after, Escape in the capture phase before the
  page's own); tiles carry `data-number` and `data-delta`; the sub-line is `[limitShort ?? sub, deltaShort]` (the meter
  view: the whole `limit`, `delta`), the whole words in a screen-reader span; the tools `inl-head-ref-clear` (chip),
  `inl-headline-meter` (`aria-pressed`), `inl-head-customize`; `--tools` places the fade and "›" left of them.
- HeadlineEdit.tsx: `HeadPopProps.refs`, `.reference`; Customize…'s `inl-head-ref` select; the tile menu's
  `inl-head-menu-ref` items (`data-ref`, `""` for No comparison), radios.
- view.ts: `TileView.limitShort` ("≤ 0.4 % FS", "± 0.05 LSB", "must be monotonic") and `deltaShort` ("Δ +0.012 LSB",
  "Δ none"); words `inl.head.limitEachShort`, `.deltaShort`, `.deltaNone`, `.meter`, `.meterOff`, `.meterRef`,
  `.compare`, `.compareNone`, `.compareHint`, `.menu.compare`, `.refChip`, `.refClear`, `.refGone` (inlHeadView.ts).
- [styles/InlHeadMeter.module.css](../../styles/InlHeadMeter.module.css) (the chunk only): `.tools`, `.stack`,
  `.meterBtn`, `.chip`, `.sr`, `.meter`, `.head`, `.grid` (`--fs`, `--lf`, `--sf`, `data-stack`). InlHeadline.module.css:
  label and sub-line no longer width 0 (tiles grow to their text), the fade and "›" at `var(--tools)`.

## Words

- [lib/ui/i18n/inlHead.ts](../../lib/ui/i18n/inlHead.ts) / `inlHeadNb.ts` (first load, registered by
  `lib/ui/i18nRegister/inl.ts`): `inl.head.fig.*`, `.preset.*`, `.unit.*`, `.lim.*`, `.undo.*`, the toggle and pins.
- [lib/ui/i18n/inlHeadView.ts](../../lib/ui/i18n/inlHeadView.ts) / `inlHeadViewNb.ts`: `inl.head.sub.*`,
  `.why.*`, `.limit`, `.limitEach`, `.limitEdge` and `.limEdge` (H3), `.delta`, `.deltaMag`, `.refNone`, `.pickCode`, `.region`, `.moreHint` (H2a); English registered by
  [lib/ui/i18nRegister/inlHeadView.ts](../../lib/ui/i18nRegister/inlHeadView.ts) (the strip imports it), Norwegian with
  the analyser's other Norwegian words.

## Touched outside the folder (H1)

- [memory/prefs.ts](../../lib/inl/memory/prefs.ts): `keptHeadline()` → `{ doc, dropped }` (a damaged record removed),
  `setKeptHeadline(doc)` (plain DAC static removes the record).
- [export/session.ts](../../lib/inl/export/session.ts): `SessionV1.headline?`, written by `sessionText` through
  `headlineJson`, read by `parseSession` through `readHeadline`; its result has `dropped` when parts were left out.
- [components/Inl/ResultTiles.tsx](../../components/Inl/ResultTiles.tsx): `data-value` on lsb, zero, offset, rms,
  readings, levels and cm; `data-pct` on offset and gain; offset's `data-code`; the verdict's `data-checked`; the
  pick's `data-code`.
- H1b (D47, D48): `FIGS.gain` is homed on ADC logs (row `gain`, units LSB and % FS) and **ADC static** has six tiles;
  adcView.ts `gainTile` makes the ADC row (`data-value`, `data-u`, `data-pct`, `data-pct-u`, `data-fs`; "–" with
  `data-why` and the reason as its sub-line, which `tileView` gives as the tile's reason); railRows.ts `ADC_TAIL` puts
  it after the offset.
- [components/Inl/logLook.ts](../../components/Inl/logLook.ts): `logName`, `logColour`, `shownPair` moved out of
  LogsPanel.tsx (which re-exports them), so adcView.ts and resultSources.ts load in Node without the panel's styles.
  P5a: `logColour` returns a hex `edit.colours[log.id]` as is (a palette index as before).
