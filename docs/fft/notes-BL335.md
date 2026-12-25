# BL335: f₀ in the figure words (done 2026-12-23, after BL707)

> **Done.** The three words (`fft.fig.winAtF0`, `fft.fig.toneAt`, `fft.fig.f0Bin`, English and Norwegian) and the three
> callout labels of lib/fft/plot/figure.ts say f₀, f₁, f₂; the marker ids stay `f0`, `f1`, `f2`. No figure word needed Δ
> (the only delta is the window figure's δ, which was already the character). Each writer, checked on the 12-bit
> example's Spectrum with the window at f₀: SVG and matplotlib write the character (unit test in
> lib/fft/plot/figureExport.test.ts; the script's PNG looked at once: "f₀ (123.2 kHz, -0.5 dBFS)" in DejaVu Sans);
> TikZ writes `f\textsubscript{0}` (unit test; EXP-CHAR "coh12 f0 window" compiles it); the PDF draws the digit at 0.6
> of the size, 0.15 lower, with the standard fonts and writes STIX Two's own ₀ in the IEEE layout's legend (EXP-CHAR,
> read back by pdf.js); the PNG is the page's canvas with the page's fonts (ui-export). The rest of this note is the
> first look, when two writers could not draw it.

> **BL707 (2026-12-23) fixed both writers**: `texText` writes Unicode sub- and superscripts as `\textsubscript{}` and
> `\textsuperscript{}`, and the PDF writer's `pieces` draws one no font has as its plain character, smaller and lowered
> or raised (lib/plotter/scene/chars.test.ts, the harness's EXP-CHAR). `SYNTH` was not extended: an embedded face
> without ₁…₉ gets them the same way. What is left of BL335 is the words step at the end of this note.

Backlog row BL335: the FFT's figure words write "f0" in plain ASCII (`fft.fig.winAtF0`, `fft.fig.toneAt`,
`fft.fig.f0Bin` in lib/ui/i18n/fftFigure*.ts; the callouts' labels `f0`, `f1`, `f2` in lib/fft/plot/figure.ts) and no
figure word has Δ; the figures could use f₀ like the page. The row's condition was that every export writer draws the
character with its fonts. **Two do not, so the words stay as they are.** No code changed.

## Each writer, checked 2026-12-23

Checked on the harness's own export of the two-tone Harmonics view, whose product callouts already carry subscript
digits ("2f₁ − f₂", from `harmonicName`), and on the visitor's note "Δf = 1 bin, f₀ ± 5 µV, 50 Ω" of check-exp.mjs
(files in scripts/harness/fft/out/exp/, and a scratch export of the PDF and SVG read back with pdf-read.mjs):

| Writer | A subscript digit (₀, ₁, ₂) | Δ |
|---|---|---|
| SVG (`lib/plotter/scene/svg.ts`) | written as the character itself: `2f₁ − f₂ (9, -80)` (read in the file). By the code, a publication font's embedded subset has ₀ (made by `augmentFace`, lib/plotter/fonts/subset.ts `SYNTH`) but not ₁…₉, which fall to the viewer's font | the character |
| PNG (the canvas) | drawn with the page's fonts, as on screen (not read back here) | as on screen |
| matplotlib (`scene/matplotlib.ts`) | the character in the script's string (`"2f₁ − f₂"`, read in the file; the script runs, EXP-PY; the PNG it draws was not read back) | the character |
| **TikZ** (`scene/tikz.ts`, `texText` of lib/plotter/escape.ts) | **"?"**: callouts, legend entries and notes go through `texText`, which turns every character over U+017F it has no command for into `?`. The file has `{2f? \ensuremath{-} f? (9, -80)}` and the note `f? \ensuremath{\pm} 5 …`. Only the title and the axis labels go through the rich-text runs (`f_0` → `\textsubscript{0}`) | `\ensuremath{\Delta}` |
| **PDF** (`scene/pdf.ts` `pieces`) | **"?"** with the standard fonts (the Default layout: Helvetica, Courier, Symbol) and in the callouts' and badges' monospace (standard Courier-Bold) in every layout: read back "2f? − f?", "f? + f?" at Default and at IEEE one column. A text set in an embedded publication font keeps ₀ (E1c read f₀ back from a note in STIX Two); by the code ₁…₉ are not in it | read back (E1c) |

So "f₀" in a callout or the legend would come out "f?" in the TikZ file and in the PDF at the Default layout, where
"f0" reads right today.

## What this found that is already wrong

A two-tone record's product callouts ("2f₁ − f₂", "f₁ + f₂") come out as "2f? − f?" and "f? + f?" in the **TikZ** and
**PDF** figure files today, and so does a subscript digit a visitor types in a note. EXP-TEX and EXP-PDF pass because
the files compile and the checked strings (f₀ in an embedded font, Δ, β, µ, Ω) are others. For the coordinator: a new
backlog row.

## What it would take

Both are in the plotter's writers (shared by the plotter and the INL & DNL analyser, not this step's to change):

- `texText` (lib/plotter/escape.ts): the sub- and superscript digits and signs as `\textsubscript{…}` /
  `\textsuperscript{…}`, as lib/fft/export/escape.ts `texRich` does for the results files;
- `pieces` (lib/plotter/scene/pdf.ts): a subscript digit the font lacks drawn as the font's own digit, smaller and
  lowered (what `augmentFace` does for ₀ inside an embedded face), instead of `pdfText`'s "?"; `SYNTH` extended to
  ₁…₉ for the embedded faces and the SVG's subset.

With those two, BL335 is a words step: three keys in each of fftFigure.ts and fftFigureNb.ts and the three callout
labels in lib/fft/plot/figure.ts (the marker ids `f0`, `f1`, `f2` stay: they are the saved labels' keys), then
check-exp's EXP-PDF strings and `lib/fft/plot/figure.golden.json`.
