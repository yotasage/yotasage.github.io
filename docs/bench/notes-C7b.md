# Step C7b: the card experiments, part 2 (Trends, Sizes, a supply's lanes, checks, cost)
The owner's ideas: [ui-combine.md](ui-combine.md), "C7"; part 1: [notes-C7a.md](notes-C7a.md). `lib/bench` unchanged.

## The owner's two answers (2026-12-16), folded in

- **Both Fold and Flip.** The switcher is As now, Trends (`?cards=trends`: every card has the strip that folds away and
  the flip button) and Sizes (`?cards=sizes`: Trends and the size switch). `?cards=fold` and `?cards=flip` open Trends;
  a visit that kept `fold` or `flip` in `sessionStorage` gets Trends too. A card has one `TrendView` per panel shown
  (the strip and the turned side), both fed on the same live path.
- **A supply's voltage must show.** The volts were kept but drawn on their own min to max, so a flat 6.000 V sat in the
  middle under the amperes' line. Now volts have the upper lane (highest at the top left, lowest at the middle left)
  and amperes the lower (highest at the middle right, lowest at the bottom right), in the strip, on the turned side,
  in Detailed and in Compact's line. Each lane's scale spans at least **five counts of the display** (volts 5 mV,
  amperes 0.5 mA) **or 0.5 % of the value**, whichever is larger: a flat output is a flat line in the middle of its
  lane, the simulator's noise stays small, and a drop of a CV output (6.000 V to 5.8 V under a heavy load) is a clear
  step. A meter's line keeps its own lowest to highest, as in C7a.

## What changed

- **Sizes** (`SizeSwitch` beside Look, `card-size`, kept in `localStorage` `bench.cards.size`): Compact (the mark,
  the name, `CompactFront`: a meter's value, a supply's channels as two lines; a 30 px line without labels; the status
  word; no pins or file line; the actions in the ⋯ menu above Remove, `card-acts`; 200 px a card, at most 260 px, two in
  a row on a phone), Standard (as Trends), Detailed (the display, the strip always open, and a table of the minute's
  min, max and mean per series and the rate, from `TrendRing.stats`, written by `TrendView` on its draw: no render).
- **The look:** on the Screen look the strip, the turned side, Detailed's table and Compact's readout are dark in the
  display's own colours (reading amber, amperes the label white, stale grey); on the Standard look as before.
- `lib/trend/ring.ts`: `stats(start, out)` (readings, finite ones, min, max, mean, rate), one more test. Words (`bench.cards.trends`, `bench.size.*`, `bench.trend.min|max|mean|rate|figures|reading`) in English and Bokmål;
  C7a's `bench.cards.fold|flip|next|nextHelp` are gone.

## Checks (Node 22.24.0)

`npm run typecheck` and `npm run check:repo` pass; bench unit tests and `lib/trend`: 245 of 245; `npm run
build:export`: 71 routes. On the export served on 3066: `check.mjs` 173 of 174 (166 before plus cx1–cx8): l8 (each
look under 3 % of a core, without `?cards`) gave 3.17 % for Screen in the full run while the owner's dev servers ran;
alone it passes with 1.79 % and 1.30 %, so noise of the machine, not this step. `check.mjs --serial` 16 of 16.
`check-c7.mjs` (cx1–cx8, also `--c7`): the strip drawn (109 non-blank pixels), remembered over a reload, folded;
supply 1's CH1 volts lane 34 and amperes lane 32 pixels in the strip, 55 and 52 on the turned side, labels "6.000 V"
and "10.7 mA"; a turned card keeps 310 × 341; the switcher acts in 25–35 ms; Compact 260 × 188 against 310 × 341,
one row at 1000 px where Standard has two, two in a row at 390 px; Detailed's figures move (rate 5.0 /s for a meter,
1.0 /s for a supply); over 3 s of logging Detailed made 1 React commit for 14 readings and 69 trend draws (As now 0).
Looked at in Edge at 1366 × 768, 1920 × 1080 (light and dark, both looks, logging) and 390 × 844 (Compact, its menu).

## Cost
`check.mjs --cost`: 1366 × 768, four simulated instruments logging, CDP `Performance.getMetrics` over 20 s, two rounds; % of a core.

| Option | Task | Script | Layouts/s |
| --- | --- | --- | --- |
| As now (no `?cards`) | 3.1, 4.4 | 0.1, 0.2 | 8.4, 8.4 |
| Trends, every strip open | 3.6, 5.5 | 0.3, 0.4 | 8.8, 8.8 |
| Trends, every card turned | 3.1, 4.7 | 0.2, 0.3 | 9.3, 7.8 |
| Sizes, Compact | 3.3, 4.4 | 0.3, 0.3 | 7.6, 8.1 |
| Sizes, Detailed | 3.2, 7.3 | 0.3, 0.4 | 10.0, 11.4 |

All within the page's run-to-run noise but Detailed's second round: its figures add about two layouts a second.

## For the owner and C8

To judge: Trends, Sizes, the lanes and their least span, the dark panels on the Screen look. Compact leaves out the
file line and pins (actions in ⋯); Detailed's rate is of the first series (a meter's reading, a supply's CH1).
