# INL & DNL analyser: module map (the route, the theory and its tab)

Part of the page's module map ([modules-page.md](modules-page.md)), split in step V1d so that file stays under 40 kB:
the route, the theory and the Theory tab (P3, D49; the Theory panel of D33 before), the key map and the headline strip (D28).

- [pages/inl-dnl/main.tsx](../../pages/inl-dnl/main.tsx) (L6a): the route; `PageHead` (OG `public/og/inl-dnl.png`, made by `npm run ui -- --og`), `useDesignSystemPage` with the card's accent, `styles/PlotterTokens.module.css` as it is (its `plotterRoot` class on the root), registers the words through `lib/ui/i18nRegister/inl.ts`. L14a: `getStaticProps` loads `references.bib` with `loadReferences()` and hands the page only the `THEORY_REFS` entries; V1d: they go to `<InlTool references>`, which hands them to the Theory panel (P3: the Theory tab) (nothing below the shell but the site footer).
- [Theory.tsx](../../components/Inl/Theory.tsx) (L14a; V1d: the Theory panel's content; P3: the Theory tab's content, the part `theory` loaded when the tab first opens, never on idle): a `<div id="inl-theory">` (`data-testid=inl-theory`; until V1d a `<details>` below the shell, folded): intro, contents, seven topics as `<details id="inl-theory-<topic>">` (`data-topic`), each a list of blocks (`BLOCKS`: a paragraph's word key with its citations and their clause, section or equation; or a display equation by `KatexSpan`, `data-testid=inl-theory-eq`), the reference list from a `Bibliography` made on every render (`data-testid=inl-theory-refs`). A click on any `a[href^="#inl-theory"]`, the hash on load and `hashchange` open the section and the topic and scroll there; `useReplayHighlight` for the citations. Every claim's source: [claims.md](claims.md). P3 (D49): props `at`, `seq`, `focus`, `head` (the frame's Back and title); a grid of `.headArea`, the contents `nav` (`inl-theory-toc`: the seven topics and References `#inl-theory-refs`, the one in view marked `aria-current=location` by a scroll listener on the view; sticky on the left at 1024 px and up, a row of chips above the text below) and `.column` (`inl-theory-column`, at most 760 px, 14 px text: the intro, the topics open, the references `id=inl-theory-refs` last); an opening at a topic scrolls the view (`[data-theory-body]`) and focuses the topic's summary when `focus`; links the tab handles (`#theory`, `#inl-theory`, a topic) are left to useTheoryTab.ts, others (citations, References) move the view.
- [theoryTopics.ts](../../components/Inl/theoryTopics.ts) (L14a): `THEORY_TOPICS` (`lines`, `pooling`, `runs`, `bits`, `allan`, `adc`, `fullscale`), `THEORY_REFS` (the bib keys cited), `theoryId`/`theoryHref`, and which topic each short line links to: `tileTopic(k, assumed)` (summary tiles; offset and gain against an assumed line → `fullscale`), `adcTileTopic`, `hintTopic(key)`.
- [TermLink.tsx](../../components/Inl/TermLink.tsx) (L14a): a term as a dotted link to its topic (`data-testid=inl-theory-link`, `data-topic`), or with `about` a "More on …" link; used on the summary tiles' `dt` (ResultTiles.tsx), the ADC tiles (AdcBox.tsx) and each hint (HintList.tsx).
- [KeyMap.tsx](../../components/Inl/KeyMap.tsx) (L14b): the key map dialog (`data-testid=inl-keys`, `role=dialog`, `aria-modal`), opened from the toolbar's Keys button (`inl-keys-open`, `IconHelpCircle`) and from `?` outside a field (InlTool.tsx); `KEY_ROWS` is the one list of the page's keys in five groups (`data-key-group`: page, overview, charts, tables, panels; rows `data-key-id`); focus kept inside and given back by the plotter's `useDialogFocus` with Esc; styles in `styles/InlKeys.module.css` (a bottom sheet under 560 px); words in `lib/ui/i18n/inlKeys.ts`. V1a: row `fullscreen` (F) in the charts group. P4 (D51): rows `view-drag`, `view-right`, `view-axis` and `overview-box`, with the words `rightDrag` and `axisDrag` (lib/ui/i18n/inlLater2.ts and its Nb).
- [useDsTheme.ts](../../components/Inl/useDsTheme.ts) (L14b): the shown theme read from `html[data-ds-theme]` (a MutationObserver through `useSyncExternalStore`); in the draw effects' deps of ResultCharts, AdcBox, ArchBox, CompareBox, DriftBox and the settling chart, so a theme switch repaints the canvases from the new `--pl-*` tokens (Overview.tsx watches `data-ds-theme` itself).
- [styles/InlTheory.module.css](../../styles/InlTheory.module.css) (L14a): the theory (V1d: the panel's width, padded; equations scroll sideways on their own) and `.term`/`.about` for the links; `--pl-*` only. P3: `.view` (absolute over `.below`, scrolling on its own, `--pl-bg`), `.waiting`, `.head`, `.back`, `.title`, `.headArea`, the grid `.theory` (200 px contents and a column of at most 760 px, centred), `.contents` (sticky; chips below 1024 px), `.column`; V1d's frame in InlShell.module.css is gone.
- Theory words (L14a): `inl.th.*` in [lib/ui/i18n/inlTheory.ts](../../lib/ui/i18n/inlTheory.ts) (section, topic names, topics 1–4) and [inlTheory2.ts](../../lib/ui/i18n/inlTheory2.ts) (topics 5–7), registered (V6d) by `lib/ui/i18nRegister/inlTheory.ts`, which Theory.tsx imports, so they load with the theory (the title, `inl.th.about`, `inl.th.topicLink` and the `inl.th.short.*` names, shown before, moved to inlRail.ts), and listed in `lib/ui/translations.ts`. `lib/referencesIndex.ts` names `/inl-dnl/main` on the `/references` page.

- TheoryPanel.tsx and useTheoryPanel.ts (V1d, D33) were replaced in P3 by TheoryTab.tsx and useTheoryTab.ts (below); their lines as they were:
- (removed in P3) [TheoryPanel.tsx] (V1d, D33): the Theory panel's frame, in the main chunk: a non-modal `role=dialog` (`inl-theory-panel`, `aria-labelledby` its title, `data-topic`) drawn in the stage row over the Results rail, `width: max(480px, var(--inl-right))`, Full width (`inl-theory-full`, `data-wide`: covers the row) and × (`inl-theory-close`); on a phone fixed over the whole screen. The content is `Theory.tsx` by `next/dynamic` (`ssr: false`, "Loading the theory…" `inl-theory-loading`), so KaTeX and the bibliography load on the first opening. The focus goes to the title (`tabIndex=-1`) on each opening unless it is already inside; Escape inside the panel (`preventDefault`, so InlTool's Escape does not also clear the pick) or × closes it. Body `inl-theory-body` (`data-theory-body`) scrolls on its own; Theory.tsx scrolls it (never the page) to the topic asked for, opens that topic and focuses its summary, and handles in-page links inside (citations) the same way.
- (removed in P3) [useTheoryPanel.ts] (V1d): the panel's state (`open`, `at` {topic, seq}, `wide`), `show(topic, from)`, `close()`, `toggle(from)`; one document click listener catches every `a[href^="#inl-theory"]` (TermLink, the rail's "i" `inl-rail-info`, the hints' "More on …", the theory's contents) and opens the panel at its topic; `#inl-theory-<topic>` on load and on `hashchange` does too (`theoryHash`). The URL names the topic while open (`replaceState`) and drops it on close; the opener (the link, else what had the focus, never a link inside the panel) gets the focus back, else the title bar's `inl-theory-open`. Opened from InlTitleBar's Theory button (`inl-theory-open`, `aria-pressed`, hidden on a phone) and the phone bar's `inl-sheet-theory`.
- The headline strip: V1d's `Headline` (four figures under the chart below 1024 px) was replaced in H2a by the strip of phase 6 at every width: [modules-headline.md](modules-headline.md). On a phone InlShell.module.css gives the chart (`.stage > [data-fill]`) and the Sweep panel `calc(clamp(300px, 40vh, 360px) + 36px)` and the stage scrolls for the rest; the bottom bar has Setup, Results, Dock and Theory (P3: Setup, Results and Dock; Theory is the top bar's tab).
- Words (V1d): `inl.theory.*` (open, close, wide, narrow, loading) in [lib/ui/i18n/inlRail.ts](../../lib/ui/i18n/inlRail.ts); P3 replaced them by `inl.ws.*` (nav, analyser "Analyser"/"Analysator", theory "Theory"/"Teori", back "← Back to the analyser", short "INL & DNL") there and in inlRailNb.ts, and `inl.part.theory` in inl.ts/inlNb.ts.

- [TheoryTab.tsx](../../components/Inl/TheoryTab.tsx) (P3, D49): the Theory tab's frame, in the main chunk: rendered only while the tab shows, a `div` (`inl-theory-view`, `id=inl-ws-panel-theory`, `role=tabpanel` labelled by the Theory tab, `data-theory-body`, `data-topic`) over the analyser's place, holding the page's `main` (labelled by the title) while it shows; the head ("← Back to the analyser" `inl-theory-back`, a button calling `back()`; the title `h2#inl-theory-title`, `tabIndex=-1`) and Theory.tsx as the part `theory` (`part('theory', …, false)`: not fetched on idle, so KaTeX loads only when the tab opens), `PartLoading` until it is there. Opened at the top from a link, a hash or a session, the view goes to its top and the title takes the focus; at a topic the title holds it until Theory.tsx moves it to the topic.
- [useTheoryTab.ts](../../components/Inl/useTheoryTab.ts) (P3, D49; from useTheoryPanel.ts): `useTheoryTab()` → `{ ws, at {topic, seq, focus}, select, show, restore, back }`; module flags `theoryShown()` (read by InlTool's keys, paste and view keys, plotNotes.ts' keys, HeadlineStrip.tsx's meter Escape) and `sessionWorkspace()` (exportRun.ts' session file); `theoryHash` (`#theory`, `#inl-theory` → the top, `#inl-theory-<topic>` → the topic, else undefined), `sessionTopic`. The tabs (`select`) replace the hash (`#theory` or none) and keep the focus on the tab; a click on any `a[href^="#inl-theory"]` or `#theory` opens at its topic with one `pushState` entry (`history.state.inlTheory`) and remembers the link; inside the view a contents link replaces the hash. Returns: Escape (window keydown, not in a field or a dialog), `back()` and the Analyser tab go through `history.back()` when the pushed entry is current, so the browser's Back, which `popstate`/`hashchange` turn into a return, is one path; the focus then goes to the link (else the Analyser tab; after the tabs alone it stays on the tab) once the analyser's `inert` is gone. Next.js' router is told through `window.next.router.beforePopState` to leave these pops alone (else it routes to the page again and later replaces the entry); `next/router` is not imported (B-JS). The hash on load and on `hashchange`/`popstate` opens the tab (a reload keeps it); an entry pushed before a reload is not gone back through.

## The theory's figures (phase 9, T2 on; D66–D72)

- Theory.tsx (T2, D70): `BLOCKS` takes `{ fig: id }` blocks (topic 1: `anatomy` and `lines` after p3's equations, `sum`
  after p4's, `offsetGain` after p5; T3: `visits` after pooling.p1, `carry` after bits.p2's equation, `allan` after
  allan.p2's, `ramp` after adc.p2's two; T4: `nonMono` after lines.p6, `runTerm` after pooling.p4, `topBit` after
  runs.p4, `weights` after bits.p1's equation, `sine` after adc.p3's, `stepped` after adc.p6), each drawn through
  `LazyFig` (T4; Kit's `TimedFig` until T3); `FIG_NO` numbers the placed figures (those in `figViews.ts` `FIG_DRAWN`) in reading order by
  lib/inl/theory/figures.ts `figNumbers`; `withFigs` turns `{fig:<id>}` in a paragraph's words into a link "Figure n" /
  "Figur n" (`a[data-fig-ref]`, `.figRef`, `href=#inl-fig-<id>`); the in-page link handler opens a folded topic
  (`details.open`, its toggle keeps `closed` in step), then scrolls the view to the figure and focuses it. T4: a link to
  a figure calls `requestFig` first (its chunk loads at once), and `holdPlace(el, body)` keeps the target where it landed
  for 1.5 s while the column changes size (a ResizeObserver on `inl-theory-column`; stopped by wheel, touch, key or
  pointer).
- [theoryFig/Kit.tsx](../../components/Inl/theoryFig/Kit.tsx) (T2, D67, D68): draws a `FigData` as inline SVG. `Fig`
  (T4: a fragment of the panels' wrapping row, `controls` and `Caption`; the `<figure>` is LazyFig's), `Caption`
  (`<figcaption>` "Figure n. " + the `cap` words, also the placeholder's), `Panel` (title from `panel.key` above an SVG
  `viewBox 0 0 340 220`, `role=img`, `aria-label` the `alt`/`altA`/`altB` words; `altKey`), `Panels`, `StaticFig`,
  `Axes` (frame, horizontal grid unless the plot has a zero line, X tick marks, tick labels by `tickText` 10 units
  mono, rotated Y and centred X axis words, the zero line), `Mark` (path or circle, class by role, `data-role`, colour
  `--k` from `c` → `var(--fig-c<c>)` or a tone → accent, bad, ink-3, ink), `Label` (`<text data-label=<key>
  data-v="name=value …">`, always ink or ink-2 so it reads 4.5:1), `ItemView`, `Stairs`, `Bars`, `Brace`, `Arrow`,
  `useFigWords(fig)` → `{ loc, t, w(key, vals), v(key, vals) }`, `usePaletteVars()` (`DEFAULT_PALETTES[theme]` in the
  analyser's log order, slots 4, 5, 2, 6, 0, 1, 3, 7, by `useDsTheme`). T3: `FigStart` and `FigEnd` around a view (T4:
  rendered by LazyFig); the first time, `FigEnd` writes the User Timing measure `inl-fig:<id>` (the render of the view's
  subtree with its data, React rendering depth first), which area `theoryfig` checks (D72: under 30 ms).
- [theoryFig/LazyFig.tsx](../../components/Inl/theoryFig/LazyFig.tsx) (T4, D72): `LazyFig({ id, no })` renders the
  `<figure id="inl-fig-<id>" data-no tabIndex=-1>` (the palette as `--fig-c0…7`; `data-fig` once drawn, `data-fig-wait`
  and `aria-busy` before), the same element for the placeholder and the figure. An IntersectionObserver on
  `[data-theory-body]` with `rootMargin: 100% 0px` (a screen ahead, above and below; a folded topic's figures have no
  box until it opens) calls `requestFig(id)`: the figure is wanted and its group's chunk (`FIG_GROUPS[mod]`) loads
  once, marked `inl-fig-load:<mod>` (User Timing, how area `theoryfig` tells the part `theory` from the figures'
  chunks); a figure is drawn when wanted and its view is there, so a group's other figures wait for their own turn. A
  module store (`views`, `wanted`, `groups` loading/failed, `useSyncExternalStore`). `Placeholder`: per panel the title
  and an empty SVG of the view box, a slider's controls as first drawn (`inert`, `aria-hidden`, disabled range), the
  caption, all from lib/inl/theory/figHeads.ts; "Drawing figure …" (`.ghostWait`, after 150 ms) or the failure
  (`.ghostFailed`, `role=alert`; the next request tries again) over the panels.
- [theoryFig/FigLines.tsx](../../components/Inl/theoryFig/FigLines.tsx) (T2; T4: `FigNonMono`; T5: `FigDacAdc`): `FigAnatomy`, `FigLinesPair`, `FigSum`
  (D71: its own `useState` of the slider step, `sumFig(i / 20)`; a labelled `<input type=range>` `inl-fig-sum-slider`
  with `aria-valuetext` "{delta} LSB"; `<output aria-live=polite>` `inl-fig-sum-readout` with the readout and
  "Monotonic" / "Not monotonic at code n" in --pl-bad); `FigOffsetGain` (T3, static).
- [theoryFig/FigPool.tsx](../../components/Inl/theoryFig/FigPool.tsx) (T3): `FigVisits` (static, `visitsFig`); T4:
  `FigRunTerm`, `FigTopBit`; T5: `FigBlocks`, `FigNormalise`. [FigBits.tsx](../../components/Inl/theoryFig/FigBits.tsx) (T3): `FigCarry`; T4: `FigWeights`.
  [FigNoise.tsx](../../components/Inl/theoryFig/FigNoise.tsx) (T3): `FigAllan` (both panels with `xGrid`, log X); T5:
  `FigResolution` (static).
- [theoryFig/FigFullScale.tsx](../../components/Inl/theoryFig/FigFullScale.tsx) (T5): `FigBit0`, `FigLsbDef` (static), the
  lazy group `fullscaleFig` of their own (topic 7).
- [theoryFig/FigAdc.tsx](../../components/Inl/theoryFig/FigAdc.tsx) (T3, D71): `FigRamp`, the samples slider
  (`inl-fig-ramp-slider`, 0…6 over `RAMP_SAMPLES`, `aria-valuetext` "{n} samples") and `<output aria-live=polite
  aria-busy>` `inl-fig-ramp-readout` (measured max |DNL| at its code, the true one, the largest DNL error, β₉₉). State
  `want` (the slider) and `shown` (the figure): a position cached in adcFig.ts (`rampReady`) is shown at once, another
  counted in slices (T6: one frame, then `rampCount(want, 12 ms)` per task, the share shown at most every 100 ms through a MessageChannel until done, so
  frames paint between them), while `[data-label=busy]` "Counting {n} samples … {pct}%" (and ", about {left} s left"
  past a second, from the rate so far; words `busy`, `busyLeft`) fades in after 150 ms over the stale readout (CSS
  `.wait`, `.stale`; opacity only). T4: `FigSine`, `FigStepped`.
- [theoryFig/figViews.ts](../../components/Inl/theoryFig/figViews.ts) (T2; T4 lazy): `FIG_DRAWN` (the ids with a view)
  and `FIG_GROUPS`, per `FigModule` an `import()` of its Fig*.tsx (with `@ts-expect-error` TS2835) giving its views by
  id: linesFig → FigLines, poolFig → FigPool, bitsFig → FigBits, noiseFig → FigNoise, adcFig → FigAdc, fullscaleFig → FigFullScale (T5). T5: all twenty figures drawn. Each group is its own chunk with its data module and the engine it reaches.
- [styles/InlTheoryFig.module.css](../../styles/InlTheoryFig.module.css) (T2): `.fig`, `.panels` (wrap, centred,
  12 px gap), `.panel` (flex 1 1 300 px, at most 400 px), `.panelTitle`, `.svg` (--pl-canvas, --pl-line border),
  `.cap`, `.no`, the axes' `.frame .grid .tickMark .tick .axisLabel`, one class per role, `.muted`, and the controls
  (`.controls .control .value .readout .good .bad`, T3 `.wait .stale` with `figWaitIn`/`figWaitOut`), T4 the
  placeholder's `.ghostPanels .ghostWait .ghostFailed`; `--pl-*` only.
- Words: [lib/ui/i18n/inlTheoryFig.ts](../../lib/ui/i18n/inlTheoryFig.ts) (EN and NB: `inl.th.fig.no`, `.ref`, and per
  figure `cap`, `alt`/`altA`/`altB` and the data's keys; sum adds `value`, ramp `value`, `busy`, `wide2`; 21 kB after
  T3), registered with the theory's words by
  lib/ui/i18nRegister/inlTheory.ts and listed in lib/ui/translations.ts. T4: part 2,
  [inlTheoryFig2.ts](../../lib/ui/i18n/inlTheoryFig2.ts) (`inl.th.fig.drawing`, `.failed`, and nonMono, runTerm, topBit,
  weights, sine, stepped; T5: dacAdc, blocks, normalise, resolution, bit0, lsbDef; 29 kB after T5), registered and listed the same way. `lib/inl/theory/words.test.ts`: placeholders name registered figures, the same in EN and NB, and every word a
  drawn figure uses is there with the same `{name}`s.
