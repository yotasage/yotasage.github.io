# Step K19b: Export tab features, part 2 (BL490, BL494; BL478 and BL491 left)

Done 2026-12-20 on `inl-dnl-3`, beside step K13c in the same worktree. BL490 and BL494 share ExportView.tsx, the
words and the harness part, so they are one commit; this file is the other.

## What the visitor gets

- **BL490, notes placed and dragged on the preview.** The Figure tab's Notes section has two new buttons, "Place a
  text note" and "Place an arrow" (pressed while armed). Armed, the preview's cursor is a cross and a hint over it says
  "Click a plot where the text note goes · Escape cancels"; a click (or a tap) on a plot puts the note there in that
  panel's data units (annotate.ts `newNote`, the arrow's tail 48 px left and 36 px up, turned back into the panel near
  an edge), one undo entry "Add a note to <figure>". A press on any note of the figure (text box, arrow by its tip, tail
  or shaft, a marker by its ring or label, annotate.ts `noteHit` on the panels as drawn with the look) drags it, drawn
  live, the cursor `move` (a cross on an arrow's ends); let go it is one undo entry "Move a note on <figure>"; a press
  that does not move changes nothing. The fields follow: each text box has x and y, each arrow tip x/y and tail x/y
  (6 significant digits, typed values move it: the keyboard's way, kept); markers keep their line. The old "Add a text
  note" button stays. Every format already drew the notes (look.ts' `lookSource` for PDF, SVG, PNG, JPG and the
  thumbnails; the Python and TikZ writers from the figure's notes), so a placed or dragged note is in every file.
  Phones: placing by a tap works (the canvas takes the touch while armed); dragging by touch does not (the preview
  must keep scrolling the page), the fields do it there.
- **BL494, the figures in a link.** Copy ▾ has "Link with these figures" (Norwegian "Lenke med disse figurene"): the
  page's settings link (`#inl=`, as File ▾ gives it, when it fits its 4 kB) followed by `&inlx=` and the figure list.
  Opened, once its files are open the Export tab opens by itself (as a session saved on it does) with the figures, one
  undo entry "Figures from the link"; a figure whose log is not open yet (or the pair, until accepted) joins the list
  when it is (no undo entry, the note says so); a damaged part is named in the tab's note. The settings link of File ▾
  is unchanged (D82 keeps the figures out of it; its 4 kB cap now counts only its own `#inl=` part, session.ts
  `parseLinkHash`).
- **The encoding, and why** (lib/inl/export/figLink.ts). Measured on realistic lists (figLink.test.ts' `docOf`: every
  third figure zoomed, trace looks, notes, titles, labels, legends, own sizes, the publication look, files changed),
  characters after `inlx=`:

  | figures | the session's form, base64url | defaults left out, one-letter keys | and deflated (`CompressionStream('deflate-raw')`) |
  | --- | --- | --- | --- |
  | 1 | 1 083 | 391 | 283 |
  | 8 | 4 480 | 1 413 | 695 |
  | 32 | 16 145 | 4 553 | 971 |

  So all three: defaults left out (a figure at its catalogue defaults is `{k, s}`, about 20 characters), short keys,
  and the browser's own deflate (the copy is async anyway: the clipboard takes a promise). Where there is no
  `CompressionStream` the plain short form is written (`j` prefix; the reader takes both). The link names no log or
  file: a source is its kind and `logKey` of its name (the settings link's FNV-1a, as its ADC tests and log traces), a
  `log:<id>` trace look is `log:#<key>`, the SHA-256 and the saved presets are left out, an automatic name is made
  again on the other side; a name, title, label or note the visitor typed is theirs and kept. A separate part
  (`&inlx=`) rather than inside `#inl=`: the settings link keeps its cap and its meaning, the figures are offered only
  from the Export tab (no forced mode), and a link without them is byte for byte as before. Cap 16 384 characters
  (`FIG_LINK_MAX_CHARS`; past it the copy says to save the session instead), decompressed text capped at 256 kB
  (a deflate bomb stops there), every field read back through forms.ts' `readExport`.

## Checks

- **Unit tests**: lib/inl/export/figLink.test.ts (6): 1, 8 and 32 figures read back equal through the compressed and
  the plain form (`readExport` of the resolved form equals the doc without its presets), the sizes above; no log, file
  or hash in the link, a typed name kept; defaults left out (an empty doc is `{v:1,f:[]}`); figures of sources not open
  left out, counted, kept and resolved later, log traces put back on the open log; damaged links (bad base64url, not
  deflate, not JSON, version 2, too long, a 1 MB deflate bomb) refused without a throw; the settings link read with a
  6 000-character figures part after it, and a settings part over 4 kB still refused.
- **UI**, area exporttab part 8 (scripts/harness/inl/ui-exporttab-h.mjs, `exportK19bChecks`; `INL_XT_ONLY=k19b npm
  run ui -- --area exporttab` runs it alone, without touching ui.mjs): 16 checks, all PASS in the last run: placing
  armed with its hint, Escape cancels, a click places a text note (x 18.69, y 0.0136, "Add a note to A · INL"), a drag
  right and down moves it (x 29.24, y −0.0044, cursor `move`, "Move a note on A · INL"), Undo puts it back exactly, x
  typed moves it (the preview's signature changes), an arrow placed with tip and tail fields, both notes in the Python
  and TikZ views; Copy ▾ → the link (3 figures: `inlx` 312 characters, the whole link 665) read back from the
  clipboard, naming no log; opened afresh with the example the Export tab opens by itself with the two logs' figures,
  the pair's joins once accepted (kinds, names and order as copied), the first figure's notes where they were placed,
  the undo entry; `#inlx=zAAAA` named in the note; a note placed by click at 1440 px in Dark and by tap at 390 px in
  Light and Dark. Screenshots looked at: out/k19b-notes-1440-light.png (the note and arrow on the preview, the fields),
  out/k19b-notes-390-dark.png (the hint over the preview at phone width).
- **`npm run ui -- --area exporttab,exports,exportfiles,bjs`**: 152 PASS, 1 FAIL: the exports area's settling check
  listed Copy ▾'s items exactly and now met "link" (ui-exports.mjs updated); `--area exports` again: 42 PASS, no FAIL.
  Part 8's 16 checks pass in the full run as alone.
- **B-JS 111.6 kB** (bar ≤ 112; 111.4 at K19a with K13c's work in the tree). figLink.ts is loaded only when a link
  has `inlx=` (ExportTab.tsx' mount effect) or by the part `exportTab`; the first load gains that effect only.
- **check-py** 164 cases and **check-tex** 146 documents, all pass (no writer changed: the notes already reached
  Python and TikZ, so no new cases).
- **Node 22** whole suite: 2 354 tests, 2 348 pass, 3 skipped, 3 fail, each a plotter timing test: ticks.test.ts' F52
  and exportRun.test.ts pass alone; sliced.test.ts' "every analysis job on 10M samples yields within 10 ms" fails
  alone too (as at K19a: the known plotter budget under other agents' load, none of K19b's files).
- `npm run typecheck` (both configs) clean; `npm run check:repo` 9 of 9 PASS.

## Left

- **BL478, the theory's figures in the Export tab: not built** (the step's room went to BL490 and BL494). What it
  needs, found while reading: the 21 figures are React views (components/Inl/theoryFig/Fig*.tsx, 227 kB with their
  data in lib/inl/theory/) drawing inline SVG with CSS classes and `--fig-c<n>`/`--pl-*` variables (Kit.tsx). The
  Export tab's pipeline (doc, catalogue, figureInput, Preview, saving, the sheet) is built on a `SourceRef` and a
  chart input; a theory figure has neither. Cheapest sound way: a source kind `theory` (doc.ts `SOURCE_KINDS`, one
  fixed source), a catalogue group "Theory" of the 21 ids (`formats: 'figure'`, no code formats), and a provider
  `theoryMake(id)` that renders the figure's view once into a detached container (createRoot, its group's chunk loaded
  by figViews.ts `FIG_GROUPS`), reads its SVG panels with every computed fill, stroke, font and opacity resolved, and
  turns the paths, circles, lines and texts into the plotter's display list items (`path`, `text`, `rect`), so
  figures.ts' PDF (vector, with the publication font), SVG, PNG and JPG writers, the preview and the sheet take it
  unchanged; Python and TikZ are not cheap (each figure's own data and marks) and would be left out, as for the
  settling chart's code formats before K18b. About one step of its own (M), with checks that every id draws and its
  SVG has no `var(` left.
- **BL491, a caption in the figure: not built; the plotter's seam would have to change** (so, by the brief, left
  open for the coordinators). What the seam is: lib/plotter/scene/caption.ts. Its layout (`captionLayout(text,
  fontSize, width, height)` → lines, size, line pitch, place, `room`; `wrapCaption`, `captionWidth`, `CAPTION_LINE`)
  is pure and usable unchanged. Its three writers are not: `captionItems(fig, out)`, `captionTikz(fig, colour, tex)`
  and `captionPy(fig, str, colour)` take a plotter `SceneFigure` (they read `fig.layout.caption`, `fig.theme.fg`,
  `fig.fonts.label.family`), and INL's figures never become one (frameLook.ts draws them, pyspec/python.ts writes a
  constrained-layout matplotlib figure, tikz.ts/tikzLayout.ts a y-up pgfplots plan in points). `captionTikz` writes
  the scene's y-down 0.75 pt units and `captionPy` assumes the scene script's `W`, `H` and no layout engine.
  **The change the seam needs** (byte-identical for the plotter and the FFT, whose goldens must not move):
  1. caption.ts: `captionItemsAt(c: CaptionLayout, colour: string, family: string, out: DisplayItem[])`,
     `captionTikzAt(c, colour: string, tex, at: (x: number, y: number) => string)` (the caller maps a point in figure
     units to its TikZ coordinate) and `captionPyAt(c, str, colour: string, W: string, H: string)`; the three existing
     functions become one-line calls of these with the scene's values.
  2. Then INL (no plotter file): look.ts' `lookSource` draws the chart `room` units less high and adds
     `captionItemsAt` (as the FFT's figureExport.ts does); python.ts sets
     `fig.get_layout_engine().set(rect=(0, room / H, 1, 1 - room / H))` and adds `captionPyAt`; tikzLayout.ts' plan
     keeps `room` at the bottom and tikz.ts adds `captionTikzAt` with its own point mapping; a doc field (the figure's
     caption text, or a look switch "Caption" with INL's conditions: logs, interval, ideal line, settling, runs and
     visits) and check-py/check-tex cases. Which text INL's caption holds by default is the owner's choice (the FFT's
     is its conditions, D24 there).

## For the coordinator to merge

- **modules-export.md**: new [figLink.ts](../../lib/inl/export/figLink.ts) (K19b, BL494): `FIG_LINK_KEY` (`inlx`),
  `FIG_LINK_MAX_CHARS` (16 384), `FIG_LINK_MAX_TEXT` (256 kB), `AutoName`, `KeyedSource`, `FigLink` (`raw`, `sources`,
  `autoNamed`), `packFigures(doc, autoName)` (the short form: `v`, `f` with `k` kind, `s` kind letter + `logKey` of the
  source's name, `n` a typed name, `o` options off their defaults, `c`, `v`, `l` (log traces' keys hashed), `t`, `h`,
  `a`, `g`, `z`, `b`; `L`, `F` the look's and files' changes, `s` the selection), `unpackFigures`,
  `resolveFigLink(link, refs, autoName)` → `{ raw, missed, rest }`, `figLinkText(doc, autoName, compress?)` (`z` +
  deflate-raw or `j` + JSON, base64url), `figLinkPart(hash)`, `readFigLink(text)`, `figLinkSizes`. Test
  `figLink.test.ts` (6). session.ts: `parseLinkHash` caps the `#inl=` part only (the figures may follow it).
- **modules-export-tab.md** (a K19b line): look.ts `LookExtra.placed(panels, notes)` (the panels as drawn with the look
  and the notes' layout, per build); Preview.tsx (BL490) `onNotes(notes, 'move'|'add')`, `placing`, `onPlaced`,
  `newText`: pointer handlers on `inl-xt-canvas` (`data-placing`, `data-notes`; hit, drag, place in figure units), the
  hint `inl-xt-place-hint` (`.placeHint` in InlExportTab.module.css), Escape cancels; FigurePanel.tsx `placing`,
  `onPlace`, the buttons `inl-xt-note-place`, `inl-xt-note-place-arrow` (aria-pressed), the fields `inl-xt-note-x|y`
  and `inl-xt-note-x2|y2` (`data-note`); ExportView.tsx `placing` (off when another figure is chosen), `onNotes` (a
  `replace` with the undo label), the pending link (`resolveFigLink`, `linkRest` for figures whose source opens later,
  waits for the sources' list), `autoName` from fileNames.ts `autoNameWith(t)`; ExportTab.tsx `PendingExport.link`,
  `.bad` (BL494), `useExportHold` reads `&inlx=` once at mount (figLink.ts loaded only then), `sessionExport` leaves a
  waiting link out, the tab opens by itself once a link's files are open (`tab.showExport`); saving.ts `CopyKind` `link`,
  `figuresLink(se)`, `CopyOut.tooLong`; Outputs.tsx Copy ▾ `inl-xt-copy-link` (its own messages).
- **modules-harness-ui*.md**: new `ui-exporttab-h.mjs` (area exporttab part 8, `exportK19bChecks`), called at the end of
  ui-exporttab.mjs, which also runs it alone with `INL_XT_ONLY=k19b` (a `--area k19b` in ui.mjs is the coordinator's
  if wanted: ui.mjs had K13c's changes in the tree).
- **Words** (added, inlExportTab3.ts and Nb): `inl.xt.f.placeText`, `-Tip`, `inl.xt.f.placeArrow`, `-Tip`,
  `inl.xt.placeTextHint`, `inl.xt.placeArrowHint`, `inl.xt.f.notesDrag`, `inl.xt.f.noteArrow`, `inl.xt.f.noteX|Y`,
  `inl.xt.f.noteTipX|Y`, `inl.xt.f.noteTailX|Y`, `inl.xt.undo.noteMove`, `inl.xt.undo.notePlace`;
  `inl.xt.copyWhat.link`, `inl.xt.copy.link`, `-Tip`, `inl.xt.figLinkCopied`, `inl.xt.figLinkTooLong`,
  `inl.xt.figLinkBad`, `inl.xt.figLinkRead`, `inl.xt.figLinkMissed`, `inl.xt.figLinkLate`, `inl.xt.undo.figLink`.
- **Backlog**: BL490 and BL494 done (done-inl.md). BL478 stays open with the plan above (a step of its own). BL491
  stays open, waiting on the plotter's caption seam change above (its coordinators' agreement), then the INL part.
  New item if wanted: dragging notes by touch on the preview (a long press, so the page still scrolls).
- **howto.md** (a line for visitors, if wanted): notes can be placed and dragged on the Export tab's preview; Copy ▾ →
  "Link with these figures" shares the figure list without the data.
