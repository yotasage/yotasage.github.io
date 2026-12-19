# Notes K14: notes on the charts (BL432, BL433, BL434), 2026-12-19

Step K14 of [backlog-sweep.md](backlog-sweep.md). No plotter or studio file changed: the plotter's rich text
(`lib/plotter/richText.ts` `hasRichFormatting`, `parseScientificRichText`) and its writers (`escape.ts` `mplRuns`,
`texRuns`; the canvas, SVG and PDF already draw a `DLText` with `rich`) are imported unchanged.

## What changed

- **BL432, rich text** (done): a note's text (text box, arrow label, marker caption) that has the plotter's scientific
  formatting (`V_{out}`, `x^2`, `\mu`, `\Omega`, …) is a rich text item (annotate.ts `textOf`) and measured by its runs
  (`noteTextWidth`: sub- and superscripts at 0.72 of the size, at least 7.5 px, as `measureRichTextCanvas`), so the box
  fits what is drawn. The canvas, the Export tab's SVG, PNG and PDF and the report draw it through the plotter's scene;
  the Python script writes it as mathtext (`$_{\mathregular{out}}$`, the setup's font for the plain runs) and the TikZ
  file as `\textsubscript`/`\textsuperscript`. TeX itself (KaTeX) was not added: the display list has no TeX item, so
  that would need a plotter change (left in BL432's row as a note, not as work). The editor's title gives the syntax.
- **BL433, notes on the other charts** (text and arrows done): Runs, Up/down, Drift, Noise, Pair, Logs, Bits,
  Averaging, Drift model, Auxiliary (CompareBox.tsx, ArchBox.tsx, DriftBox.tsx, in the part `more`) and both ADC charts
  (AdcBox.tsx, part `adc`) call `useChartNotes` with `markers: false`: T and A work there, the Export tab's figure copies
  their notes by the same chart key, and its files and the Python/TikZ specs already drew text and arrows for those
  families. **Markers stay on INL, DNL and Transfer**: each other chart needs its own marker source on the page and in
  `export/figureInput.ts` (else an exported marker vanishes); M's reason now says where markers go
  (`inl.view.noMarker`, also true for the Sweep). The status note's "not done" line says so.
- **BL434, keyboard and lines** (done): lib/inl/plot/noteKeys.ts (`nextNote`, `stepCode`, `NOTE_ARROWS`) with the
  plotter's rules (canvasKeys.ts `nextCanvasItem`, useCanvasKeyboard.ts; not imported: canvasKeys.ts brings the
  cursors and layout maths into the part). On the focused chart box (capture listener in ChartNotes.tsx' `attach`):
  Tab/Shift+Tab step through the drawn notes (the box's focus starts at the first or last; after the last the focus
  leaves, to the note's popover), the arrow keys move the selected note 1 px (Shift 10) as one undo entry per burst
  (committed on key-up or blur), a marker steps to the next code with a point (Shift: 10 codes) with Left/Right and
  moves its label with Up/Down, Enter or F2 open the editor. A polite live region (`inl-ann-said`) names the note
  and the keys. The editor is a textarea: Shift+Enter starts a line in a text box or an arrow's label (a marker's text
  stays one line), Enter keeps. The chart's own arrow keys (the code pick) act only while no note of it is selected.

## What the owner should look at

- `k14-notes-light|dark|hc.png` in the harness's out folder: a rich note and a two-line note on INL in each theme.
- `k14-xt-rich.png`, `.svg`, `.pdf`: the Export tab's files of that INL chart, the rich note drawn as on screen.
- On the page: a note on a More ▾ chart (Runs, Bits) and on an ADC chart; Tab and the arrow keys on a chart with notes.

## Checks

- `lib/inl/plot/annotateK14.test.ts` (6 tests): rich items and widths, the SVG's runs, lines; the Python and TikZ
  text; Tab's order; a marker's code steps.
- `npm run ui -- --area annotate` runs scripts/harness/inl/ui-k14.mjs after V5b's checks (one check or more per item):
  see the table below. ui-annotate.mjs' Sweep check reads M's new reason (`/INL, DNL/`).

| Run (2026-12-19, Node 26, one other agent in the worktree) | Result |
|---|---|
| `npm run typecheck`; unit tests annotateK14, annotate, python, tikz | pass; 26 of 26 |
| `npm run ui -- --area annotate,a11y,exporttab,bjs` | 167 pass, 2 fail: both K14 harness checks written wrong (the live region read before its render; three key presses taken as one burst, where the plotter's rule is one burst per held key); fixed in ui-k14.mjs |
| `npm run ui -- --area annotate` again | 66 of 66 pass (BL432: rich box 79.2 px against 99.1 px plain; SVG runs; PNG, PDF written. BL434: Tab, said "1 of 2", +3 px / +10 px, two undo entries, textarea 28 → 44 px, marker 31 → 32 → 22, Tab leaves. BL433: runs, updown, drift, noise, logs, bits each take a text box; Runs an arrow, its figure 2 notes; ADC 1 note, rich in its SVG) |
| B-JS | 115.3 kB gzip (budget 120, bar 117) |
| `npm run check:repo` | pass (9 checks) |

Pair, Averaging, Drift model and Auxiliary are not offered on the example; they share CompareBox.tsx, ArchBox.tsx and
DriftBox.tsx with charts checked live. The screenshots were looked at: the rich and two-line notes read well in Light,
Dark and HC; the Export tab's PNG draws `V_out` with a lowered, smaller "out" and µ (its boxes are measured with the
estimate, as before K14).

## For the coordinator to merge

- **Backlog**: BL432 and BL434 to done (K14, notes-K14.md). BL433 narrowed: "Code markers on the More ▾ and ADC
  charts: each needs its own marker source (the trace ids and series of its builder) in useChartNotes' `NoteDraw.source`
  and in export/figureInput.ts' `FigureMake.notes`; text boxes and arrows are there since K14."
- **modules-page-view.md**, "The notes": add
  - lib/inl/plot/noteKeys.ts (K14, BL434): `NOTE_ARROWS`, `noteStep`, `nextNote(ids, current, back, fresh)` (the
    plotter's `nextCanvasItem` rule), `stepCode(source, trace, code, dir, n)`; used by ChartNotes.tsx.
  - ChartNotes.tsx (K14): keydown/keyup capture, focus and blur on the box: Tab steps, arrow-key bursts (one
    `putNoteIn(…, 'move')` each), Enter/F2 edit; `inl-ann-said` (polite live region, InlShell.module.css `srOnly`).
  - NoteParts.tsx (K14): `NoteEditor` is a textarea (`rows` from its lines, Shift+Enter a line except for a marker,
    title `inl.ann.richHint`).
  - annotate.ts (K14, BL432): `textOf` sets `rich` (richText.ts `hasRichFormatting`); `noteTextWidth(text, font,
    measure)` measures rich text by its runs.
  - CompareBox.tsx, ArchBox.tsx, DriftBox.tsx, AdcBox.tsx (K14, BL433): `useChartNotes({ key, wrap, markers: false,
    legendSkip })`, notes drawn between the list and the legend, `nt.skip` in the view hook's skip, `nt.overlay`.
- **modules-export.md** (python.ts, tikz.ts): notes' text through `noteText` (python.ts: `mplRuns` for rich runs,
  `mplFontText` for plain runs) and `texNote`/`noteAlign` (tikz.ts: `texRuns`, lines joined by `\\` with `align`).
- **modules-harness.md**: area `annotate` also runs ui-k14.mjs (`areaAnnotateK14`): rich text on screen and in the
  SVG/PNG/PDF, the keyboard, several lines, notes on the More ▾ charts and the ADC chart, screenshots
  `k14-notes-<theme>.png`, `k14-xt-rich.*`.
- **Words**: `inl.ann.editorHintLines`, `inl.ann.richHint`, `inl.ann.kbSel`, `inl.ann.kbSelMarker` (inlNotes.ts, part
  `notes`); `inl.view.noMarker` and the status note's not-done line reworded (inlView.ts, inlPage.ts, with Nb).
- howto.md's notes paragraph says where notes go, the rich-text syntax, Shift+Enter and the keys.
