# Step C7c: how much a trend holds
The owner's request (2026-12-16; [ui-combine-answers.md](ui-combine-answers.md), "C7"). Parts 1 and 2: [notes-C7a.md](notes-C7a.md), [notes-C7b.md](notes-C7b.md). `lib/bench` outside `view/` unchanged.

## What changed

- **The length:** 1, 5, 15, 30 or 60 minutes, or Custom… (a number in minutes or hours, 1 minute to 24 hours; out of
  range it is refused in place, `aria-invalid`). A view setting `trend` (minutes) in `lib/bench/view/settings.ts`
  (default 1; older saved settings load with 1; odd values dropped), so it has the tool's level, the model's and the
  instrument's like the look. Shown only with `?cards` (As now is unchanged): Settings' Display card ("Length of the
  trends", `trend-tool`), the inspector ("Length of this card's trend", "Use the tool's setting (…)" first), and the
  trend's label as Fable's Popover (`trend-length`) in the fold row, on the turned side's head and in Detailed's head.
  "Instruments that differ" lists an own length. Words in `benchFrame.ts` (English and Bokmål): "Last minute",
  "Last 15 min", "Last hour", "Last 2 h" (Bokmål "Siste 2 t"); each plot's lower left says its span ("−15 min").
  `components/Bench/TrendLength.tsx` holds the words, the picker and the menu. The fold row is now the label's menu,
  then the fold button (`trend-fold`, the chevron) over the rest of the row.
- **The core:** `TrendCore.setSpans(key → ms)` (from `InstrumentsView`, on every settings change): each instrument's
  rings keep its own length (its own, else its model's or the tool's). `TrendRing` (rewritten): times and values in two
  `Float64Array`s as a ring from 256 slots, doubling as needed (at most 2^21), readings older than the length dropped on
  each push; `setSpan` shorter drops at once and shrinks the arrays; a summary per block of 64 (min, max, sum, finite
  count, break). **Memory per series** (16 B a slot + 26 B a block, slots a power of two): a meter at 5 rows/s,
  1 h = 18 000 readings in 32 768 slots, **525 KiB**; 24 h = 432 000 in 524 288, **8.2 MiB**. A supply at 1/s: 1 h
  134 KiB, 24 h 2.1 MiB per series (four series). Back to a minute the meter's ring is 1 024 slots, 16.4 KiB.
- **Drawing:** a window with more than two readings a pixel column is drawn as one min–max pair per column
  (`TrendRing.columns`, one pass, whole blocks from their summaries), joined last to first, the pair only where it
  spans a pixel; up to two a column it is drawn reading by reading as before. Stale, paused, lost, the lanes and least
  spans unchanged. Without a new reading a long span is drawn again only when it has moved a pixel (≥ 250 ms).
- **Detailed's figures** (min, max, mean, rate) cover the chosen length from the block summaries (no cost per reading).
- On the simulated bench (`#sim…`) the core is `window.__benchTrend` for the harness (filling an hour); never otherwise.

## Checks (Node 22.24.0), as narrowed by the owner during the step

Ran: `npm run typecheck` and `npm run check:repo` pass; bench unit tests and `lib/trend`: **251 of 251** (245
before; `ring.test.ts` 8, among them growth and trimming, a shorter length, per-column min–max against a plain pass,
and the long window's figures; `settings.test.ts` one more); `npm run build:export` (71 routes); `check.mjs --c7` on
the export served on 3066: **15 of 15** (a1, a2, cx1–cx12, a4). New: cx9 (Settings' tool length, custom 2 h, 25 h
refused, kept over a reload, labels and axis "−2 h"), cx10 (the inspector's own length, listed as differing), cx11 (a
supply's label menu: 30 min in 20 ms, stays open, Escape closes, works on the turned side), cx12 (an hour of meter 1
filled through the core with a one-reading spike 25 min ago: the spike in the canvas's top quarter at 58 %, the line
reaching the left edge; Detailed's max equals the strip's, rate 5.00 /s; back to a minute the ring gives its room back).
Before the owner's narrowing, on the same code but the last draw tweaks: the full `check.mjs` gave 177 of 178 (l8,
each look under 3 % without `?cards`, 4.23 % under load from other sessions; alone it passed with 2.95 % and 2.21 %),
`check.mjs --serial` 16 of 16. Skipped by the rule after the tweaks: the full run, `--serial`, `--cost` again.

## Cost

A full 60-minute meter plot (274 columns, 18 000 readings) takes 0.30 ms per draw (median, 0.70 ms at most, cx12, in
the page); `columns` alone on Node 22: about 0.2 ms for an hour of a meter, 0.02 ms for a supply's series, 0.19 ms
for a day of a meter (`range` + `stats` 0.004 ms for an hour, 0.065 ms for a day). `check.mjs --c7 --cost` (20 s, two
rounds, % of a core, the machine loaded by other sessions, so all higher than C7b's table): As now task 10.2 and 11.0
(script 0.5); Trends with every strip open 12.8 and 12.9 (script 0.8); the same at 60 minutes with every instrument's
hour filled (1.54 MiB in the core) 15.9 and 14.4 (script 3.3 and 2.7). That run was before the last two savings (the
pair only where it spans a pixel, idle redraws once a pixel), not measured again by the rule.

## For the owner and C8

To judge: the label's menu in the fold row, the time axis' "−15 min", the custom length. Compact's small line follows
the length but has no label (set it in the inspector). A longer length fills from the readings held since the page
opened (the menu says so); the trend is not kept over a reload.
