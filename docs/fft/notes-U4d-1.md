# Notes from step U4d-1: the headline strip (D38)

**Done**: milestones.md U4d-1. A strip of large figures sits above the plot again, as a configurable view of the results
rail (the owner's decision D38, 2026-12-09, amending D23 and D35): every tile is a pointer to its home, Customize…,
a pin on each rail row, a tile's menu, units per tile, the seven presets, kept in `ys.fft.strip.v1` and the session,
each change one undo entry; the five metric chips under the plot went (the band chips stay); one swiped row on a phone.
Limits, the meter view, compare and collapse are U4d-2's.

## 1. What the page does

- **The strip** (`components/Fft/HeadlineStrip.tsx`, `styles/FftStrip.module.css`): the first row of the stage, the full
  width of the plot's column, above the plot (`fft-strip`, `data-preset`). Each tile has its figure's name, the value in
  large type (1.3 rem mono; from seven tiles 1.1 rem) with the rest of the value (the unit, "dBFS per bin") in smaller
  type, and one sub-line in words: SNR "Without H2–H10" or "Harmonics counted as noise", SINAD "Ideal 12-bit: 74.01 dB"
  (with ADC bits set), ENOB "0.38 bits short of 12" or the full-scale reference, SFDR "H3 at 35.8 MHz" / "Spur at …" /
  "No spur above the noise", THD "0.0122 %" when in dBc and the dBc value when in %, f₀ "Coherent" / "Non-coherent" (the
  coherence home's words), HD2/HD3 "At 42.8 MHz" / "Under the noise, at …" / "On the fundamental, left out", the noise
  floor "Mean of the noise bins", IMD "Relative to the weaker tone", OIP3/IIP3 "Power into 50 Ω", the FoMs "Lower/Higher
  is better", the band "Between cursors A and B". Numbers come from the rows' own strings or through `lib/fft/format.ts`.
- **A tile is a pointer** (D35's rule): its value is exactly its home's: the rail row's value and unit; THD or THD+N in %
  the first part of the row's sub-line; f₀'s level and the RMS as the f₀ and statistics rows' sub-lines word them; HD2 and
  HD3 the dock's Harmonics table's level (D36: their home); the band power and SNR the Cursors tab's. A click opens the
  home (the Results pane; the dock at Harmonics or Cursors), scrolls to it and flashes it (`flashRow.ts`).
- **"—" with the reason** when the analysis does not compute the figure (the tile stays, not a button): IMD and IP3
  "Needs two-tone mode" (or "No second tone found"), the interleaving spur "Needs interleaved channels" / "No
  interleaving spur found", the FoMs "Needs the power in Setup", HD3 "Not among the harmonics counted", the band "Place
  cursors A and B", otherwise "Not in this analysis".
- **Customize…** at the strip's end (with the preset's name under it, "Custom" once edited): the presets as radios, then
  every figure with a tick box, the strip's own first in their order with a handle (drag it, or ↑ ↓ on it with the focus
  kept), a unit switch where the figure has two (THD, THD+N: dBc or %), and "(not in this analysis)" where the tile would
  show "—"; Done, Escape or a press outside close it. **A tile's ⋮**: its unit, Move left, Move right, Remove from the
  strip. Both are `components/Fft/StripPopover.tsx` (`styles/FftStripPop.module.css`), a chunk loaded the first time
  either opens, placed `fixed` under its button so the phone's scrolling row does not clip it.
- **Pins** on every rail row beside its "i" (`fft-pin-<metric>`, pressed while the figure is on the strip): a press adds
  the figure at the strip's end or takes it off.
- **Undo**: every change is one entry with its words ("Headline strip: add Noise floor", "…: remove SINAD", "…: move
  f₀", "…: THD in %", "…: DAC"), through `editStrip` (an `apply` with the strip; no entry when nothing changes).
- **Kept**: the strip is part of the document, so the session (`ys.fft.session.v1`, the FFT's workspace record; the tool
  has no downloadable workspace file) carries it through reloads; every change is also written to its own versioned key
  `ys.fft.strip.v1` (`{ v: 1, tiles }`), which a start without a session reads. A stored strip is checked
  (`sanitizeStrip`): unknown figures, repeats and units a figure does not have are dropped and named; a session from
  before U4d gets the ADC preset.
- **The chips**: SNR, SINAD, ENOB, SFDR and THD left the plot; the band chips stay (Spectrum and Integrated noise, with A
  and B placed), and while A and B are placed Customize… offers the band power and band SNR as tiles.
- **More tiles than fit**: the strip never takes a second row from the plot. The tiles share one row; a value is never
  cut, a long label or sub-line ends in an ellipsis with its whole text in the tile's tooltip, and when even the values do
  not fit (DAC's eight tiles at 1440 px with both panels open) the row scrolls sideways with a fade at the side that has
  more (`data-more`). On a phone the row is swiped (snap per tile), the only sideways scroll of the phone layout.

## 2. The model (lib/fft/strip.ts, lib/fft/stripView.ts)

- `StripDoc = { tiles: StripTile[] }`, `StripTile = { fig: StripFigure; unit?: 'pct' }`, in `FftDoc.strip`. Figures
  (`STRIP_FIGURES`): the rail rows `M-SNR`, `M-SNDR`, `M-ENOB`, `M-SFDR`, `M-THD`, `M-FUND`, `M-THDN`, `M-SFDR-NH`,
  `M-NF`, `M-NINT`, `M-JIT`, `M-CYCLES`, `M-STAT`, `M-IMD`, `M-IP3`, `M-ILV`, `M-FOMW`, `M-FOMS`; parts of a row
  `M-FUND.level` and `M-STAT.rms`; the Harmonics table's `H-2`, `H-3`; the Cursors tab's `C-POWER`, `C-SNR`.
- The preset is not stored: `presetOf(strip)` names the preset the tiles equal, else "custom" (editing back to a preset
  names it again).
- `tileView(result, tile, band)` gives the value (or null with `why`), the split for the large type (`main` + `unit`
  read as the value), the sub-line as a phrase (a words key and its values), the home and how the value is found there
  (`match`: the home's value, or a part of its sub-line).
- **Room for U4d-2**: a tile can carry a limit (`limit?: { lo?, hi? }` beside `unit`), the strip a meter view, a
  reference dataset and a collapsed flag (`meter?`, `reference?`, `collapsed?` beside `tiles`). `sanitizeStrip` keeps
  only the fields it knows today, so U4d-2 adds each field there with its check (and bumps `STRIP_VERSION` only if the
  stored shape changes meaning). `stripLabel` falls back to "Headline strip changed" for a change it does not name.

## 3. The presets as built

| Preset | Tiles | Notes |
|---|---|---|
| ADC (default) | SNR, SINAD, ENOB, SFDR, THD, f₀ | |
| DAC | the ADC six, noise floor, IMD3 / IMD2 | IMD "—" on a single tone |
| ADC figure of merit | ENOB, SINAD, Walden FoM, Schreier FoM, SFDR, jitter | the FoMs "—" until the power is set |
| Radio/RF | IMD3 / IMD2, OIP3 / IIP3, SFDR, noise floor, integrated noise, f₀ | |
| Audio | THD+N, THD, SNR, HD2, HD3, f₀ | |
| Interleaved ADC | interleaving spur, SFDR, SINAD, ENOB | |
| Power/vibration | f₀, level of f₀, THD in %, HD2, HD3, RMS (AC) | RMS is the statistics row's AC RMS (M-STAT gives it) |

Every figure D38 names is in. IMD and IP3 are the rail's rows "IMD3 / IMD2" and "OIP3 / IIP3", so their tiles show both
numbers (a tile showing IMD3 alone would not be its row's value).

## 4. First load (B-JS)

The strip's model and the first-load words (`lib/fft/strip.ts`, `lib/ui/i18n/fftStrip.ts`: pins, figure and preset names,
undo labels) are in the first load; the strip itself (`HeadlineStrip.tsx` with `lib/fft/stripView.ts` and the words of
`fftStripView.ts`) is a chunk fetched when the page starts and drawn with the first result, as the plot's scene is
(`lazy.tsx` `HeadlineStrip`, `preloadHeadlineStrip`; an empty band of the strip's height holds its place so the plot
does not move); Customize… and the tile menu load on first use. With the strip in the first load B-JS was 253.1 kB
(over); as built **B-JS = 250.2 kB** gzip, 15 scripts (U5c 246.8; budget 251.5). None of notes-U5c.md's moves was needed;
they are still there for U4d-2, which has 1.3 kB.

## 5. Checks

- Unit test `lib/fft/strip.test.ts` (15): the seven presets hold D38's figures and `presetOf` names them, an edit makes
  "Custom"; the edits and their labels; `editStrip` is one undo entry (none when nothing changes) and undo/redo; a stored
  strip loses only its bad parts; the key's round trip, a wrong version; the session record carries the strip and a
  session without one gets ADC; on three analyses (a 12-bit tone, two tones with a power, four interleaved channels)
  every figure's value equals its home's text exactly or is "—" with a reason, the large type and its unit read as the
  value, and every sub-line and reason is words in EN and NB with no code (the numbers area's `DEV` pattern).
- `npm run typecheck`, `npm test` (1005 tests, 1003 pass, 0 fail, 2 skipped), `npm run check:repo`, `npm run build:export`
  (68 routes) pass. `lib/ui/uiModules.test.ts` wants every words file registered: fftStripView.ts is, by
  lib/ui/i18nRegister/fftStripView.ts (as fftFigure.ts by its own).
- `scripts/harness/fft`: `npm run check` **458 PASS**, 0 FAIL, 1 XFAIL (E2). `npm run ui` whole (against `next start` on
  3029): **265 PASS, 2 FAIL**, 0 XFAIL (246 PASS before; the new area `strip` has 21 PASS rows and a NOTE). The two
  FAILs are one rule, the plot's share of 1440×900 (§6): `shell` "canvas ≥ 60 % of the window with both panels open"
  (55.2 %) and `compare` P45 "with the dock closed the plot takes ≥ 60 % of 1440×900" (55.2 %); both left failing, as
  the brief says, for the coordinator and the owner.
- Areas changed, each as strict as before: `onehome` (the chips' rule is the tiles' rule: a tile is no place only when
  its value equals its home's, by the home's value or a part of its sub-line, and `tilesOpenTheirHomes` wants each of
  the six ADC tiles to open and flash its own row with Results closed; `PLACES` names the strip), `markers` (the six
  tiles against the rail and the two band chips against the Cursors tab; the SFDR tile's flash; no chip on Time, Window
  and Harmonics), `phone` (the plot's share is measured under the strip; `sideways` also walks the stage and allows
  only `fft-strip-row`; the sheets' tap on the plot taps under the strip), `theory` and `shots.mjs` (a row's "i" is
  `data-part=info`, since the label also holds the pin). `numbers` and `dock` needed no change: they read the strip's
  text and the rail's rows with the pins and pass.
- `npm run perf` (5 runs): PASS 14, OVER 0; **B-JS 250.2 kB**; B-SETTING median 218 ms (9 runs later 166 ms; page share
  14.6–14.8 ms); B-START 266 ms, no long task; B-OPEN-WAV 1.49 s. The machine read slower today than in U5c, so the
  frame budgets were measured against the same build with the strip switched off (9 runs each): B-HOVER 1.8 ms with and
  without the strip, B-PAN 1.6 and 1.6, B-PHONE 7.2 and 6.9 ms (U5c's 1.6, 1.4 and 5.9 on a quieter day). The strip's
  row has `contain: layout style`; before it B-PHONE read 7.5–7.7.
- Shares: **1440×900 with both panels open 55.2 %** (U1c's 61 %; the strip is 76 px); with both panels closed the
  canvas still passes `shell`'s ≥ 75 % row. **390×844 on arrival: the plot 67.4 %** under a 73 px strip (≥ 60 %; 79.0 %
  in U5a).
- Screenshots (scratchpad only, looked at): the strip at 1440×900 with ADC and DAC in EN and NB, Customize… open, THD's
  menu, the phone row.

## 6. For U4d-2

- The 1440×900 share: the strip (76 px) takes the plot from 61 % to 55.2 % of the window with both panels open, so
  `shell`'s "canvas ≥ 60 % of the window with both panels open" FAILs; the strip was not made smaller than readable (the
  brief's rule); `compare`'s P45 row measures the same share and FAILs too. The coordinator decides with the owner
  (collapse, U4d-2, is one answer: a collapsed strip gives the plot its 61 % back; another is to count the strip as the
  plot's, or to lower the row's 60 %).
- Limits: `StripTile.limit`; pass/fail colours need tokens of the studio (good/bad soft) and words for the sub-line
  ("Limit ≥ 70 dB"); `tileView` already returns the number's text only, so compare on the metric's `value` (or the
  Harmonics table's `dbc`), not on the string.
- Meter view: the tile's `main`/`unit` split is ready for very large type; the strip's `.row` is one flex row.
- Compare: `tileView` takes one result; the difference to a reference needs the reference's result (the Compare tab
  has them) and must equal the Compare tab's numbers.
- Collapse: a strip-level flag; the `.hold` placeholder's height must follow it.
- The overlap sub-line names the harmonic's partner in the engine's English ("the fundamental"), as the Harmonics table
  does; U6 translates both.
