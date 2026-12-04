# Plotter: notes from B3

B3 (security fixes, milestones.md "B3") is split in two: **B3a** (exports, security.md §3 X1–X5) and **B3b** (imports: workspace validation I1/L2 with F45, archive and size limits I2/I3). This file starts with B3a; B3b adds its own section.

## B3a: exports

**What changed**

- New `lib/plotter/escape.ts` holds every escaping and validation function for document values; the old local helpers (`escapeTex`, `escapePy` in `exportCode.ts`, `escapeXml` in `exportSvg.ts` and `richText.ts`, `hexToRgbTuple` and `pdfSafeText` in `exportPdf.ts`) are gone.
- `cleanForExport(traces, figure)` runs first in the SVG, PDF, TikZ and Python exporters: every colour (trace, marker, annotation and its background, reference line, span) is validated (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb()`/`rgba()`, twelve CSS names; anything else falls back), every number an exporter writes as it is (trace width, opacity, marker size; marker, annotation, reference-line and span positions; annotation font size, border, padding) is finite or back to its default, and annotation `textAlign`/`fontWeight` are checked. It copies; the page's state is untouched. Text is still escaped where it is written.
- **Python (X1):** strings through `pyStr` (a double-quoted literal escaping `\`, both quotes, `\n`, `\r`, `\t`, every C0/C1 control as `\xNN`, U+2028/2029, the BOM and lone surrogates as `\uNNNN`), colours through `pyColour` (validated hex, quoted), every number from the document through `pyNum` (finite decimal, `float("nan")`, `float("inf")`), line styles, `fontweight` and `ha` from fixed lists. Column names stay generated (`y_1`, …).
- **TikZ (X2):** `texText` maps `\ { } $ & # ^ _ % ~` (with `\textbackslash{}`, `\textasciicircum{}`, `\textasciitilde{}`) and `< > |` (which OT1 misprints), turns common symbols (µ, Ω, Δ, °, ±, ², …) into math commands, line breaks into spaces and drops control characters. Title and axis labels go through `texRuns` over `parseScientificRichText`, so `V_{out}` prints as V with a subscript, as in the SVG. `\definecolor` gets six hex digits (`colourHex6`), `align=` a fixed value.
- **SVG (X3):** text through `xmlText` (also `'` as `&apos;`, characters XML 1.0 cannot hold dropped); colours and numbers are safe after `cleanForExport`.
- **PDF (X4):** confirmed that all text goes through pdf-lib's `drawText` (WinAnsi, written as hex strings by pdf-lib), after `pdfText` keeps printable ASCII; nothing is spliced into a content stream by hand, and the exporter writes no actions or links. Colours now go through `colourRgb01`: a theme `rgba(...)` colour (dark theme minor grid) that used to become `NaN` now gives its RGB.
- **CSV/TSV (X5):** header cells go through `csvCell`: a cell starting with `=`, `+`, `-`, `@`, tab or CR that is not a number gets a leading `'`, then it is quoted (quotes doubled) when it holds the delimiter, a quote or a line break (line breaks in labels are still spaces first). Data cells are numbers. The export dialog shows one line for CSV and TSV (`plotter.export.csvFormulaNote`, EN and NB in `plotterShell.ts`).

**Checks per row of security.md §7** (harness `npm run check`, `check-security.mjs`, unless named)

| Row | Check | Status |
|---|---|---|
| X1 | "X1 hostile labels", "X1 hostile colour", "X1 hostile markers, text boxes, arrows, reference lines and spans": `py -3.14 -I py-ast.py` parses the script, every label is a string constant, no call to `__import__`/`exec`/`eval`/`open`/`compile`/`system` | PASS ×3 (were XFAIL F31 ×2) |
| X2 | "X2 hostile labels in TikZ" (no forbidden control sequence beyond the template, `^ ~` escaped, colours six hex digits); "X2 pdflatex -no-shell-escape compiles the hostile TikZ" (TeX Live 2026, `-halt-on-error`, in `out/check/x2-tex/`; SKIP when pdflatex is absent) | PASS ×2 (was XFAIL F32 and a NOTE) |
| X3 | "X3 hostile colour", "X3 hostile labels and title", "X3 hostile numbers and colours of markers, …" through `svgProblems`; `npm run ui` area export: "svg: the browser's DOMParser reads it as XML (X3)" | PASS ×3 + 1 (was XFAIL F33) |
| X4 | "X4 hostile labels in PDF": every Flate stream inflated, no `/JavaScript`, `/JS`, `/Launch`, `/URI`, `/OpenAction`, `/AA`, `/SubmitForm`, `/ImportData`, `/GoToR`, `/EmbeddedFile`, title text not in plain text | PASS (new) |
| X5 | "X5 CSV" and "X5 TSV": exact header with prefix and quoting; `npm run ui` area export: "csv/tsv: the dialog says in one line …" | PASS ×2 + 2 (was a NOTE) |

Unit tests: `lib/plotter/escape.test.ts` (10 tests, `npm test`).

Harness `npm run check` before: 28 PASS, 11 XFAIL (F31 ×2, F32, F33, F30 ×5, F34 ×2), 7 SKIP, 6 NOTE. After: 38 PASS, 7 XFAIL (F30 ×5, F34 ×2, left to B3b), 7 SKIP, 4 NOTE, no FAIL or XPASS.

**For B3b:** `cleanForExport` is a second line behind the workspace validation, not a substitute: the page still renders whatever the workspace holds. B3b's schema validation (I1, L2, F30, F45) should make colours and numbers valid on load with the same `parseColour` / `finiteOr` / `oneOf`, so the exports and the canvas agree.
