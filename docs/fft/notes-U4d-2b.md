# Notes from step U4d-2b: the headline strip's meter view and compare to a reference (D38)

**Done**: milestones.md U4d-2b, the last part of the headline strip (**U4d done**). ▣ at the strip's end opens the
meter view: the strip's own tiles fill the stage in a grid in very large type; ▣ again, "Back to plot" or Escape give
the plot back as it was. With several datasets the strip (and the meter view) follow the analysed one, and a reference
dataset chosen in Customize… gives each tile its difference to that dataset's same figure, equal to the Compare tab's.

## 1. What the page does

- **The meter view.** ▣ (four corners, `fft-strip-meter`, `aria-pressed`) sits between Customize… and ▴. It turns the
  strip into a panel over the whole stage: a head line "Meter view of adc_12bit_coherent_diff.csv" (with "· vs B" when a
  reference is chosen), Customize…, ▣ (pressed) and "← Back to plot", then the tiles in a grid. A tile has the same
  label, value, unit, sub-line, limit verdict and colours as on the strip and still opens and flashes its home on a
  click; its ⋮ menu is not shown (Customize… in the head line does all it does). The plot stays mounted underneath,
  covered and `inert` with the rest of the stage, so its zoom, cursors and markers are exactly as they were when it comes
  back (checked on the plot's limits and cursors). Escape gives the plot back unless a dialog, menu, listbox or sheet
  has the focus (a Customize… panel open in the meter view closes first). The focus stays on ▣ in its new place.
- **No key.** The page has no central key table yet (U6, ux.md §8); M is taken (pin a marker) and no other letter is
  natural for "meter", so the toggle has no key of its own; Escape closes it. U6's key table may give it one.
- **Kept and undone.** `StripDoc.meter`, one undo entry each way ("Headline strip: meter view", "…: back to the plot"),
  under `ys.fft.strip.v1` and in the session; a reload opens in the meter view. The meter view and collapse exclude each
  other (`setMeter` clears `collapsed`, `setCollapsed` clears `meter`).
- **Compare: the strip follows the analysed dataset.** It already did: `HeadlineStrip` is given FftTool's `result`,
  the analysis of the active dataset, so making another dataset active in the Datasets section changes every tile to
  that dataset's figures (the harness checks them against the dataset's Compare row). Nothing was changed for it.
- **The reference** is chosen in one place, Customize… ("Differences to": None or each listed dataset, the analysed
  one marked "(shown)"; disabled with a line when only one dataset is open). Customize… is the strip's own settings and
  is not in the first load; the Compare tab stays a table of the datasets. One undo entry "Headline strip: differences
  to B" (the dataset's name), "…: no differences". `StripDoc.reference` is the dataset's id (kept in the key and the
  session); a reference no longer listed shows nothing until it is back (an undone removal brings it back).
- **The difference on a tile.** On the strip it is on the label's line, "SNR   Δ +16.48 dB" (the strip keeps its 76 px),
  with the reference named once under Customize…'s preset ("Δ vs ti_adc_4ch…", an ellipsis after 10 em, whole in the
  tooltips); in the meter view a line of its own under the sub-line, "Δ +16.48 dB vs ti_adc_4ch_mismatches.csv". The
  tile's tooltip says "Difference to B: +16.48 dB". A reference lacking the figure shows "Δ —" with the reason in the
  tooltip ("No difference to adc_12bit_coherent_diff.csv: Needs two-tone mode"); a figure in another unit ("it is in
  dBV"); while the reference is analysed "Analysing B…"; with the reference itself analysed "The reference". Tiles with
  no exact number (a "—" tile, the band's, the cycles, DC / peak-to-peak) show no difference. A limit is judged on the
  analysed dataset's value only, never on the difference.
- **The reference is analysed** as Compare does it (`useCompareResults`, each dataset with its own defaults): FftTool
  adds `selectStripRef` to the Compare tab's and the overlays' reasons to analyse the other datasets, and hands the rows
  to the strip, so the strip's difference and the Compare tab's numbers come from the same analyses.

## 2. The numbers

- `tileDelta(view, refView)` (lib/fft/stripView.ts) is the difference of the two exact numbers the tiles hold (D35:
  the metric's `value`, the Harmonics table's `dbc`, …) in the tile's unit: the dB family as dB with the row's two
  decimals (dBc − dBc, dBFS − dBFS), a prefixed unit with its prefix ("-8.533 MHz"), % with three significant figures
  (THD in %: the difference of the two percentages), bits and the rest with the decimals the tile shows; a sign on a
  non-zero difference. Numbers through lib/fft/format.ts (`fmtDb`, `fmtSi`, `fmtSig`, `fmtFixed`).
- Equal to the Compare tab's: on the 12-bit example against the audio record and the 4-channel interleaved record, the
  five Compare columns (SNDR, ENOB, SNR, THD, SFDR) give the strip's differences within the last shown digit (the strip
  takes the difference of the exact numbers, the table shows each rounded); e.g. THD −78.25 − (−114.44) = +36.19 dB.

## 3. The meter view's type

`meterLayout(w, h, tiles, lines)` tries every column count and keeps the one giving the largest value type that fits
every tile: the value in JetBrains Mono (0.6 em a character, line height 1.1), its unit at 0.42 after a 0.3 em space
(a unit of more than four characters, the floor's "dBFS per bin", on its own line under the number), the label at 0.3,
the sub-line and difference at 0.26 (never under 13 px). The grid's `--cols` and `--mf` are set outside React on
resize. On the 12-bit example (ADC preset, six tiles, both panels open):

| Window | Grid | Value type | Cap height (≈ 0.73 em) |
|---|---|---|---|
| 1440×900 | 2 × 3 | 96 px | ≈ 70 px |
| 1280×800 | 2 × 3 | 79 px | ≈ 58 px |
| 390×844 (phone, the stage between the top bar and the status line) | 2 × 3 | 32 px | ≈ 23 px |

On a desktop screen of about 0.27 mm a CSS pixel, 70 px digits are about 19 mm tall: readable from several metres (the
usual rule for signs is about 1 m of distance per 4 mm of height, so 4–5 m); 1280×800's 58 px digits about 16 mm
(about 4 m). The phone's 23 px digits are a few millimetres tall, for a phone on the bench a metre or so away; the
phone is width-bound (two columns of 183 px: one column would be height-bound at about 25 px). The label, sub-line and
difference are at least 13 px.

## 4. Checks

- Unit tests `lib/fft/stripMeter.test.ts` (11): the difference is the exact numbers' on every ADC figure and reads as
  the shown values' difference within the last digit; sign, THD in %, f₀'s prefix; "—" with the reason (two-tone, dBV
  against dBFS) and none on a "—" tile or the cycles; meter view and collapse exclude each other; a stored strip keeps
  both and names a bad one; the key (a plain strip written as before) and the session; a preset keeps them; labels and
  one undo entry each; EN and NB words; the meter grid fits at three sizes with two line counts.
- `npm run typecheck`, `npm run check:repo` (9 checks), `npm run build:export` (68 routes) pass. `npm test`: 1032
  tests, 1027 pass, 2 skipped; the 3 that failed were the plotter's timing tests (`lib/plotter/worker/sliced.test.ts`,
  `specFrame.test.ts`), run while another session held the CPU at 94–100 %, and both pass alone on a quiet machine;
  this step does not touch lib/plotter.
- `scripts/harness/fft`: `npm run check` **458 PASS**, 0 FAIL, 1 XFAIL (E2); its P50 rule (no native `<select>` in
  components/Fft) caught the first version of "Differences to", which is now the plotter's PlSelect. `npm run ui` whole
  against `next start` on 3030: **293 PASS, 0 FAIL, 0 XFAIL** (U4d-2a: 281), 12 new rows in area `strip`.
- `npm run perf` (5 runs, quiet machine): PASS 13, OVER 1 (B-OPEN-WAV), XFAIL 1, XPASS 1, SKIP 1; **B-JS 250.3 kB**,
  15 scripts (no new chunk split: the new code is in stripView.ts, HeadlineStrip.tsx and StripPopover.tsx; the first
  load gained only strip.ts's two fields, FftTool's `selectStripRef` and fftStore's `{ ...p }`); B-SETTING 215 ms,
  B-PAN 1.6 ms, B-HOVER 1.6 ms, B-PHONE 7.2 ms, B-START 256 ms. A sequential A/B against 6264de7a (9 runs each, the
  base built and measured first): B-SETTING 200 → 226 ms, B-OPEN-WAV 1.41 → 1.49 s, B-START 240 → 257 ms, all PASS in
  both. B-OPEN-WAV's analysis and B-SETTING's worker time are the worker's alone, which this step does not change, and
  moved by the same few percent, so the drift is the machine's (another session's browser checks ran on and off all
  day; under that load the base itself read B-SETTING 288 ms and B-OPEN-WAV 1.69 s, both OVER). B-OPEN-WAV was 1.61 s
  in the 5-run pass and 1.41–1.49 s in the A/B; U6 or the coordinator may want it measured again on a quiet machine.
- Harness `ui-strip-meter.mjs` (area `strip`, after the limits): 12 rows (see modules-harness-ui.md).
- Screenshots (scratchpad only, looked at): the meter view at 1440×900 with a failing SNR limit, at 1280×800 and at
  390×844; the strip with differences to a reference, Customize… with "Differences to", the meter view with differences.

## 5. For U6 and later

- Words: "Meter view", "Back to plot", "Differences to", "vs", "The reference" are new in English and Norwegian
  (fftStripView.ts and its Nb); U6's word pass should read them with the strip's others.
- Contrast: the difference is in the ink (600), "vs …" in `--pl-ink-3`; the meter view's verdict colours are the
  strip's. U6's contrast check should cover the meter view in the three themes.
- Keys: the meter view has no key (see §1); a U6 key table entry would be read by the toggle's tooltip.
- The meter tile's ⋮ menu is left out on purpose; a tile's unit, limit and place are set in Customize….
- BL309 (one shared strip component with the INL & DNL analyser) now covers the meter view and the reference too.
