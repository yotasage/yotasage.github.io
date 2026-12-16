# Notes from step U6a-1: every word of the page and the canvas in the words files (P41, P49, P19, D25)

**Done**: milestones.md U6a-1. Every word the FFT page and its canvas show outside the Theory comes from the words
files in English and Norwegian (bokmål), `lib/ui/i18n/fft.ts` is split by area, and a static check keeps English literal
text out of `components/Fft/` and `lib/fft/plot/`. The Theory's prose is U6a-2's (one XFAIL row).

## 1. What changed on the page

- **Tables (P19):** the Harmonics table (Order, Ideal freq, Folded freq, Zone, Level (dBc), Overlap), the Spurs table
  (Label, Frequency, Bin, Level (dBc)) and the Compare table (Dataset, Window, Checks; fs, N and the metric headers are
  symbols) take their headers and the phone's stacked-row `data-label`s from `fft.table.*` and `fft.compare.*`. A
  harmonic's overlap ("the fundamental", "tone 2", "at DC", "at Nyquist") is worded by `overlapWords` (lib/fft/resultsWords.ts);
  the strip's H2/H3 sub-line has its own phrases for them (`fft.strip.sub.overlapFund`, `overlapTone2`, `leftAtDc`,
  `leftAtNyquist`; "On at DC, left out" before).
- **The Results rail:** the metrics' labels, values, units and sub-lines that are words ("Cycles in record (M)",
  "coherent", "bits", "Deficit: … bits", "Ideal 12-bit: …", "includes noise", "> 250 (no noise in the record)", "(no spur
  above the noise)", "Worst non-harmonic spur", "Mean floor / NSD", "Integrated noise", "… noise bins", "Equiv. jitter",
  "DC offset / Peak-to-peak", "Clipped", "Worst 4-ch interleaving spur", "…/step") come from `MetricValue.words`: the
  engine (metrics/metricsList.ts) writes `fft.m.*` keys with their numbers already formatted beside its English, which
  the results exports (CSV, JSON, LaTeX, Markdown) keep unchanged; `metricText(m, t)` says them. The headline strip's
  tiles read the same through `tileView(…, words)`, so a tile and its row stay equal in both languages. The "i"'s name
  ("Formula and convention for …") and the setups' placeholder, default name and delete button are worded too.
- **Window names (D25):** `fft.wname.<id>` (fftPlot.ts) holds the catalogue's names; `windowLabel(kind, words)` and
  `windowShortName(kind, beta, words)` (lib/fft/format.ts) use them on the page (window list, Compare's window list,
  conditions, status summary, checks, undo labels, Window figures, Compare table) and on the canvas (titles, legend, Y
  label through `windowName(result, words)` and figureWindow's `wn`). Without `words` they give the English catalogue
  names, so the exports and the FIG goldens are unchanged. Norwegian: Rektangulært (Dirichlet), 4-ledds Blackman–Harris,
  4-ledds Nuttall, Flattopp (ISO 18431), Gauss (σ), Bartlett (trekant), Welch (parabolsk); proper names stay.
- **Examples:** the six built-in examples' names and tooltips (`fft.preset.<id>`, `.tip`), also in a settings link's note.
- **Undo labels:** chosen values of the plot tab, estimator, resample method, detrend, window view, scale, X scale and
  plot theme are worded (`VALUE_WORDS` in components/Fft/fftStore.tsx; "Angre Plottfane: Harmoniske → Vindu" instead of
  "harmonics → window"), NSD/ASD in capitals; Auto by `fft.wname.auto`.
- **Phone sheets:** the sheet head's size, close and handle words and the bottom bar's name are the FFT's own
  (`fft.sheet.*`): `plotter.sheet.close` showed as its key in Norwegian at 390×844.
- **NB fixes seen in the screenshots:** the Window figures' "0.8845 bøtter" was cut at 1440×900 with the dock open, so
  the tab says "bin" as the rest of the Norwegian page does; "Full Nyquist" is "Hele Nyquist".
- The plot region's name ("Plot stage") is `fft.plot.stage`.

## 2. The words files (P49)

`fft.ts` (17.5 kB EN, 17.9 kB NB) was split by key prefix; every file has its `*Nb.ts` twin of about the same size:

| File | EN kB | Holds | Registered |
|---|---|---|---|
| fft.ts | 2.8 | title, description, `fft.received.*`, worker, `fft.kpi.*` | first load |
| fftPlot.ts (new) | 4.0 | `fft.plot.*`, `fft.view.*`, `fft.legend.*`, `fft.hover.*`, `fft.wname.*` | first load (also the figure's) |
| fftSetup.ts | 3.0 | + `fft.setup.*` | first load |
| fftData.ts | 7.0 | + `fft.data.*`, `fft.preset.*` | first load |
| fftChecks.ts | 4.4 | + `fft.checks.*` | first load |
| fftResults.ts | 5.4 | + `fft.results.*`, `fft.table.*`, `fft.m.*` | first load |
| fftShell.ts | 2.3 | + the Theory drawer's frame, `fft.sheet.*` | first load |
| fftWaits.ts | 2.0 | + `fft.coh.computing`, `computingLeft` | first load |
| fftUndo.ts | 5.0 | + `fft.undo.v.*` | first load |
| fftCoh.ts (new) | 2.4 | `fft.coh.*` | with CoherentSetup's chunk |
| fftWin.ts (new) | 2.3 | `fft.win.*` | with WindowFigures' chunk |
| fftCompare.ts (new) | 1.3 | `fft.compare.*` | with CompareDock's chunk |
| fftTheory.ts (new) | 2.0 | `fft.theory.*` (U6a-2 adds the prose) | with TheoryPanel's chunk |

The four "with its chunk" files are registered in English by `lib/ui/i18nRegister/fft<Area>.ts`, imported by their
component as fftStripView is, so they left the first load and paid for the words this step added; their Norwegian
loads with the other twins. Largest words file: fftData.ts, 7.0 kB.

## 3. The check (group `words`, check-words.mjs)

A static read with Babel's parser (Next.js's copy; TypeScript 7 has no JS API) of `components/Fft/**` and
`lib/fft/plot/`. It reads JSX text; the shown attributes (title, aria-label, aria-description, aria-roledescription,
aria-valuetext, placeholder, alt, label, data-label, caption, heading, hint, note, text), as literals or as the strings
of their expression through `?:`, `||`, `??`, `+` and templates; a JSX child expression's strings; shown object
properties (label, title, header, heading, caption, text, tooltip, placeholder, ariaLabel, hint, note, name, legend,
xLabel, yLabel, sub, unitLabel); `const` arrays of strings whose name says head, label, title or column; and
`fillText`/`strokeText`. A words key, `t()`'s key argument, another call's arguments and a comparison's sides are never
words. A string is English when a word of two letters or more is not allowed. The allow-list (49 words):
FFT, dB, dBc, dBFS, dBV, dBm, Hz, kHz, MHz, GHz, rms, pk, Vpk, mV, µV, SNR, SNDR, SINAD, SFDR, THD, ENOB, NSD, ASD, PSD,
IMD, OIP, IIP, NZ, OSR, ENBW, NBW, FoM, CSV, JSON, PNG, SVG, PDF, TikZ, LaTeX, Markdown, Matplotlib, EN, NB, HC, Ctrl,
Esc, Shift, Alt, fs; plus letter codes with a number (HD2, BH4) and metric ids (M-FUND).
Rows: the scanner on 14 planted forms (9 caught, 5 let through), no English outside the Theory (79 files), the Theory
(`TheoryPanel.tsx`, 15 strings, XFAIL `U6a-2`). Planting `aria-label="Plot area"` in PlotStage.tsx made the second row
FAIL with its file and line; it was removed.

The static check cannot see words that come as data (engine labels, catalogue names, preset names): those were found by
a scratch browser pass that collected every text node and shown attribute in EN and NB at 1440×900 and 390×844 over the
six examples, the dock's tabs, the plot's tabs and Customize…, and listed NB strings equal to an EN one or holding an
English word. What it still lists is the same in both languages on purpose: file and column names, units in values
(mVpk, µVrms), "Spur", "Status", "Signal", "Offset", "Estimator", "Data:", "Amplitude [V]", "per bin", "Radio/RF",
"RMS (AC)", Walden/Schreier FoM, the Harris reference and the commit hash.

## 4. Counts

- `npm run typecheck`, `npm test` (1033 pass, 0 fail; new: metricText equals the engine's English for every metric
  of the seven analyses and has every NB place filled, overlapWords, the window names), `npm run check:repo` (parity),
  `npm run build:export`: pass.
- `npm run check`: 460 PASS, 0 FAIL, 2 XFAIL (E2 and the Theory's row, U6a-2); U4d-2b: 458.
- `npm run ui` (whole): 293 PASS, 0 FAIL, 0 XFAIL, 7 NOTE (one run before the two selector fixes below: 291 PASS, 2 FAIL).
- `npm run perf -- --budget=B-JS,B-SETTING,B-START`: PASS 3: **B-JS 249.1 kB** gzip, 15 scripts (U4d-2b: 250.3; the four areas' English words left the first load and paid for the new words, the metric words and the window map), B-SETTING median 232 ms, B-START median 258 ms (U4d-2b: 256 ms; max/min 1.10 over 5 runs, the same within the machine's noise).
- Two `npm run ui` checks found their elements by English words that are now Norwegian in NB: area dock counts the
  rail's "i" by `button[data-part=info]` (was its English aria-label), and area window reads the stage by its new test
  id `fft-plot-stage` (was `section[aria-label="Plot stage"]`) and expects the Window figures' "… bin" (was "bøtter").
  The checks' conditions are otherwise the same.
- No FIG golden changed: the canvas's English words are as they were (the figure builder already took words, D25;
  only the window names now come through them).

## 5. For U6a-2 and U6b

- U6a-2: the Theory's 15 strings are in `node check-words.mjs --theory`; `TheoryPanel.tsx` already registers
  `fftTheory.ts` with its chunk, so the prose goes there (or a `fftTheory<Topic>.ts` beside it, registered the same way).
  The KaTeX `text="\Delta\Sigma"` attribute is counted as words by the scanner: give KaTeX `text` a rule (TeX, not
  words) rather than an allow-list entry. The Theory's metric headings and descriptions still read `m.label` and
  `m.description` (the engine's English): use `metricText(m, t).label` and move the descriptions into words.
- U6b: the strip's "Tilpass…" button and the light-theme selected example button (white on the light wash) as noted in
  U5b-2; the setups' name field has only a placeholder (no accessible name).
- Units and symbols stay the same in both languages; numbers go through lib/fft/format.ts as before.
