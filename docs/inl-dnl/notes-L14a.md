# INL & DNL analyser: notes of step L14a (Theory and how-to)

Done 2026-12-08 on `inl-dnl`. Module lines are in [modules-page.md](modules-page.md) and
[modules-harness.md](modules-harness.md); every claim with its source is in [claims.md](claims.md); the visitors' page
is [howto.md](howto.md).

## What was built

- **The theory** (`components/Inl/Theory.tsx`) sits below the studio shell, so the shell keeps its 100dvh and the
  page scrolls to it. It is one `<details id="inl-theory">`, folded on load, with an intro, a contents list, seven
  topics (each its own `<details>`, open once the section is open) and the reference list.
- **Topics**: 1 INL and DNL, the LSB and the lines (terminal, independently based, ideal; offset and gain; RMS DNL;
  monotonic and inverting); 2 every visit counts and the error bars (n_eff, batch means, the run-to-run term of D23);
  3 runs and drift (D9, the drift model of L12a); 4 bit weights and major carries; 5 the Allan deviation and batch-means
  ratio, effective resolution; 6 the ADC tests (ramp and sine histograms, missing codes, samples needed, the stepped
  test); 7 the assumed full scale (D25).
- **Equations**: 18, as display MathML through `KatexSpan` (rendered at build time; a bad one stops the build).
- **Citations**: the page's `getStaticProps` loads `references.bib` and passes only `THEORY_REFS`, so the page data
  stays small; a key missing from the bib still stops the build. Each citation carries what it was read for, e.g.
  "[1] (cl. 8.2, eq. 40, 43)" or "[2] (§3.4)", with the locator words translated (`cl.`/`pkt.`, `eq.`/`lign.`).
- **Short lines → topics** (`theoryTopics.ts`, `TermLink.tsx`): every summary tile's term (24 links on the example), every
  ADC tile's term, and a "More on …" link after each hint. A followed link opens the section and the topic even when
  they were folded, scrolls there and sets the hash; the hash on load and `hashchange` do the same.
- **Words**: `lib/ui/i18n/inlTheory.ts` (14 kB) and `inlTheory2.ts` (9 kB), EN and NB; NB uses the page's "fullt
  utslag" for full scale. The status note's "What works" mentions the theory.
- **References page**: `lib/referencesIndex.ts` now names `/inl-dnl/main` (order 5, before the FFT analyser), and
  `lib/referencesCatalog.test.ts` expects it.

## Sources

- New bib entries: `IEEE1241v2010` (the edition read; the site's `IEEE1241` is the 2023 edition the FFT tool cites, and
  its clause and equation numbers were not checked), `IEEE1658` (cited only for existing and not being read),
  `TISLAA013`, `Doernberg1984`, `Zieba2010`. Fields only from research.md, plus the TI PDF's URL.
- S3's title was checked: the PDF from ti.com is owner-password protected for the PDF reader but pdf.js reads its
  metadata, `Title "Understanding Data Converters"`, `Author Texas Instruments`, page 1 "1995 Mixed-Signal Products
  Application Report SLAA013". research.md says so now.
- Not cited, and why (BL408): no S-list source covers the Allan deviation, so topic 5 states the tool's definition
  (notes-L13a.md) with no citation; S7, S8, S10, S11 were read as summaries only; S6 and IEEE 1241 6.2 were not read;
  S9 (PELT) has no topic here.
- Page numbers appear only in the bib entries (S4 pp. 820–827, S5 3–16), never as locators, since research-methods.md
  names none for the claims.

## Checks

- `npm run typecheck`, `npm test` (946 pass), `npm run verify` (69 routes exported), `npm run check` in
  scripts/harness/inl: all pass.
- `npm run ui -- --area theory` (new, ui-theory.mjs): 15 checks pass — folded on load; 21 citations each at its number
  in a 5-entry list, all 5 cited; 18 of 18 equations MathML with no error; a contents link reaches its topic; the
  tiles' 24 links name existing topics (Max |DNL| → lines, Runs → runs, the assumed offset → fullscale); the DNL tile's
  link opens the folded section and topic at the top of the window with `#inl-theory-lines`; 12 hint links (bits,
  allan) and a bit hint opens `bits`; no request outside the site; 390×844 with no sideways overflow.
- `npm run ui -- --area shell`: 28 checks pass with the links in the tiles.
- Two screenshots (`out/theory.png` at 1000 px, `out/theory-phone.png`) were looked at. The first showed the citation
  numbers nearly invisible: links used `--pl-accent-ink` (text on an accent background); they now use `--pl-accent`.

## For L14b

- The section, the topics and the links are plain `<details>`/`<summary>` and `<a href>`: keyboard reachable as is.
  Check the focus ring of `.head` and the topics' summaries, the contrast of `.loc` (`--pl-ink-3`) and of the dotted
  `.term` links in High Contrast, and the equations' horizontal scroll boxes with axe.
- The theory follows the shell in the page; on a phone it is reached by scrolling past the shell's bottom bar.
