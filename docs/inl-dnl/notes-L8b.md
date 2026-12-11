# Notes from step L8b (runs, logs and the pair compared)

## Built

- **Chart module** `lib/inl/chart/compare.ts` (display lists like `results.ts`, 4 unit tests in `compare.test.ts`):
  Runs (each counted run's INL on its own line, the pooled INL bold; or, with "Difference to pooled", each run's level
  minus the pooled level in the pooled line's LSB; the code × run map below on a diverging blue–vermilion scale with
  its legend, drawn as one filled path per colour bin), Drift (one code's visits at their clock times on the
  overview's clock, bars k·se with Student's t on n_eff − 1, runs as bands, the pooled level dashed with its bar;
  visits outside the runs faded and their bars left out of the range), Logs (every source's INL against its own codes,
  the pair's differential bold), Pair (P, N on P's codes and the differential overlaid or three panels side by side,
  stacked under 600 px; the common mode against code with its median and range band).
- **Page:** `components/Inl/CompareBox.tsx` (`useCompare`, the canvas box, hover, click and arrow keys), the four tabs
  in `ResultCharts.tsx` where a source offers them; `resultSources.ts` gives the pair source its `PairLinearity` and
  P/N colours; words `inl.cmp.*` in the new `lib/ui/i18n/inlCompare.ts`.
- **Coordinator's fixes:** LSB axes are plain decimals: L8a's result charts already asked for `fmt: 'plain'`; the SI
  ticks came from the settling chart (% and readings), now plain too; `axes` returns its labels and every chart
  carries `data-lsb-ticks`. The status note is one short paragraph (one line at 1440 px) with "What works" opening the
  full list (`inl.note.detail`).
- Drift with no code picked shows the code with the largest run-to-run spread and says so.

## Harness

`npm run ui` (Edge, `next build` + `next start -p 3028`): 187 checks pass in all six areas; the new area `compare`
(`ui-compare.mjs`) on the example, the owner's A0/B0 and 390×844:

- Owner A: Runs 2 long runs + pooled, the map 64 × 2 with 104 cells (the long visits); the difference view's largest
  difference between runs 0.9161 mV at code 31, equal to the core's `differences` (Checkpoint E: 0.92 mV at 31); B
  1.3497 mV, the pair 1.3618 mV, each equal to the core's. With three runs (the example) the chart's run-to-run
  differences equal the core's and the spread at one code can be larger (run 4 − run 2).
- Drift, code 31 of A: 4 visits, 3 in runs (one in each) and one outside every run, in time order; hover reads the
  visit's clock time. Logs shows A, B and A − B. Pair: common mode median −3.029935 V; side by side draws 3 panels.
- LSB tick labels plain on INL, Runs (both views) and Logs; the status note 16 px high (one line); the comparison tabs
  have no sideways overflow at 390×844.

## What L8c and L9 need

- L8c can add kinds to `CompareKind` (noise against level, up against down runs, limit lines) with the same pattern:
  data in `useCompare`, a layout of `ComparePanel`s, `drawLines` for code-axis lines. Limit lines belong in
  `drawLines` and results' INL/DNL beside the ±0.5/±1 guides.
- Up against down (F24): `runsData` already gives each run's level differences; a direction filter on `lin.runs`
  (the levels stage's `Run.direction`) is all the chart needs.
- L9 exports: `compareList(input)` with `LIGHT_THEME` and the words of `compareWords`.
- Leftovers: BL266 (Drift of the differential's matched visits), BL267 (runs on the pooled line, normalised
  differences), BL268 (Drift: pick a visit, several codes), BL269 (the map's scale in dark/High Contrast, a fixed scale).
