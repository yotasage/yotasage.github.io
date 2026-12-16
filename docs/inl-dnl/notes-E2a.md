# INL & DNL analyser: notes of step E2a (chart inputs from the session: results, ADC, the report)

Step E2a of [milestones-7.md](milestones-7.md) (D83). Module map: [modules-export-tab.md](modules-export-tab.md).

## What was built

`components/Inl/export/inputs/` (plain TypeScript, no React): `words.ts` (`resultsWords`, `compareLabel`,
`polyLabel`), `results.ts` (`resultsParts`, `resultsInput`), `adc.ts` (`adcChartWords`, `AdcLook`, `adcInput`, moved
from adcFigure.ts) and `facts.ts` (`sourceFacts` for E1's catalogue). ResultCharts.tsx keeps one `useMemo` of
`resultsParts` (series, comparison, carries, fits) and draws `resultsInput` with its pick and hover spread over it, for
the screen, the figure slot and the Python input alike; reportInput.ts draws its INL and DNL charts with `plain`;
AdcBox.tsx and adcFigure.ts `adcFigureBuild` use `adcInput`. The code was moved, not rewritten: every chart draws the
same list as before.

Check: `lib/inl/export/inputs.test.ts` on `lib/inl/export/sessionFixture.ts` (a session filled by the worker core in
Node: the owner-like synth pair and the core's ADC fixture logs, analysed with `settingsFor`): 80 Default SVGs (every
results kind of A − B, A and B with no options and with every option, the report's plain INL and DNL, with and without
the drift model, and both ADC kinds of `adc-sine` and `adc-in` with and without looks) equal the SHA-256 in
`inputs-svg.json`, recorded first from the base commit (d2cfe1ef) by a scratch copy of ResultCharts' figure input,
chartsOf and adcFigureInput as they were; and the facts of every source through `kindsFor`. Node 26 and Node 22.

`scripts/harness/inl/ui.mjs` reads the port from `INL_UI_PORT` (default 3028); no other harness script names 3028.

## What E2b and E5 use

- **Words are the page's `t`**: the builders take `t` itself (a pure function of the key), not a words object made per
  language; that kept the first load small. Put a family's words in `words.ts` only when the page's first load already
  carries the family; words of a lazy part go with that part (adc.ts), as B-JS needs.
- **Parts and input apart**: `resultsParts(src, { interval, poly, beforeAfter, plain? }, t)` once per source and
  options (the costly part), then `resultsInput(src, kind, { guides, view, style, names }, t, parts)` per kind; the
  builder takes `(theme, width, height)` like the ADC one, so `figureBlob`'s `build(theme, size)` wraps it.
- **Screen = figure**: a component spreads `{ ...build(theme, w, h), pick, hover }`; the object's keys keep the old order.
- **The fixture**: `sessionFixture({ drift: true })` shows the drift model's table (every source has `other`);
  the drift model and bit weights are always fitted, Allan curves are not (the synth log is short), no auxiliary log.
  E2b adds its kinds to `inputs.test.ts`: record their "before" hashes first from the base commit with a scratch test
  (as here), then move the code.
- **Facts**: `sourceFacts` orders DAC sources (pair first), ADC logs, the Sweep (`SWEEP_ID`), then a settling chart per
  DAC log with edges. The Sweep's lanes count is a stand-in (logs + the pair); E2b's sweep.ts may refine it.

## B-JS

116.113 → 116.208 kB (+0.095). The first version (a words object per language, separate memos, a plain branch) was
+0.31 kB: results.ts and words.ts are shared by the first load and the lazy report, so Turbopack hoists them into a
module group of their own (with archMarks and ResultTiles), where the old inline code compressed better inside
ResultCharts'. Trimmed by: one parts memo, `t` as the words, no default parts, the plain chart through the same
object (`poly: []` and no view where the old report had neither key: the same list, as the test checks). Check-bjs measures the gzip per
chunk; module boundaries cost more than raw bytes suggest.

## Left for later

- `facts.ts` is not imported by the page yet (E5a's provider). Its Sweep lanes and settling steps are first guesses
  from the session (BL487's provider move takes the catalogue list too).
- The report's charts still read the trace looks from `x.edit.plots` (the Analyser's looks); the Export tab passes its
  own `style` and `names` (E3).
- The settling chart, comparison, architecture, drift and Sweep inputs are E2b's.
