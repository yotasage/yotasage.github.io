# Notes from step H0: the headline strip (phase 6 research)

Step H0 of [milestones-3.md](milestones-3.md), on the owner's decision in [headline-spec.md](headline-spec.md)
(confirmed 2026-12-09) and D40–D46 in [decisions.md](decisions.md); read against the FFT's D38, D39, U4d-1/U4d-2 and
`notes-U4d-1.md` (fft `9bcfa9c1`, `a2a5b81d`, `25b7d3c8`; docs only). Sizes from notes-V0/V1b and area `studio`.

## 1. Every rail row as a tile

A tile names a **figure**; its **home** is that figure's rail row (`Row`, `data-k`) in the **shown source's** group.
One id serves both source kinds where the meaning matches; the label is short (`inl.head.fig.<id>`), the value is the
row's value text exactly (in a second unit: the named part of the row's sub-line), the sub-line is words. **23
figures: 16 on a DAC source** (the pair A − B; one log 15, no common mode), **13 on an ADC log** (sine 10, ramp 9,
stepped 7).

| Id | Label EN / NB | DAC row | ADC row | Sub-line | Units | Limit | "—" says |
|---|---|---|---|---|---|---|---|
| `inl` | Max \|INL\| / Maks \|INL\| | `inl` | `max-inl` | "At code 37" | LSB, V¹ | Inspector's² | "Needs a fitted line" |
| `dnl` | Max \|DNL\| / Maks \|DNL\| | `dnl` | `max-dnl` | "At step 31→32" | LSB, V¹ | Inspector's² | as `inl` |
| `missing` | Missing codes / Manglende koder | `missing` | `missing` | first codes, "None missing" | count | ≤ n | never |
| `mono` | Monotonic / Monoton | `mono` | – | "Rising", "First at code 37" | state | must be | "Only for DAC sources" |
| `offset` | Offset / Offset | `offset` | `offset` (sine) | "At code 0" / "From mid-scale" | LSB, % FS, V¹ (ADC: LSB) | lo/hi | "Needs the ideal line" / "Only a sine test gives it" |
| `gain` | Gain error / Forsterkningsfeil | `gain` | – | "Against the ideal line" | LSB, % FS | lo/hi | as offset / "Not computed for an ADC log" |
| `limits` | Limits / Grenser | `limits` | – | "All 64 codes inside" | Pass/Fail | its own | "Type an INL or DNL limit in Setup" |
| `lsb` | LSB / LSB | `lsb` | `lsb` (stepped) | "Of the best-fit line" | V | lo/hi | "Only a stepped test gives it" |
| `resolution` | Effective resolution / Effektiv oppløsning | `resolution` | – | "Noise-free 9.1 bits" | bits | lo | "Not computed for this source" |
| `zero` | Line at code 0 / Linjen ved kode 0 | `zero` | – | "Of the chosen line" | V | lo/hi | "Needs a fitted line" |
| `rms` | RMS DNL / RMS DNL | `rms` | `rms` | "Over every step" | LSB | hi | "Needs a fitted line" |
| `runs` | Runs used / Runder brukt | `runs` | – | "Counted in the pool" | n of m | – | "No runs found" |
| `readings` | Readings / Målinger | `readings` | – | "Used for the levels" | count | lo | "Only for DAC sources" |
| `levels` | Levels / Nivåer | `levels` | – | "Found in the sweep" | count | lo/hi | as readings |
| `cm` | Common mode / Fellesmodus | `cm` | – | "Median of (P + N)/2" | V | lo/hi | "Only for a P/N pair" |
| `pick` | Code 37 / Kode 37 | `pick` | – (BL419) | "Picked on a chart" | as the row | – | "Pick a code on a chart" |
| `input` | Input / Inngang | – | `input` | "Found" / "Assumed" | state | – | "Only for a histogram test" |
| `amplitude` | Sine amplitude / Sinusamplitude | – | `amplitude` | "Fitted to the histogram" | LSB | lo/hi | "Only a sine test gives it" |
| `range` | Input range / Inngangsområde | – | `range` | "Ramp" / "Stepped" | two numbers | – | "Only a ramp or stepped test" |
| `steps` | Input steps / Inngangstrinn | – | `steps` | "1 200 readings a step" | count | lo | "Only a stepped test" |
| `overdrive` | Ends / Endene | – | `overdrive` | "Clipped by 2.1 and 1.8 LSB" | state | – | "Only for a histogram test" |
| `beta` | DNL known to / DNL kjent til | – | `beta` | "99 % of codes within" | LSB | hi | as overdrive |
| `samples` | Samples / Sampler | – | `samples` | "In the histogram" | count | lo | as overdrive |

¹ LSB × the chosen line's LSB. No row holds it today, so H2a adds it to the sub-lines of the DAC rows `inl`, `dnl`,
`offset` ("at code 37 · 1.23 mV") and the V tile shows that part (the FFT's THD-in-% mechanism). ADC: LSB only.
² Not a second limit: the tile shows and edits the Inspector's typed limit (L8c); its colour is the limits row's
per-code verdict (`data-inl-fails`, `data-dnl-fails`, each code's 95 % interval inside), so tile and verdict agree.
A row reading "–" (no line yet) or absent from the shown source gives "—" with the reason (also the title); the tile
keeps its place and is not a button. Sub-lines and reasons are words in EN and NB, never codes.

## 2. Presets (D41; figures and units, never limits)

| Preset | Tiles, in order | On an ADC log |
|---|---|---|
| **DAC static** (default) | max \|INL\|, max \|DNL\|, monotonic, missing codes, offset, gain error | monotonic and gain "—" |
| **ADC static** | max \|DNL\|, max \|INL\|, missing codes, RMS DNL, offset | offset "—" on a ramp or stepped test |
| **Production** | limits verdict, max \|INL\|, max \|DNL\|, missing codes, monotonic | verdict and monotonic "—" |

ADC static has five tiles, not six: no gain error is computed for an ADC log (Q1). Production reads "the figures with
limits" as the two the Inspector limits plus missing codes and monotonic, whose limits ("≤ 0", "must be monotonic")
are set once in a tile's menu. `presetOf` names the preset the tiles equal, else Custom. No stored strip: DAC static.

## 3. The config and its homes (D43, after D37)

`HeadDoc = { v: 1, tiles: HeadTile[], collapsed?, meter?, reference? }`; `HeadTile = { fig, unit?: 'v' | 'pctfs',
limit?: { lo?, hi?, unit } | { mono: true } }`. The preset is not stored. A limit keeps the unit it was typed in and is
compared in it (the row's `data-value` converted), so a unit change never moves it; `inl`/`dnl` store none (`limitsOf`).

- **Undo**: tiles, units, limits, reference; one entry each ("Headline: add Gain error", "…: remove Offset", "…: move
  Missing codes", "…: Offset in % FS", "…: DAC static", "…: limit Gain error ≤ 0.5 LSB", "…: compare with B"); none
  when nothing changes. INL/DNL limits from a tile are the Inspector's own entry.
- **Kept**: `inl.headline.v1` = `{ v: 1, tiles, collapsed?, meter? }` (≤ 8 kB), written on each change; not JSON or not
  v 1: removed. The storage manager lists it in the `inl.` group.
- **Session file** (`.inl.json`): optional `headline` (the whole doc), written only when not plain DAC static, so old
  sessions stay byte for byte; `readHeadline` caps: ≤ 32 tiles, known figures, no repeats, units the figure has,
  finite limits with lo ≤ hi, a reference ≤ 160 characters without control characters, dropped (and named) when no such
  source opens. A bad part is dropped, never the file.
- **Link**: nothing (the FFT, D37: the strip is the visitor's view). Collapsed and meter are views (D37's zoom): kept
  and in the session, not undo. The reference names a source of these logs: session and undo, not kept.

## 4. Compare, meter view, collapse (D45)

- **Follows the shown source** (the toolbar's switch: pair, A, B, each ADC log), as the rail's first group does.
  **Reference**: "Compare with" (Customize… and each tile's menu) any other source of the same kind; tiles add "Δ to B:
  +0.015 LSB" to the sub-line. The value stays the shown row's; Δ = shown row's `data-value` − the reference row's
  (folded groups are in the page), in the tile's unit with the row's decimals; for `inl`/`dnl` of magnitudes ("Δ
  |INL|"). Δ for inl, dnl, missing, offset, gain, lsb, resolution, zero, rms, readings, levels, amplitude, beta,
  samples; not for states, two-number values, cm or pick. A reference without the figure: "B has no gain error".
- **Meter view** (`inl-headline-meter` at the strip's end, pressed): tiles fill the stage in place of the tab strip and
  chart, in near-square cells (1440×900: 868 × 759, six tiles 3 × 2, cells 289 × 380, value 72 px; 390×844: 2 × 3,
  195 × ~170, value 36 px); again or Escape gives the chart back. Tiles stay pointers.
- **Collapse** (`inl-headline-toggle` in the toolbar row, pressed while shown): a collapsed strip takes 0 px and is one
  click from coming back. In the stage's fullscreen (F) the strip stays unless collapsed.

## 5. Layout against D39 (D42)

Rows: title 37, toolbar 40, status 24, chart bar 32 (58 on a phone), status note 40 when open (105 px, five lines, on a
phone). Strip **76 px** (label 16, value 1.3 rem in 26, sub-line 15, padding 16, border 2, as the FFT's), **73** on a
phone. Share = the chart canvas's area over the window's.

| Screen, panels | No strip | Strip shown | Collapsed |
|---|---|---|---|
| 1440×900, both 280 open, note closed | 868 × 766 = 51.3 % | 868 × 690 = **46.2 %** | 51.3 % |
| same, note open (first visit) | 868 × 726 = 48.6 % (measured) | 868 × 650 = 43.5 % | 48.6 % |
| 1440×900, Logs & Setup closed | 1148 × 766 = 67.9 % | 1148 × 690 = **61.1 %** | 67.9 % |
| 1280×800, both 260 open, note closed | 748 × 666 = 48.6 % | 748 × 590 = **43.1 %** | 48.6 % |
| 1280×800, one panel closed | 1008 × 666 = 65.6 % | 1008 × 590 = 58.1 % | 65.6 % |
| 1024×768, rail in the grid | 760 × 635 = 61.4 % | 760 × 559 = **54.0 %** | 61.4 % |
| 390×844 on arrival, note open | 390 × 427 = 50.6 % (measured) | 390 × 466 = **55.2 %** | 63.9 % |
| 390×844, note clamped to two lines | – | 390 × 527 = **62.4 %** | 71.1 % |
| 390×844, note closed | – | 390 × 571 = 67.7 % | 76.3 % |

- **1440×900**: 55 % needs 1 296 000 × 0.55 / 868 = 821 px of canvas, but the stage is 799 px before the chart bar:
  the two 280 px panels (D28) take 39 % of the width, so no strip, tabs or note would give 868 × 799 = 53.5 %. The
  rule gives, not the strip: D42 keeps D39's principle (full-size strip) in INL's numbers: both panels open, note
  closed, the chart keeps **≥ 45 %** shown and **≥ 50 %** collapsed; D39's **≥ 55 %** holds with one panel closed.
  Panels at their 240 px least give only 948 × 690 = 50.5 % (Q2).
- **Phone**: the note's five lines leave 55.2 %; H2a clamps the note on a phone to two lines (about 44 px, "Details"
  keeps the text): 779 − (37 + 44 + 40 + 58) − 73 = 527 px. The strip goes above the chart in one row; V1d's 2 × 2
  headline below the chart (112 px) goes.
- **Fit**: DAC static on the pair is about 6 × 140 px (in "−0.065 ± 0.002 LSB" only "−0.065" is large, as the FFT
  splits values): one row in 868 px. At 1280 and 1024 the row scrolls sideways with a fade on the side that has more;
  values never cut, labels and sub-lines end in an ellipsis with the whole text in the title. A phone swipes, one
  snap per tile.

## 6. Code and B-JS (D46)

B-JS 114.6 of 120 kB (notes-V6d.md). First load: the model (`lib/inl/headline/config.ts`: figures, presets,
`presetOf`, edits and undo words, `sanitize`), the pins' and toggle's words and a placeholder of the strip's height,
**≤ 2.5 kB** (H2a; V1d's `Headline` and CSS leave it). The strip (`HeadlineStrip.tsx`, `lib/inl/headline/view.ts`, its
words) is a `lazyPart` fetched at page start (not on idle after the files as the other parts), drawn with the first
result; over 150 ms the placeholder says "Loading the headline…". Customize…, the tile menu, the meter view and the
reference chooser load on first use, **≤ 1 kB** more (H2b, H2c): ≥ 1.9 kB left.

## 7. The one-home check (H3, area `headline`)

A tile passes only when (a) its text (large part and rest, spaces normalised) equals its home row's value text in the
shown source's group, or in a second unit the part of that row's sub-line between " · " the unit names; and (b) a
click, Enter or Space opens the rail (overlay or phone sheet when closed), opens More figures for a folded row,
scrolls the row into view and flashes exactly that row (`data-flash` on it, on no other), the shown source unchanged.
Also: a "—" tile is no button and its reason is words; a Δ equals the rows' `data-value` difference; a colour equals
the limit rule on `data-value` (`inl`/`dnl`: the verdict row's fails). On the example pair, A, B and the three ADC
fixtures, every figure.

## 8. Differences from the FFT's spec

| FFT (D38, U4d-1) | INL | Why |
|---|---|---|
| Seven presets by application | DAC static, ADC static, Production | INL's figures are static linearity |
| One result kind | Homes per source kind, labels follow it | DAC and ADC rails differ (D32) |
| THD % from the row's sub-line | V needs the rows' sub-lines to gain it | No row holds volts today |
| Limits per tile | INL/DNL: the Inspector's limits and per-code verdict | L8c's limits exist with uncertainty |
| Difference shown in the tile | In the sub-line; same-kind sources | No Compare table of figures to be its home |
| Replaces the chips under the plot | Replaces V1d's headline below 1024 px | INL has no chips |
| Band chips as tiles while placed | The pick block as a tile while a code is picked | INL's pick |
| ≥ 55 % at 1440×900 | ≥ 45 % / ≥ 50 %; 55 % with one panel closed | Two 280 px panels |
| Phone ≥ 60 % | Same, the note clamped to two lines | INL's note is five lines |
| Workspace record | Also the `.inl.json` file, only when not default | INL has a session file |
| `ys.fft.strip.v1` | `inl.headline.v1` | INL's key group |

The rest follows the FFT: tile anatomy and split value, "—" with a reason, Customize… (presets as radios, tick boxes,
drag and ↑ ↓, unit switches, "(not in this source)"), a tile's ⋮ (unit, Move left/right, Remove; here also Limit…,
Compare with), pins beside each row's "i", undo wording, the sideways row, phone swipe, the strip's own chunk.

## 9. For the owner (defaults taken)

- **Q1** ADC static has no gain error (none computed for an ADC log): add one (sine amplitude against full scale, or a
  stepped test's line), or keep five tiles?
- **Q2** D39's 55 % cannot hold at 1440×900 with both 280 px panels: ≥ 45 % / ≥ 50 % taken. Or close Logs & Setup by
  default once a result is drawn (61.1 %)?
- **Q3** The presets and Production's reading (§2).
