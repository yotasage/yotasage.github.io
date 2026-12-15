# Instrument control: step U3, card looks

The owner, 2026-12-15, after step U2: "I like the look now, but I would also like a modernized version of the front
panels themselves and/or the screens of the instruments. Maybe even a clean version looking a lot like the screens
themselves. But, all possible to configure per user."

Page-side only: the worker, its protocol, the drivers and the log files are untouched.

## What there is

A view setting `look` (`standard`, `screen`, `panel`) in `lib/bench/view/settings.ts`, through the same three levels
as the units: the tool's (Standard by default, so nothing changes for someone who never touches it), a model's, one
instrument's; each lower level may say nothing and take the one above's.

| Look | What the front shows |
| --- | --- |
| Standard | As after U2. |
| Screen | A dark screen, the same in every site theme. Meter: a status line (rate as Slow / Med / Fast, "Trig: Auto", Remote or Local or No link, Log while the page logs it, USB VCP), "Range: 40 V" (with "Auto" before it when the meter chooses) and the function's short name (DC V, with the full name for a screen reader), the reading in large amber digits with its unit, "Null: off" or the null value, and the reading's age. Supply: a status line (Output on / off for the master, Remote, Log, USB VCP), then a row per channel: CH1 with a CV or CC badge while the output is live and a red OVP / OPP / FUSE badge for a trip, volts left and amperes right of a thin line, under them "Set 6 V · 500 mA" and at the row's edge the power. |
| Front panel | The same screen in a flat drawing of the instrument's front: the model name and one light (Remote on a meter, Master on a supply) above the screen; under it, on a meter the functions in a row with the one in use lit, on a supply per channel an Output light (amber while armed, green while the output is live) and CV and CC, lit while they hold. |

Where the look is chosen: "Look: Standard / Screen / Front panel" in the Instruments bar (three buttons, the tool's
level; with "Use it on all cards (2 set their own)" while a model or an instrument differs), "Look of the cards" and
"Look of every <model>" in the settings panel, "Look of this card" on a card's back, with "As <level>" to inherit
again. Applied at once, stored under `bench.settings` (still version 1: settings stored before U3 read as Standard).

The card's head, state line, attention messages, file line, pins, buttons and back are the card's own and the same
in every look (`FrontFoot` holds the file line and the pins under every face).

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| 1 | Taken from the real displays (docs/bench/img): the dark surface, amber readings and white labels, the status line of annunciators with the lit ones bright and Remote in green, "Range:" and "Null:" lines around a large centred reading, the supply as stacked channel rows with V left, A right and the power at the row's edge, the red OVP mark beside the channel's name, the interface at the status line's right end. | "Looking a lot like the screens themselves." |
| 2 | Deliberately not taken: the Rohde & Schwarz logo and header bar (serial, firmware, clock), the soft-key column, the instrument's own fonts, the "2nd" and "Main" marks, the Stats block (see Open), the supply's Seq / Stat / trigger annunciators (the driver does not read them). | No trade dress; the tool is read-only, so nothing is drawn that would be a control; nothing is shown that is not read. |
| 3 | The screen's colours are fixed, not tokens. | It is a picture of a display: dark in the light theme too. `forced-color-adjust: none` keeps it so. |
| 4 | The live elements of the screen have the Standard look's names (`value`, `unit`, `u1` …), so the panel's `paint` fills them with the same texts: one format, one units setting, one stale rule. | The same value in every look, by construction. |
| 5 | An off channel says "off" (or "settling…") where its volts would be, with no amperes and no power; its set values are on the "Set" line, labelled. The real display shows the set values in large while an output is off. | The plan's rule: never a set value or 0 V presented as a live reading. |
| 6 | Power is V·I of the same answer, to four decimals of a watt (64.2 mW with prefixes, 0.0642 W in base units); only in the two new looks. `W` got a prefix span (mW at most) in `format.ts`. | The supply's display shows it; the driver does not ask for it. |
| 7 | The units setting decides the units in every look; the HMC8042's own display would say 0.0107 A as "10.7 mA" only by its own rules. | The brief; one more value of `units` ("as the instrument") stays open from U2. |
| 8 | Stale or not read: the reading, unit and power go grey, the age becomes an amber plate ("7 s ago · not updating"), the screen's border is dashed amber (Local) or red (No link), and the status line says Local or No link. Not read is told from the instrument's status at once; old from `data-stale` as in Standard. | A bright number on a lost instrument would be a defect. |
| 9 | The lights of the drawn front are `aria-hidden` spans with a default cursor: no hover, no press, no focus. What they say is on the screen as text, and once more as a sentence for a screen reader (`data-said`). Annunciators that are off (Log) are dim and `aria-hidden`. | Indicators, clearly not buttons. |
| 10 | The quick switch for one card is the "Look of this card" select on its back; the tool's is the three buttons in the bar. | The owner can try the three in seconds; no tooltip is needed. |
| 11 | `check.mjs` (43 kB) was split by area with no check changed: `dom.mjs` (what is read from the page), `check-late.mjs` (j6, j7, k1, n1–n5, s1, moved line for line), `check-looks.mjs` (new). | No file over 40 kB. |

## Measurements

Static export on 3061, headless Edge, four simulated instruments logging, 10 s per look (`Performance.getMetrics`;
script + layout + style time as a share of one core):

| Look | CPU | Layouts a second | Style recalculations a second |
| --- | --- | --- | --- |
| Standard | 1.47 % (1.34 % in the run before) | 9.4 | 61.3 |
| Screen | 1.33 % (1.39 %) | 9.5 | 59.6 |
| Front panel | 1.72 % (1.48 %) | 9.2 | 60.9 |

All three are within the run-to-run spread of each other: a look costs nothing measurable. The screen has `contain: content` and sizes in `cqw` of the panel, as Standard. Contrast on the screen surface
(luminance 0.005) in both themes: the lowest of 63 texts is 6.6 (the grey labels and an off channel's "off"; measured). The amber of a live reading is about 13 and the grey of a stale one about 5.4 (computed from the colours, not measured on the page).

## Checks

- Unit tests: `lib/bench/view/settings.test.ts` has two more (the look through the three levels and back at each,
  cleared everywhere, independent of the units of the same level, round trip; a stored look that is none of the three
  and settings stored before the look). The 116 bench tests pass on Node 26.8.1 and on Node 22.24.0 (the stored-settings expectation of U2's round-trip test gained `look: 'standard'`).
- Browser, static export on 3061: 67 passed, 0 failed (59 before). New: l1–l8 in `check-looks.mjs` (README there).
- `npm run verify`: typecheck passes; `npm test` 2162 of 2166 pass, 3 skipped, 1 fails: the plotter's "every analysis job on 10M samples yields within 10 ms…" timing test (slice 15.5 ms, hover 16.8 ms on this laptop; not the bench), which stops the chain. Run separately after it: `npm run check:repo` passes (9 checks) and `npm run build:export` passes (71 routes).

## Open

- **The meter's Stats block** (min, max, mean, standard deviation, peak to peak, count) and the supply's Statistics
  rows: they need the worker to compute statistics over every reading, not only those that reach the page. A later
  step, with the worker's protocol.
- **Trip and CC states were not seen on the page**: the simulated supplies do not trip or limit; the badges follow
  the state's `ovp`, `opp`, `fuse` and `mode` and were read in the code only. No link (lost, frozen) likewise: the
  check covers a paused meter.
- **Ranges and functions other than DC V on 40 V** were not seen in the new looks (as in U2); the reading's box takes
  its width from the same `ReadingFormat`.
- The drawn front repeats the model name of the card's head and Remote of the status line.
- The power's four decimals are those of the product, more than the supply's own display (one decimal).
- A look per instrument class (every meter) would be one more scope in `chainOf`.
- The high-contrast theme was not looked at with the new looks.

- Of the six final pictures, three were looked at as taken from the static export (Screen light and phone, Front
  panel dark); the other three (Screen dark, Front panel light and phone) were looked at in the dev server's
  rendering before the power's unit changed from W to mW, and not again after.

Pictures (on the workstation, not in the repo): `.local/bench-u3/final/u3-screen-desktop-dark.png`,
`u3-screen-desktop-light.png`, `u3-screen-phone.png`, `u3-panel-desktop-dark.png`, `u3-panel-desktop-light.png`,
`u3-panel-phone.png`.
