# INL & DNL analyser: notes of step E1 (the Export model)

Step E1 of [milestones-7.md](milestones-7.md) (D82, D85, D87, D90, D95). Module map: [modules-export-tab.md](modules-export-tab.md).

## What was built

`lib/inl/exportTab/` (the tab's *shell*; imports only its own files, `lib/plotter/exportPresets.ts` and
`lib/plotter/types.ts`, checked by the isolation test in `presets.test.ts`): `doc.ts`, `history.ts`, `presets.ts`,
`palettes.ts`, `names.ts`, `forms.ts`, `catalog.ts`, 39 unit tests in 7 files (Node 26 and Node 22). Bib entries
`Machado2009`, `Sharma2005`, `TolColourSchemes`, `OkabeItoCUD` (keys only; E5b cites them). The numpy reference
`scripts/harness/inl/cvd_ref.py` wrote `lib/inl/exportTab/cvd-reference.json` once.

## What E2–E5 use

- **The doc**: `emptyDoc(loadSetup())` on a first visit (the shared page setup, D54); `applyEdit(doc, e)` returns the
  same object for a no-op or a refused edit, so the page records history only when `next !== doc`, with
  `editLabel(e, doc, t)` and `record(history, doc, label, merge?)`; skip `NOT_UNDONE` (`select`). Use a merge key
  such as `width:f3:inl` for fields that change while typing or dragging.
- **A new figure**: `{ kind: 'add', figure: { name, kind, source, options: defaultOptions(kind, pair), code, view,
  looks, notes, title: '', labels: {}, legend: null, size: null, inBatch: true } }`; `figureLike(doc, kind, source)`
  first for D84 (select it, offer `replace`). Ids are `f<n>`, never reused while a larger one exists.
- **Looks**: `TraceLook` is structurally frame.ts' `TraceStyle` (same fields and ranges), `FigureView` is
  `ChartView`, so the provider passes them through. `LegendLook.place` adds `auto`, `outside-right`, `below`, `none`
  to legend.ts' corners and `{ fx, fy }` (E3 draws them). `LookFields` `auto` (grid, frame, ticks) means today's
  drawing (D86); E3 maps the rest. `paletteOf(doc.look.palette, n)` by trace order: a `null` colour keeps the trace's own.
- **The check**: `closePairs(traces, 10)` over the shown traces of one panel, each `{ colour, dash, marker }` after the
  palette and the trace looks; it skips pairs a dash or marker tells apart. Vision names: `protan`, `deutan`,
  `tritan`, `grey` (and `normal`).
- **Names**: `fileStem(doc.files.namePattern, { session, source, chart, code, preset, date: localDate(now) })`, then one
  `uniqueNames()` per ZIP or batch, `zipPath(doc.files.zip, format, name)`, `zipName(session)`; `unknownTokens` for
  the field's note.
- **Forms**: session.ts gets an optional `export` (E5b): write `exportJson(doc, { readNote })`, read with
  `readExport(o.export, { readNote: readPlotNote })` (lenient: `dropped` lists paths, never refuses the file). The kept
  settings: `loadKept`/`saveKept` (key `inl.export.v1`), then `keptDoc(kept, sources)` to match figures by source kind
  and name (`unmatched` ids for the page to mark; Save all skips them with a note).
- **Catalogue**: the provider fills `SourceFacts` (`{ ...NO_FACTS, kind, … }`) per source; `kindsFor(facts)` lists every
  kind of the source's type with `available` and a reason key. Pair's figures get `options.layout`
  (`overlay`/`side`/`stacked`). `settling` is `formats: 'drawn'` (BL489).

## Words E5b must add (EN and NB, registered with the lazy part `exportTab`)

`inl.exp.undo.*` (keys in `UNDO_KEYS`; vars: `name`, `to`, `code`, `trace`, `axis`, `palette`, `field`, `preset`),
`inl.exp.palette.<PaletteId>`, `inl.exp.look.<LookFields key>`, `inl.exp.preset.<LookPresetId>`,
`inl.exp.why.<Need>` (`codes`, `codes2`, `runs`, `sources`, `pair`, `drift`, `aux`, `bits`, `allan`, `adc`, `adcHist`,
`lanes`, `steps`); page presets use the plotter's `plotter.export.preset.<id>`.

## Choices made here

- Okabe–Ito in the site's order (blue, vermilion, bluish green, reddish purple, orange, sky blue, yellow) with **black**
  eighth (the site's chart theme uses grey `#7F7F7F`, which is not Okabe and Ito's).
- A coloured palette shorter than the traces repeats with the next dash; Greyscale is four greys with a dash shifted
  each round and a marker per trace (unique over 20); Black uses dash × marker.
- Machado's matrices on **linear** sRGB, clipped (the authors' page does not say; colour-science does the same).
  Greyscale print = Rec. 709 luminance. CIELAB with the white of the sRGB matrix (white is exactly a* = b* = 0).
- Publication and Print in greyscale keep the current page when it is a journal's (any of the plotter's but Default
  and slide), else IEEE one column. Poster is Custom 250 × 160 mm, 24 pt, 3 pt, 300 dpi.
- Stored names that are too long, unknown kinds, bad ids or sources drop the **figure**; a bad optional field is reset.

## Left for later

- Paul Tol's technical note could not be read (old host gone; the new PDF is password-protected): the bib entry cites
  his web page, whose hex values the test checks.
- `catalog.ts` holds INL's kinds as data inside the shell; when the shell moves (BL487) the list goes to the provider.
