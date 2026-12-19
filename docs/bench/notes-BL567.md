# Step BL567: a window per trend, and Sizes as the cards' one design

The owner's answers of 2026-12-18 ([ui-combine-answers.md](ui-combine-answers.md), the last two sections; backlog
rows BL567 and BL568). Earlier steps: [notes-C7a.md](notes-C7a.md), [notes-C7b.md](notes-C7b.md),
[notes-C7c.md](notes-C7c.md). Module map: [modules-redesign.md](modules-redesign.md). BL568 (fitting the cards to the
screen's height, the size slider) is a later step.

## Sizes is the cards' design

- The experiments' option Sizes is the only card design: every Standard card has the strip under the display that
  folds away and the turn to a second side; the size switch (Compact, Standard, Detailed) always stands beside Look.
  "As now", the switcher and `?cards` are gone. A link with `?cards=…` opens the page as any other, and a visit
  that kept `bench.cards` in `sessionStorage` is ignored.
- `cardsMode.ts` became `cardPrefs.ts` (only the size and the per-card fold and flip, on the experiments' storage
  keys, so the owner's choices are kept) and `CardsSwitch.tsx` became `SizeSwitch.tsx`. The switcher's styles in
  `BenchTrend.module.css` and its words (`bench.cards.label|exp|help|none|trends|sizes`, `bench.trend.lenTool`) are
  gone in both languages. Standard's tooltip no longer says "The cards as they are".
- The trend lengths in Settings and the inspector are always shown (before only with `?cards`).
- howto.md: "Trying other cards" became "The cards' trends and sizes".

## Two windows

- `lib/bench/view/settings.ts`: `ViewSettings.trendBack` (minutes, 1 to 1 440, default **15**) beside `trend`
  (default **1**), both on the tool, model and instrument levels. `trend` keeps its name and is the window under the
  display, so settings saved before (one `trend` for both) load with it there and the turned side at 15 minutes; no
  version change was needed. `trendMinutes(s, key, name)`; `trendKeepMinutes(s, key)` is the longer of the two.
- Under the display (`trend`): Standard's strip, Detailed's panel and its figures (min, max, mean, rate), Compact's
  small line. On the turned side (`trendBack`): the side's plot, label and time axis.
- `InstrumentsView`: `TrendCore.setSpans(key → trendKeepMinutes)`, so memory follows the longer window. Each
  `TrendView` already drew its own `spanMs` from the newest reading back (`range`, `stats` and `columns` take a start),
  so the side's view gets `trendBack` and the strip's `trend`; no second ring and no change to `lib/trend/ring.ts`.
- `TrendLengthMenu` takes `heading` and `which`: the strip's and Detailed's label menus are "Trend under the display"
  (`data-testid` `trend-length-under`) and set `trend`; the turned side's is "Trend on the turned side"
  (`trend-length-back`) and sets `trendBack`, both on the instrument's own level. Settings' Display card: "How much
  the trends show" with two rows (`trend-tool`, `trend-back-tool`). The inspector: "This card's trend under the
  display" and "This card's trend on the turned side" (`data-own="trend"`, `data-own="trendBack"`), each with "Use the
  tool's setting (…)" first. "Instruments that differ" names each window.
- Memory with the defaults: every meter keeps 15 minutes (at 5 readings a second 4 500 readings in 8 192 slots, about
  131 KiB), a supply's four series 900 each (about 16 KiB a series); before, a minute (16.4 KiB a meter).
- On the turned side the 15 minutes fill from when the page opened, so for the first minutes its line is short at the
  right (cx2's thresholds on the side were lowered for it).

## Checks (Node 22.24.0)

- `npm run typecheck`, `npm run check:repo` (10 of 10) and `npm run build:export` (71 routes) pass. Unit tests:
  `settings.test.ts` one more (the defaults, an old `trend`, the longer kept, each window on its own level, odd
  values), `ring.test.ts` one more (a ring held for 15 minutes gives a 50 s window the same figures, range and columns
  as a ring of a minute).
- `check-c7.mjs` (`--c7`, cx1–cx14): cx1, cx4, cx5, cx7 and cx8 on the one design (no switcher; old `?cards` links;
  Detailed against Standard folded); cx9–cx12 with two windows (Settings' two rows and the core's span, the
  inspector's two rows, each label menu its own window, Detailed's figures narrowing to the minute while the core
  keeps the turned side's hour); new cx13 (the defaults: labels, axes, Settings, the core at 15) and cx14 (an old saved
  `trend` loads as the length under the display). `check-c7e.mjs`, `check-c7f.mjs` and `check-sensor.mjs` reload
  without `?cards` (keeping the chosen size); sn4 reads Detailed's own panel.
- Bench and `lib/trend` unit tests on Node 22: 379 of 379. Browser checks on the export served on 3067: `--c7` 17 of
  17, `--c7e` 17 of 17, `--c7f` 11 of 11, `--sensor` 13 of 13, `--deck` 55 of 55, `--k3` 11 of 11, `--g3` 15 of 15;
  `--looks` 10 of 11 twice (l8: Standard 5.41 % and 3.08 % of a core against the 3 % bar), then 11 of 11 twice
  (2.58 % and 2.38 %): BL561's noise. The full run, twice: 228 passed and 2 failed (l8 at 6.38 %, q7 below), then
  231 passed and 1 failed (l8 at 11.65 %, the laptop loaded); both stopped at the same place, g6's reload with the
  debug log on, whose wait for four cards with a value (10 s) ran out. g6 passes in `--g3` (15 of 15), `--c7 --g3`
  (29 of 29) and the full run's tail on one page, `--c7e --c7f --c9 --g3` (54 of 54), so it comes with the length of
  the whole run (its tab's files and load), not with this step's checks; for the coordinator to look at.
- q7 (step K3's "Which queries?") failed in the full run before any of this step's code was involved: BL566a put
  `...SENSOR_CONSOLE` into the meter's console list and the check read only quoted strings (26 listed, 19 read).
  `check-k3.mjs` now reads a spread from the driver file that exports it, in place; `--k3` passes.

## For the owner

Look at a Standard card with its strip open and turned (the side says "Last 15 min" and "−15 min"), the two rows in
Settings' Display card, and the two in a card's inspector. BL568 is next.
