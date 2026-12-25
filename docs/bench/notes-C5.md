# Step C5: the supply's rows, 42 px digits, Clocks in high contrast, the OG image

Plan: [ui-combine.md](ui-combine.md) (answers in [ui-combine-answers.md](ui-combine-answers.md), "C5"). Module map:
[modules-redesign.md](modules-redesign.md).

## What changed

- **The HMC8042's Standard look** (`StandardFront` in `InstrumentPanel.tsx`, `BenchCard.module.css`): a row per
  channel, CH1 above CH2 with a line between, as the Screen look has them: the channel's name with CV or CC and a trip
  in words, volts and amperes side by side (8.4cqw, a thin line between, amperes in the second ink; an off channel says
  "off" quietly and drops the line), the set values under them. The 5 : 3 shape and the age line are kept; both rows
  share the display's height, so a row of cards keeps one height. The HMC8012's Standard look and the Screen look are
  unchanged but for the reading's size below.
- **42 px at 1366 × 768, four in a row:** a card's sides are 8 px (were 12), and the reading's rule is
  `min(16.2cqw, 96cqw / --rc)` (was 94cqw) with the line allowed 1.5cqw into the display's side margins (Screen was
  0.5cqw, Standard 0); `--rc` overstates the unit by about 0.03 em (Screen) and 0.1 em (Standard), so the line still
  fits. Rail, stage padding and gaps are unchanged.
- **Clocks in high contrast:** the bar from the scale's middle to the mark is solid ink (`opacity: 1`); light and dark
  keep 22 %.
- **OG image** (`check.mjs --og`, `public/og/instruments.png`): the cards view with the rail open, the run bar while
  the four log (7 s), the four cards in a row in the Screen look, the dev server's badge hidden. Drawn at 1600 × 840 at
  three quarters' scale, not 2400 × 1260 at half: there the words were 7 px high and the cards filled under half the
  picture. Four cards in a row are much wider than high, so the lower third of the picture is the empty stage.

## Measured (dev server on 3061, `#sim`, Screen and Standard alike)

| Window | Cards | Card | Meter reading | Supply's volts (Standard / Screen) |
| --- | --- | --- | --- | --- |
| 1280 × 900 | two and two | 588 px | 82.3 px (was 79.4) | 47.9 / 45 px |
| 1366 × 768 | four in a row | 310 px | **42.1 px** (was 40.1) | 24.5 / 23.3 px |
| 1920 × 1080 | four in a row | 413 px | 57.0 px (was 54.7) | 33.2 / 31.6 px |
| 390 × 844 | one | 366 px | 50.2 px | 29.2 px |

In high contrast (2 px borders) 1366 gives 41.8 px. At 1366 × 768 nothing scrolls the document, logging or not.

## Harness

- **u1** keeps its id and place: the window goes to 1366 × 768 for it (back to 1280 × 900 after), it asserts the four
  cards share one top and asks 42 px (was 44 at 1280); row in `scripts/harness/bench/ui/notes-redesign.md`.
- `check.mjs` **160 of 160**, `--serial` **14 of 14**, `--og` 1 of 1 (Node 22.24.0). typecheck and check:repo
  (9 checks) pass; bench unit tests 34 files, **233 of 233**; build:export verifies 71 HTML routes.
- Looked at: 1366 × 768 both looks light, dark while logging, high contrast; 1920 × 1080 dark; 1280 × 900; 390 × 844
  (the supply's rows on a phone); the Clocks view in high contrast.

## For later steps

- C8: the harness README's tables (checks.md, checks-2.md) still describe the page before the redesign; its `--og`
  paragraph is brought in line here.
- The owner may want the OG image otherwise (an inspector open to fill the empty stage, or the bench view as before).
