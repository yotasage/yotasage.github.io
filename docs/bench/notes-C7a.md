# Step C7a: the card experiments, part 1 (trend core, switcher, Fold, Flip)

The owner's ideas: [ui-combine.md](ui-combine.md), "C7". `lib/bench` unchanged; module map: [modules-redesign.md](modules-redesign.md).

## The trend core

- `lib/trend/ring.ts` (framework-free; `ring.test.ts`, 3 tests): `TrendRing`, one quantity's readings in two
  `Float64Array`s (1 200), newest first by `k`; `push` keeps only newer readings, NaN kept as a gap; `within`, `range`.
- `components/Bench/trend.ts`: `trendCore(bus)`, the page's one `TrendCore` (made as the Instruments view mounts, so
  the minute is kept whatever is shown), takes each new live map once: a meter's value, a supply's U1, I1, U2, I2
  (an output that is off: NaN). `rings(key)`: a meter's one ring or a supply's four.
- `TrendView` (one per card, only while a trend is shown): `configure(…)` and `attach(panel)` after each render;
  `stale` and `request()` on the card's live path. Views asked for are drawn in one `requestAnimationFrame`, only
  while active (Fold open, Flip turned) and in sight (`IntersectionObserver`; sizes from a `ResizeObserver`), again
  at most every 250 ms without a new reading; no React render per reading. Drawn as Opus's (a gap over 3 s or a NaN
  breaks the line, a dot on the newest; not live, i.e. stale, paused, lost or gone, dashed, grey, no dot, grey
  labels). Min and max labels: a meter's at the right (its own `ReadingFormat`); a supply's plot per channel has
  volts in ink (labels left) and amperes in blue (labels right), each on its own scale. Colours: `--bn-*` tokens
  through `--tr-a`, `--tr-b`, `--tr-s`, read every 2 s (light, dark, high contrast follow).

## The switcher

`components/Bench/cardsMode.ts`: `?cards=fold|flip` (anything else, `sizes` for now included, is "As now") read on
load and kept in `sessionStorage` `bench.cards`; without either the page is as it was and no switcher is shown (the
harness runs that way). `CardsSwitch.tsx` (`bench-cards-switch`, buttons `data-cards`, `aria-pressed`): "EXPERIMENT"
(its tooltip says it is not final and kept for the visit), As now, Fold, Flip, and Sizes disabled with "next step";
at the Instruments view's lower right (left of an open inspector), in the flow above the cards on a phone. Words in
`lib/ui/i18n/benchFrame.ts` (`bench.cards.*`, `bench.trend.*`, English and Bokmål).

## The options

- **Fold:** under every card's display (both looks, meters and supplies) a row "LAST MINUTE ⌄" (`trend-fold`,
  `aria-expanded`) opens a 64 px strip (a supply's two channels side by side). Folded by default; per card, remembered
  in `localStorage` `bench.cards.fold`. The cards of a row keep one height (the grid stretches them): a folded card's
  spare room sits above its actions, which read well at 1366 × 768 (four cards, the reading's digits unchanged) and
  1920 × 1080; the row grows by the strip.
- **Flip:** a button with the trend icon before Details (`trend-flip`, `aria-pressed`, tooltip "Turn to the last
  minute" / "Turn back to the display") turns the display to its second side, the trend in the display's own shape
  (the card keeps its size), and back: a 420 ms turn about the vertical axis, none under reduced motion; the hidden
  side is `inert`. Per card, for the visit (`sessionStorage` `bench.cards.flip`).

## Checks (Node 22.24.0)

`npm run typecheck` and `npm run check:repo` pass; the bench unit tests and `lib/trend/ring.test.ts`: 244 of 244
(241 before); `npm run build:export`: 71 routes. On the static export served on 3066 (no `?cards`): `check.mjs` 166 of
166, `check.mjs --serial` 16 of 16. Cost at 1366 × 768, four simulated instruments logging, CDP `Performance.getMetrics`
over 20 s, two rounds (main-thread task time, % of a core): As now 3.1 and 4.5, Fold with every strip open 5.8 and
4.7, Flip with every card turned 5.6 and 5.3: about 0.2 to 2.8 points more, within the run-to-run noise of the page
(script alone +0.1 to +0.3; layouts per second unchanged, about 8.5). Looked at in Edge at 1366 × 768 and
1920 × 1080 (light, dark, high contrast, logging; a paused meter's dashed line) and 390 × 844; the turn animates
(rotateY over 420 ms) and is instant under reduced motion.

## For C7b

- Sizes: add `'sizes'` to `CARDS_BUILT` in `cardsMode.ts` (the switcher enables it). Compact can take a
  `TrendPanel` (or a smaller variant) and a `TrendView` as Fold does; Detailed's min, max, mean and rate can read
  `TrendCore.rings(key)` (add a mean over the window to `TrendRing` with a test).
- A supply whose V and A are both flat draws the two lines on one level (the blue over the ink); the labels say both.
- No harness check of the experiments yet: C7b adds them and each option's cost (as `l8` does for the looks).
