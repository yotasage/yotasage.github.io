# Instrument control: step U2, the owner's first feedback on the page

After trying `/instruments/main#sim` on 2026-12-15 the owner said the look is good, and:

1. "The cards for each instrument are quite busy. All the statistics do not feel necessary to show all the time.
   Maybe each card could have a button somewhere that flips the page of that card, showing the statistics of that
   specific instrument until flipped back."
2. "About units, I want it to be configurable with a default for the tool and a per instrument default. Maybe
   instrument type or model default. I prefer the SI prefixes."
3. They did not understand what "stop confirmation" meant when asked about it.
4. (Later the same day) "Maybe the cards could offer pinning certain statistics and similar to the card front?"

Page-side only: the worker, its protocol, the drivers and the log files are untouched.

## What was decided

| # | Decision | Why |
| --- | --- | --- |
| 1 | A card has a front and a back; the head, the state line, what needs attention and the buttons belong to neither and are always there. | Trouble and the actions must not be hidden by a view choice. |
| 2 | The button is words ("Details" / "Back to reading") in the card's head, with `aria-expanded` and `aria-controls`. Which side shows is remembered per instrument; "Show / Hide details on all cards" is in the Instruments bar. | No mode one cannot leave; an icon alone would not be found. |
| 3 | Both faces sit in one grid cell. The hidden back is `display: none`; the hidden front stays in the layout (`visibility: hidden`, `inert`). | A card is never shorter on its back, so nothing above the fold jumps; it does get taller where the back needs it (about 290 → 530 px for a meter at 1280 px). Giving the front the back's height would have made every card tall and half empty, which is what the owner did not want. |
| 4 | The turn is a 140 ms fade and 4 px rise, none under `prefers-reduced-motion`. | A 3-D turn of a size container with live text cost more than it showed. |
| 5 | Only the face that shows is written at the live rate. The hidden face keeps its last text. | The back has up to 13 live items a card. |
| 6 | Missed answers + faults + lost connections > 0 shows a mark with the count in the head while the front shows; it turns the card and puts the focus on the flip button. | Trouble is not hidden on the back. |
| 7 | Everything on the back is one table (`components/Bench/items.ts`); the back, the pins and the settings panel's lists render from it. | The owner's pins, and the next step's card faces. |
| 8 | Pins: a pin beside every item of the back (`aria-pressed`, 24 px, 34 px on a phone); pinned items are a row of chips under the file line, each with its ×. A pin pressed on a card is that instrument's own choice; "Use these on every <model>" makes it the model's and "As <model>" goes back to it; the settings panel lists each model's pins with "Unpin all". | One choice for every HMC8012, and an instrument can still differ. The reading's box does not move when a pin is added (checked). |
| 9 | Units: SI prefixes (the tool's default) or base units, at three levels (tool, model, instrument), each of the lower two may inherit. | The owner's words. |
| 10 | With prefixes, a meter with a known range takes the range's prefix, and the text is the base-unit text with the point moved. | As the meter's own display; the digits stand still within a range; no digit is invented or dropped. So a meter on its 40 V range reads volts in both settings. |
| 11 | Without a range (a supply's values, CONT, DIOD, temperature, and FREQ, whose range is its voltage input's) the prefix follows the value, with hysteresis (kept while the value in it is 0.95 to 1050). A supply's 4 decimals of amperes allow mA and nothing smaller. | No flipping at a boundary; no invented digits. |
| 12 | No kV and no kA; no prefix on °C. | A 1000 V range reads volts on the instrument. |
| 13 | Settings are a section inside the Instruments card, opened by a "Settings" button; one instrument's own are on its card's back. | A dialog would cover the readings. |
| 14 | One `localStorage` key, `bench.settings`, version 1, read defensively. | The brief. |
| 15 | The stop question says what stops and that the files are kept: "Logging has run for 0:11:30. Stop logging on every instrument? The files so far are kept." / "Stop logging" / "Keep logging"; a card's own: "This log has run for … Stop logging this instrument? Its file so far is kept."; what ends a log by the way (Disconnect, Disconnect all, removing the simulated instruments): "…and this would stop it. The files so far are kept." / "Stop logging and go on". It is a setting: "Ask before stopping a log that has run for [10] minutes", on by default. | The owner did not know what the "stop confirmation" was. |
| 16 | Firmware moved from the head to the back. | The head is who it is and how it is. |

## The extension point for card looks (the next step)

- The setting: add `look` to `ViewSettings`, `VIEW_DEFAULTS` and `READ` in `lib/bench/view/settings.ts`; it then
  resolves through tool, model and instrument like `units`, and `setView` / `inherited` serve its pickers.
- The face: `FrontFaceProps` in `components/Bench/InstrumentPanel.tsx` is what a front face gets (the instrument,
  the units, the meter's `ReadingFormat`, the pinned items, the item context, `onUnpin`). `StandardFront` is the one
  face today, rendered at `<StandardFront … />` inside `data-face="front"`; a look is another component with the
  same props, chosen there by the resolved setting. A face renders `data-live` elements by name (see
  modules-page.md, "Live names") and `paint` in the panel fills them; a face that needs other live values adds its
  names to `paint`, or takes items from `items.ts` by id.

## Checks

- Unit tests: `lib/bench/view/format.test.ts` (10 tests; tables written by hand: every meter function's unit, the
  point moved, each HMC8012 range of V, A, Ω and F with negative values and zero, base units equal to the old
  format, hysteresis, far over range, a supply's V and A as sent) and `settings.test.ts` (5: units and pins through
  the three levels and back, faces, the stop question, storage). The 114 bench tests pass on Node 26.8.1 and on
  Node 22.24.0.
- Browser, on a static export on 3061: 59 passed, 0 failed (47 before). New: v1–v10 (front and back, the hidden
  face, remembered over a reload, all cards, the trouble mark, pins, pins per model, units at three levels,
  unreadable storage), u4 and u5 (the stop question's setting); u3 and b4 follow the new words and units. The new
  checks are in `check-view.mjs`. The older checks read rows and rows a second from the fronts, where v8 pins them
  for both models through the page's own controls.
- The trouble mark needs an instrument that misses an answer, which the simulated bench cannot do: the check
  changes the worker's message on its way into the page (`timeouts` of one instrument set to 3). The count itself
  is the worker's.
- The downloaded files are checked by the same row patterns as before (base units, `E` notation) while the page
  shows `10.7 mA` (c2 with b4).

## Open

- **A meter range other than DC V's.** The driver reads the range of every function from `CONF?`; the prefix rule
  is tested on the HMC8012's ranges by table, but only DC V on the 40 V range has been seen on the page (the
  simulated meters are fixed there, so "SI or base" shows no difference on a simulated meter's reading; it does on
  the supplies and in the range and null value).
- **A supply's values follow the value, not a range**: 10.7 mA where the HMC8042's own display says 0.0107 A.
  The owner's example had mA; a "as the instrument" choice per model would be one more value of `units`.
- **The back on a phone is long** (about 1270 px for a supply: one item a line, so that the pins are 34 px).
- **A card grows when turned to its back**; the cards of its row grow with it.
- The pins of a model are edited from a card ("Use these on every …"); the settings panel only lists and clears
  them. Pins cannot be reordered except by unpinning.
- The tooltips of the counters are still tooltips (a phone does not show them).
- The high-contrast theme, a lost or frozen instrument on screen, and real instruments were not looked at.
- `scripts/harness/bench/ui/check.mjs` is 43 kB (41 kB before the step): the next change to it should move a
  section out, as this step's checks are in `check-view.mjs`.

Pictures (on the workstation, not in the repo): `.local/bench-u2/final/u2-desktop-dark-front.png`,
`u2-desktop-dark-flipped.png`, `u2-settings.png`, `u2-phone.png`, `u2-phone-back.png`.
