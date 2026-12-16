# Notes from step U4d-2a: the headline strip's limits and collapse (D38, D39)

**Done**: milestones.md U4d-2a. A tile of the headline strip can carry a limit (≥ or ≤ a value in its unit) and shows
pass or fail in colour with a symbol and a word, the limit in its sub-line; the strip collapses to a thin bar with one
click and its tab brings it back; the shell's and Compare's plot-share rows are D39's two rows (≥ 55 % of 1440×900 with
both panels open and the strip shown, ≥ 60 % with it collapsed), and both pass. The meter view and compare to a
reference are U4d-2b's.

## 1. What the page does

- **Setting a limit.** A tile's ⋮ menu starts with "Limit": ≥ and ≤ (the figure's sensible side pressed first), a field
  for the value in the tile's unit with the unit beside it, Set (or Enter) and, once set, Remove the limit. In
  Customize… each ticked figure has a "Limit…" button that opens the same editor under its row and shows the limit once
  set ("≥ 72.0971 dB"). A number that is not one says "Type one number in dB". A tile showing "—" offers no field: "A
  limit can be set while the figure has a value" (and Remove, if it has one).
- **The tile.** With a limit the tile has the status colour as its border, a 3 px stripe down its left and a tint
  (`--pl-good`/`--pl-good-soft`, `--pl-bad`/`--pl-bad-soft`), and its sub-line reads "✓ Pass ≥ 80 dBc" or "✗ Fail ≥ 80
  dBc": the symbol in the status colour, the word in the ink (so it reads in Light, Dark and High Contrast; the green
  of Light is under 4.5:1 as text), never colour alone. The tile's own sub-line ("H3 at 35.8 MHz") moves to its title,
  which also says "Pass, limit ≥ 80 dBc". A pair names the number the limit is on ("IMD3 ≤ -70 dBc", "OIP3 ≥ 30 dBm").
  A tile showing "—" shows neither pass nor fail, only its reason. A limit in a unit the tile no longer has (set in
  dBFS, then the full scale cleared: dBV) reads "Limit ≥ -3 dBFS: not in this unit" with no verdict.
- **Collapse.** ▴ at the strip's end (after Customize…) collapses it: a 6 px bar across the stage with a tab hanging
  from its left end over the empty corner of the plot's title band, "▾ Headline figures", and with limits "✗ Limits: 1
  of 3 fail" or "✓ Limits: 3 of 3 pass". The tab brings the strip back; the focus goes to the control that undoes the
  click. On a phone the bar is a row of its own with a 40 px tab (the plot's title there is as wide as the screen).
- **Undo.** Each is one worded entry: "Headline strip: SNR limit ≥ 72.0971 dB", "…: SFDR without a limit", "…:
  collapse", "…: show". A unit change (THD in %) is the existing "…: THD in %".
- **Kept** with the strip: `ys.fft.strip.v1` (`{ v: 1, tiles, collapsed? }`, no new version: the fields are optional and
  a U4d-1 reader drops them) and the session record. Picking a preset keeps the limits of the figures it shares, and a
  limit does not make the strip "Custom" (the preset is about which figures and units).

## 2. The limit model (lib/fft/strip.ts, lib/fft/stripView.ts)

- `StripTile.limit = { dir: 'ge' | 'le', value, unit }`, the unit the tile had when it was set; `StripDoc.collapsed`.
- **Judged on the exact number** the home holds, never the rounded text: `TileView.exact` is the metric's `value` (SNR
  72.09712087084903 while the tile shows 72.10), HD2/HD3 the Harmonics table's `dbc`, f₀'s level `tone.dbfs` (or
  `dbv`), the RMS `stats.acRms`; THD or THD+N in % is the row's dB turned into % (`100·10^(dB/20)`, THD's positive-dB
  convention with its sign turned). The comparison is in the limit's own unit (`judge`), so a limit equal to the value
  passes for ≥ and ≤.
- **Units.** `limitUnit` is the row's unit (dB, dBc, bits, dBm, "dBFS per bin" for the floor, dBFS/dBV for f₀'s level),
  "%" for THD/THD+N in %, and the SI base of a prefixed figure (Hz for f₀, Vrms for the integrated noise, s for jitter,
  J/step for Walden's FoM, V for the RMS): "21.4 MHz" is typed and kept as 21.4e6 Hz. THD and THD+N convert between dB,
  dBc and % (`convertValue`, `limitIn`: THD's dB is the positive convention, so ≤ -60 dBc reads ≥ 60 dB and ≤ 0.1 %);
  any other change of unit leaves the limit "not in this unit" (verdict `na`).
- **Defaults** (`defaultDir`): ≥ for SNR, SINAD, ENOB, SFDR, the worst non-harmonic spur (a positive dBc like SFDR),
  OIP3, Schreier's FoM, f₀ and its level, RMS; ≤ for THD, THD+N, the noise floor, HD2, HD3, IMD3, the interleaving spur,
  the integrated noise, jitter and Walden's FoM; THD in the positive dB convention ≥.
- **No limit** on the band power and band SNR (they come and go with cursors A and B), the cycle count and "DC offset /
  peak-to-peak" (two different quantities).
- Typed values (`parseLimit`): a plain number for the dB family, % and bits ("-80", "−80 dBc", "0,5"); with an SI prefix
  for units that take one ("21.4M", "21.4 MHz", "10 fJ/step"); spaces between digits allowed. A number typed in full is
  that number, so the harness types `String(exact)` and the next double either side.

## 3. The plot's share (D39)

| 1440×900, both panels open | Plot (canvas) share | Rule |
|---|---|---|
| strip shown (76 px) | 55.2 % (988 × 724) | ≥ 55 % |
| strip collapsed (6 px bar) | 60.5 % (988 × 794) | ≥ 60 % |
| Compare, dock closed, strip shown | 55.2 % | ≥ 55 % |
| Compare, dock closed, strip collapsed | 60.5 % | ≥ 60 % |
| both panels closed | ≥ 75 % (unchanged row) | ≥ 75 % |
| 390×844 strip shown / collapsed | 67.4 % / 70.7 % | ≥ 60 % |

Without any strip the canvas is 61.0 %; each pixel of a bar costs about 0.076 %, so a bar of its own above the plot
could be at most 12 px for 60 %: hence the 6 px bar with the tab over the title band's empty corner. Compare's P45 row
also measured "the plot fills its stage" against the whole stage since U4d-1 (86.3 %, failing unseen behind the share);
it now measures the stage under the strip (100 %).

## 4. Checks

- Unit tests `lib/fft/stripLimit.test.ts` (16): ≥ and ≤ at the exact value and the next double either side on 13
  figures (SNR, SINAD, ENOB, SFDR, THD, THD+N, the floor, f₀, its level, HD2, HD3, RMS, integrated noise); judged on the
  exact value, not the rounded text; THD in %; a "—" tile shows neither; IMD's limit on IMD3; the conversions and their
  direction; a unit change converts (same verdict); dBFS → dBV says it does not apply; typed values; the defaults; the
  limit's words; a stored strip keeps limits and collapsed and drops only a bad limit; the key and the session; a limit
  keeps the preset and a preset keeps shared limits; the labels; one undo entry each; EN and NB words.
- `npm run typecheck`, `npm test` (1021 tests, 1019 pass, 2 skipped; once, under another session's full CPU load, the
  plotter's `sliced.test.ts` timing test failed and then passed alone), `npm run check:repo`, `npm run build:export` (68
  routes) pass.
- `scripts/harness/fft`: `npm run check` **458 PASS**, 0 FAIL, 1 XFAIL (E2). `npm run ui` whole against `next start` on
  3029: **281 PASS, 0 FAIL, 0 XFAIL** (U4d-1: 265 PASS, 2 FAIL). The two FAIL rows became D39's four rows, all PASS:
  `shell` "≥ 55 % … strip shown" (55.2 %) and "≥ 60 % … collapsed" (60.5 %), and `compare` P45 the same pair. Area
  `strip` has 13 new rows from `ui-strip-limits.mjs`.
- `npm run perf` (5 runs): PASS 14, OVER 0, XFAIL 1, XPASS 1 (B-LONG-PDF), SKIP 1; **B-JS 250.3 kB**, 15 scripts;
  B-START 222 ms. The machine was under another session's load for part of the day (one 5-run pass read B-SETTING
  534 ms and B-PHONE 43 ms with the CPU at 99 %), so the frame budgets were measured again when it was quiet (9 runs):
  B-SETTING median 213 ms, B-PAN 1.6 ms, B-HOVER 1.8 ms, B-PHONE 6.5 ms (U4d-1: 218, 1.6, 1.8, 7.2).
- Screenshots (scratchpad only, looked at): tiles passing and failing in Dark, Light and High Contrast, the limit editor
  in a tile's menu and in Customize…, the collapsed bar at 1440×900 in the three themes and at 390×844.

## 5. Fixed on the way

- A tile's menu took no focus when it opened (it is hidden until placed, and the focus was set before), so Escape did
  nothing until the visitor clicked into it; the focus now goes in once it is placed.

## 6. For U4d-2b

- **B-JS: 250.3 kB (budget 251.5 kB): 1.2 kB left, and a cliff to know.** The first load's shared chunk with the store,
  `strip.ts`, `settings.ts` and the session (`0iexlduz63gdc.js` in this build) is about 83 kB raw, where Turbopack splits
  it in two: with only ~1 kB raw more (the limit and collapse fields, `limitText`, the new labels) it became two scripts
  of 30 + 54 kB raw, 16 scripts instead of 15 and **+1.1 kB gzip** (251.5 kB, OVER) though the code itself added ~0.3
  kB. Moving `stripLabel`, `presetOf`, `serializeStrip` and `saveStrip` from strip.ts to stripView.ts (the strip's chunk;
  the rail's pins now pass `pinLabel`) brought it back under the edge: 250.26 kB, 15 scripts. So: anything U4d-2b adds to
  first-load modules (strip.ts, the store, FftTool, lazy.tsx) costs about 1 kB more than its size if it tips that chunk
  again; measure with the script list (`firstLoadJs` names them), not the total alone. New code belongs in stripView.ts,
  HeadlineStrip.tsx or StripPopover.tsx, which are not in the first load. (`parseLimit` has its own small reader instead
  of `state/settings.ts`'s `parseSiNumber`; dropping that import was tried first and changed nothing, but it keeps the
  chunk's imports as they were.)
- `StripDoc` takes `meter?` and `reference?` the same way as `collapsed` (sanitizeStrip, `sameStrip`, `stripLabel`'s
  first branch, the key's object). A collapsed strip and the meter view should exclude each other (the meter view fills
  the stage; collapse gives it back).
- The meter view can reuse `TileView.limit` for its verdict and `limitWords`; compare's difference should be judged
  against nothing (a limit is on the active dataset's value).
- `HeadlineStrip`'s collapsed branch returns before the row; a meter view is a third branch there.
