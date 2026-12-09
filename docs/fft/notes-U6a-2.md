# Notes from step U6a-2: the Theory in the words files (P41)

**Done**: milestones.md U6a-2. Every word the Theory panel shows comes from the words files in English and Norwegian
(bokmål): the sections' prose, the sentences that hold inline formulas and citations, the window table's headers and
names, each metric's heading and description, and the words inside `\text{}` of section 4. What the Theory says is
unchanged; the English reads exactly as before. `check-words.mjs` reads TeX by its syntax, and the Theory's row is a
plain PASS (it was XFAIL `U6a-2`).

## 1. What changed on the page

- **Sentences with formulas and citations:** section 1's note after P[k] (`fft.theory.s1Note`) and the figures of
  merit's note (`fft.theory.fomNote`) are one sentence each in the words, with `{name}` places (`{ck1}`, `{k0}`,
  `{kNyq}`, `{n}`, `{ck2}`, `{parseval}`, `{ds}`, `{cites}`). `fill(text, parts)` in TheoryPanel.tsx splits the
  sentence there and puts the `KatexSpan`s and citations in, so a Norwegian sentence may order them as it needs. The
  places are not t()'s parameters (t() leaves an unknown `{name}` as it is). The citations are made in the code's
  order (`bib.cite` numbers by first call), so they are numbered the same in both languages: the scratch browser pass
  read `[1][2][3][4][5][6][7][3][8][3][5]…[1][9]` in EN and NB at 1440×900 and 390×844.
- **Window table:** headers `fft.theory.th.*` (NB: Vindu, Koherent forsterkning, ENBW (bins), Høyeste sidelobe, Kamtap,
  as the Window tab's words) and names `fft.theory.w.<id>` (the table keeps its own short names, "Rectangular",
  "4-term Blackman-Harris", rather than the catalogue's `fft.wname.*`, so the English is unchanged; NB Rektangulært,
  4-ledds …, Flattopp). The numbers stay in the code (Harris's Table 1).
- **Metric parts:** the heading is `metricText(m, t).label` (the rail's words), the description
  `metricDescription(m, t)` (lib/fft/resultsWords.ts): `fft.theory.d.<id>`, else the engine's English. The engine keeps
  its `description` for the exports; a unit test checks that the English words equal it for every metric of the seven
  analyses, that the Norwegian differs and that every key is used.
- **TeX:** formulas stay TeX. A `\text{}` that is a word is translated: section 4's `e_{\text{linear}}` and
  `e_{\text{cubic}}` read `lineær` and `kubisk` (`fft.theory.tex.*`). One that names a symbol stays, as in the engine's
  formulas and the exports: `P_{\text{sig}}`, `P_{\text{noise}}`, `P_{\text{harm}}`, `\text{SNDR}`, `\text{ENOB}`,
  `\text{FoM}`, `\text{BW}`, and each metric's `formulaTex` (engine data).
- **NB:** written from the EN in bokmål with the page's terms: "bin" (not "bøtte", as U6a-1 chose for the page; the
  old NB of section 3 said "bøttejustering" and "DFT-bøtter"), godhetstall (figures of merit), fullt utslag, sampler,
  fletting/flettespur, sidelobe, hovedlobe, lekkasje, Kamtap. Abbreviations stay (SNR, SNDR, SINAD, ENOB, SFDR, THD,
  ENBW, IM3, RMS, DC).

## 2. The words files

| File | EN kB | NB kB | Holds |
|---|---|---|---|
| fftTheory.ts | 3.2 | 2.8 | `fft.theory.*`: subtitle, section titles and prose, `s1Note`, `fomNote`, `th.*`, `w.*`, `tex.*`, references title |
| fftTheoryMetrics.ts (new) | 2.7 | 2.7 | `fft.theory.d.<id>`: the 19 metric descriptions |

Both English files are registered by `lib/ui/i18nRegister/fftTheory.ts`, which TheoryPanel.tsx imports, so they load
with the panel's chunk; the Norwegian twins load with the tool's other Norwegian words (`i18nRegister/fft.ts`) and are
in `lib/ui/translations.ts` for the parity check. TheoryPanel.tsx is 8.4 kB.

## 3. The TeX rule (check-words.mjs)

The `text` of a `KatexSpan` (TEX_COMPONENTS) is read as TeX, as a literal, a template (raw, its places left empty) or
`String.raw`, through `?:` and `||`: only a `\text{…}` group (`\text`, `\textrm`, `\textit`, `\textbf`, `\textsf`,
`\textup`, `\mbox`) holds words; commands and math letters are TeX. In a group a capital code (`BW`, `SNDR`) is a
symbol, and a group of one word right after `_` or `^` (`P_{\text{noise}}`, `2^{\text{ENOB}}`) names a symbol; any
other word is checked as every string is (ALLOW unchanged, 49 words). Before, `text="\Delta\Sigma"` counted as the
English words "Delta" and "Sigma", and `String.raw` sources were not read at all. Five planted TeX forms: two caught
(`\text{where the noise is white}`, `P_{\text{signal power}}`), three let through (`\Delta\Sigma`, the FoM formula
with `\text{BW}` and `P_{\text{noise}}`, a template with a `t()` place inside `\text{}`).
Proof: planting `<p>The resampled grid keeps every sample of the record.</p>` in section 4 made the Theory row FAIL
with its line; it was removed. `node check-words.mjs` now lists the Theory's hits with the rest and fails on any.

## 4. Counts

- `npm run typecheck`, `npm test` (1034 pass, 0 fail, 2 skipped; new: the Theory's metric descriptions),
  `npm run check:repo` (parity), `npm run build:export`: pass.
- `npm run check`: 461 PASS, 0 FAIL, 1 XFAIL (E2); U6a-1: 460 and 2 XFAIL.
- `npm run ui` (whole): 293 PASS, 0 FAIL, 0 XFAIL, 7 NOTE (area `theory`: 13 PASS).
- `npm run perf -- --budget=B-JS,B-START`: **B-JS 249.2 kB** (U6a-1: 249.1; `metricDescription` in the first load).
  B-START is OVER on this machine today for U6a-1's commit as well: U6a-1's commit measured median 664 ms (7 runs,
  max/min 2.02), this step 435 ms (7 runs) and 560 ms (5 runs), with long tasks of 63–456 ms in both; U6a-1 had measured
  258 ms. Not worse than U6a-1's on the same machine; the Theory's words are not in the first load.

## 5. For U6b

- The Theory is a non-modal `role=dialog` (TheoryDrawer.tsx); its metric headings take the focus from an "i".
- At 390×844 the window table scrolls sideways in `.tableScroll` (EN and NB alike); the NB header "Koherent
  forsterkning" is the widest. Formula boxes scroll sideways in the panel as before.
- The light-theme selected example button (white on the light wash) is still as U6a-1 noted.
