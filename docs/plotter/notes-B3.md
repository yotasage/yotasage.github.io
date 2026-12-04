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

## B3b: imports

**What changed**

- **Workspaces (I1, L2; F30, F45).** New `lib/plotter/validate.ts` (primitives, caps, `WorkspaceError`, datasets) and `lib/plotter/validateFigure.ts` (`checkWorkspace`, figures, traces, cursors, views, style presets). `deserializeSession` and `deserializeWorkspace` read only through `checkWorkspace`, so the file, the IndexedDB autosave, the `localStorage` autosave and saved style presets all pass the same check. Every object is built fresh from known fields read as own properties; nothing from the file is spread, so `__proto__`, `constructor` and `prototype` keys never reach an object (record keys are lane numbers or a checked name). Unknown fields are dropped.
- **Decisions.** A missing field gets its default *without* a repair note (older files lack newer fields; S1a's minimal figures load with 0 repairs); a present field that is not valid gets its default and is counted. Out of range means default, not clamp. Colours are stored as `#rrggbb`/`#rrggbbaa` (`colourHex` of B3a's `parseColour`). Datasets, channels and traces without a valid id (or dataset/channel reference) are dropped; markers, annotations, regions, reference lines, decoders, bookmarks and extra cursors get a new id (`mk_0`, …). A saved `null` in a number list reads as NaN (it was written for NaN; it used to read as 0). A figure that is not an object is the default figure. Refused as a whole, with a plain message: text that is not JSON or not a workspace, an unknown `ysplot-vN` with N > 2 ("saved by a newer version … reload the page"), a v2 file without a readable figure, and more than 2^26 numbers in all. The hostile fixture's newer schema is now `ysplot-v3` (with B2, `ysplot-v2` exists; a v1 body under `ysplot-v2` is still refused, as invalid).
- **Ranges.** Trace line width 0–20 px, marker size 0–50, opacity 0–1 (also region opacity, text-box background), font sizes 4–72 pt (figure and text box), lanes whole numbers 0–15, aspect ratio 0.1–10, lane height weight 0.01–100, histogram bins 1–10 000, eye UI span 0.01–64 and period > 0, mask margins 0–1, label offsets and legend offset ±100 000 px, border 0–20, padding 0–200, baud rate 1–10^10, bus width 1–4096; limits finite with max > min; every other number finite. Ids `[A-Za-z0-9_-]{1,64}`; enums from exhaustive `members<T>({...})` lists (TypeScript rejects a missing or extra member).
- **Workspace caps** (`WORKSPACE_LIMITS`): 64 figures, 256 datasets, 4096 channels per dataset, 4096 traces, 1000 each of reference lines, regions, markers and annotations, 64 decoders, 256 bookmarks, 256 extra cursors, 100 warnings, 2^26 = 67 108 864 numbers in all, text 10 000 characters (annotations, formulas), labels 1000. Lists are cut at their cap (one repair).
- **Readers (I2, I3; F34).** New `lib/waveforms/limits.ts`; every reader of `lib/waveforms/` and the CSV mapper of `lib/plotter/csvMapper.ts` checks its caps before it allocates and throws a `WaveformLimitError` (`code`, `params`, an English message the FFT tool shows as it is). The worker sends `{ code, params }` beside the message and `workerClient.ts` rebuilds the error; the page shows `plotter.limit.<code>` (EN/NB) through `components/Plotter/loadErrors.ts`. API and behaviour for valid files are unchanged (the FFT handoff check F39 still passes).
- **Archives.** `parseNpzBufferAsync` runs fflate's `unzipSync` twice: first with a filter that checks every entry (count, name, declared size, ratio) and returns false, so nothing is unpacked, then with a filter that unpacks only `.npy` entries. This is stricter than security.md's "running total while decompressing": the whole sum is known before the first byte is inflated. A limit error inside one array is no longer swallowed by the loop that skips unsupported arrays.
- **SPICE `.raw`.** The header's `No. Points` is a claim: storage is allocated for at most as many points as the bytes after the header can hold (binary: 4 bytes per variable at least, 16 when complex; ASCII: 2 bytes per value, ×2 for UTF-16), so a file claiming 10^12 points with a short body no longer tries to allocate them.
- **Page.** Opening, pasting and CSV mapping show the translated message in the data panel's banner; a repaired workspace's toast says "Restored session: name · N values that were not valid were reset to their defaults". No error boundary was added: the hostile fixtures all load or are refused without throwing.

**Caps of the readers** (`WAVEFORM_LIMITS`)

| Cap | Value | Applies to |
|---|---|---|
| `maxRows` | 20 000 000 | data rows of CSV/TSV and the CSV mapper, JSON objects or array lengths, Touchstone points, `.npy` rows, WAV frames, SPICE points, VCD time steps |
| `maxChannels` | 4096 | CSV columns, JSON numeric keys, `.npy` columns, WAV channels, SPICE variables |
| `maxSignals` | 4096 | VCD `$var` signals |
| `maxTransitions` | 50 000 000 | VCD value changes |
| `maxValues` | 134 217 728 (2^27, 1 GiB as float64) | rows × channels of every reader (`.npy`: rows × (columns + 1); SPICE complex: × 2) |
| `maxTextHeaderBytes` | 1 MiB | first line of a CSV/TSV with a header |
| `maxNpyHeaderBytes` | 64 KiB | `.npy` header (v1 holds at most 65 535; v2 is checked) |
| `maxVcdHeaderBytes` | 16 MiB | VCD definitions before `$enddefinitions` |
| SPICE header | 512 KiB | unchanged: the `Binary:`/`Values:` marker is looked for in the first 512 KiB |
| `maxZipEntries` | 256 | `.npz` entries |
| `maxZipBytes` | 2 GiB | declared unpacked size, per entry and summed |
| `maxZipRatio` | 200 | declared unpacked ÷ packed size of a deflated entry (a stored entry must declare its packed size) |
| entry names | | no `..` part, no leading `/` or `\`, no drive letter, no control characters, at most 1024 characters |
| `.npy` shape | | rows × columns × item size must fit in the bytes after the header |

Since P2a, `maxRows` is 2^28 and `maxValues` is replaced by a byte cap of 1.5 GiB at the precision setting (notes-P2.md, "Reader caps"). The largest fixtures stay inside: `gen-csv-100MB` (100 MB, 5 columns), `gen-10M-4ch` (10 M frames × 4 channels: 50 M numbers), `gen-vcd-large` (1 M transitions), `gen-raw-50MB`.

**Checks per row of security.md §7**

| Row | Check | Status |
|---|---|---|
| I1, L2 | `npm run check` "workspace validation": "I1 wrong-types / hostile-colour / proto-keys / huge-array / figure-not-object: refused or cleaned on load (F30)", "I1 newer-schema: refused with the newer-version message", "I1 a minimal figure is filled from the defaults (F45)", "L2 loading own __proto__ keys leaves Object.prototype untouched"; `npm run ui` area hostile: the minimal-figure file and each case over a complete workspace ("the page does not crash", "refused or cleaned on load (F30)", newer schema refused) | PASS (were XFAIL F30 ×5 and ×6, F45) |
| I2 | `npm run check` "archives": "I2 gen-npz-bomb (claims 50 GB) refused before allocation (F34)", "I2 the peak memory of the reading process grows by under 100 MB while refusing the bomb" (`maxRSS` of the guarded child), "I2 path-traversal .npz entry refused (F34)"; `check-limits.mjs` `.npz` entries, names, declared size, ratio; `npm run ui`: traversal.npz and gen-npz-bomb.npz refused with their plain messages | PASS (were XFAIL F34 ×2 and ×1, a NOTE) |
| I3 | `check-limits.mjs` (new, section "limits"): 23 checks, each reader at a cap and one past it (see modules-harness.md) | PASS ×23 (new) |
| I4, I5 | "I4/I5: no eval, new Function, innerHTML or dangerouslySetInnerHTML in plotter code", now over `lib/plotter`, `lib/waveforms`, `components/Plotter` and `components/Fft` | PASS |

Unit tests: `lib/plotter/validate.test.ts` (8 tests, `npm test`); `parseNpzBufferAsync` is checked by the harness only, because the unit runner cannot resolve its lazy `import('fflate')` from the compiled temporary directory (the test runs the same first pass with `zipEntryChecker`).

Harness `npm run check` before: 38 PASS, 7 XFAIL (F30 ×5, F34 ×2), 7 SKIP, 4 NOTE. After: 71 PASS, 0 XFAIL, 7 SKIP, 4 NOTE, no FAIL or XPASS.

Harness `npm run ui` before: 9 XFAIL (F30 ×6, F34, F45, F44) and a NOTE for the bomb. After: 132 PASS, 0 FAIL, 1 XFAIL (F44, the decimal-comma timestamp CSV, left for X4), 7 NOTE; area hostile 17 PASS. `npm run verify` passes.
