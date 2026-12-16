# Instrument control: step U4, the bench view (an experiment)

The owner, 2026-12-15: "I want to experiment with some additional looks. I want to have a view where the full front
panel of the instruments is recreated and shown in a modernized style. The idea is that it should be possible to
interact with the buttons in this panel. One–two instruments per row, and the possibility to only show a single
instrument, switching between the active ones from a list, maybe as buttons above the shown instrument similar to
the tab buttons we use in the header in some tools. Develop this idea further to make it look really good and
polished."

Page-side only: the worker, its protocol, the drivers, the command policy and the log files are untouched. The tool
is still read-only: nothing new is sent to an instrument.

## What there is

**View: Cards / Bench** in the Instruments bar (the page's level; Cards is the default, the choice is remembered).
Bench replaces the grid of cards with each instrument's whole front panel, drawn flat in the site's own style and
tokens, in the half-rack box's proportions (222 : 88). The name is "Bench" (Bokmål "Benk"): "Front panel" is already
a card look, and this is the bench with the instruments standing on it. Visitors: [howto.md](howto.md), "The bench
view". Files: [modules-page.md](modules-page.md).

## The real front panels, and where this is from

The repo had the screens (docs/bench/img) but not the fronts. One web sub-agent read Rohde & Schwarz's public user
manuals (told the model names only):

- HMC8012 User Manual v06, ch. 2 "Description of the Operating Elements", fig. 2.1; limits §1.10; menus ch. 3–6.
  `https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/pdm/cl_manuals/user_manual/5800_4505_01/HMC8012_UserManual_de_en_06.pdf`
- HMC804x User Manual v05, ch. 2, fig. 2.1 (the HMC8043's whole front) and fig. 2.3 (the HMC8042's keys and
  terminals); ch. 3–4.
  `https://scdn.rohde-schwarz.com/ur/pws/dl_downloads/dl_common_library/dl_manuals/dl_user_manual/HMC804x_UserManual_de_en_05.pdf`

What both fronts share (fig. 2.1 of each): a case 222 × 88 × 280 mm; a 320 × 240 colour display at the far left
(about 30 % of the width, the upper three quarters); under it a round POWER key (standby) with "POWER" printed, a
USB-A socket for a stick, and the maker's logo; right of the display a column of six blank soft keys, five beside
the on-screen labels and a sixth lower with a return arrow; a raised right half with the model's title strip, a
block of 3 × 4 keys (above each a small blue SHIFT legend: 7 8 9 / 4 5 6 / 1 2 3 / 0 . −), a column of four keys
(SETUP with "←", SAVE RECALL with "ESC", HELP with "ENTER", SHIFT), a knob that is also a push button with four
arrow keys round it, and the terminals in a strip along the bottom.

- **HMC8012 block:** DC V, AC V, Ω / DC I, AC I, CAP / SENSOR, a diode-and-sound symbol, MEAS / HOLD, NULL, TRIG.
  The active function key is lit white. The left and right arrows pick a digit; up and down have no function
  (§4.2.2). Terminals left to right: FUSE (F10H250V); LO (black) and HI (red), "SENSE 4W Ω", max. 200 Vpk; A
  (blue, "Fused max. 10 A"), COM (black), V Ω (red), "CAT II 600 V", max. 1000 Vpk.
- **HMC8012 soft menus:** DC V page 1 Auto Range, Range Up, Range Down, 2nd Function, PAGE 1|2 (also on
  docs/bench/img/hmc8012-local.png); page 2 ADC Rate, Auto Zero, Input Imp. (and NULL, from the text). MEAS: STATS,
  LIMIT, LOGGING, POWER. In remote the column has one key, "Unlock Keys" (hmc8012-remote-stats.png).
- **HMC8042 block:** CH1, CH2, USER 1 / CH1 ON/OFF, CH2 ON/OFF, USER 2 / ARB, ADV, MEAS / MASTER ON/OFF, TRACK,
  TRIG. No VOLTAGE, CURRENT, FUSE or OVP hard keys: those are soft keys (the channel's short menu: U, I, Arb,
  Fuse; the text says VOLTAGE and CURRENT). Lit: the selected channel, CHn ON/OFF and MASTER while on, TRACK; TRIG
  blinks while it waits; white is the only key colour the manual states. Under the knob: "PUSH LONG FOR LIVE
  MODE". Terminals: a printed DERATING graph, then "− CH1 +" and "− CH2 +" (4 mm sockets, max. 250 VDC to earth,
  "0-32V/0-5A/50W max."). No sense and no earth socket on the HMC8042's front (rear terminal block; only the
  HMC8041 has front sense sockets).
- **Not verified:** the HMC8042's socket colours (fig. 2.3 draws red under "−" and blue under "+", the HMC8043's
  figure the other way and without ± print): drawn here dark for − and red for +. The order of the soft keys on
  the HMC8012's page 2 and the menus of the functions other than DC V come from running text, not screenshots.

## Deliberate differences from the real fronts

| What | Why |
| --- | --- |
| No logo, no header bar; the plain model name and "Digital multimeter" / "Power supply". | No trade dress. |
| The display is 40 % of the width (about 30 % on the instrument) and 4 : 3. | So the reading can be read at two per row. |
| The soft keys carry a small bar in the colour of their kind; the instrument's are blank. | The kind of every key must show. |
| A lit key has a slit of light at its top edge, not a lit cap. Armed is amber and output-on green; the instrument lights white only. | One light language with the Screen and Front panel looks (U3). |
| The soft-key pages are the tool's own arrangement: a meter has Auto Range … PAGE 1\|2, then ADC Rate, Auto Zero, Input Imp., Unlock Keys; a supply the channel's Voltage, Current, Arb, Fuse, then Unlock Keys. The same pages are shown for every meter function. | In remote the real column holds only "Unlock Keys"; a front with one label would say little. NULL is a hard key, so page 2 does not repeat it. |
| "Take remote" (the link key while the front panel is given back) is not a label of the instrument. | The way back must be where the way out was. |
| The SHIFT legends of SETUP, SAVE RECALL and HELP (←, ESC, ENTER) are not drawn; the block's digits are, from 700 px of front width. The terminals' fine print from 1000 px. | Unreadable below that. |
| Under 540 px of its own width a front is not in proportion: it flows. | See "Phone" below. |

## The keys and their kinds

Every key is a `<button>` with a name; `data-kind` and its look say the kind, and `aria-describedby` says it in a
sentence. With HELP lit, any key only explains itself.

**View keys** (accent colour; they change this page only, and work):

| Key | What it does here |
| --- | --- |
| PAGE (soft) | Flips the two pages of soft keys. |
| MEAS (meter) | Puts Stats, Limit, Logging, Power on the soft keys; lit while open. |
| Back (the sixth soft key) | Leaves the MEAS menu. |
| Stats, Reset (soft, in MEAS) | The page's own statistics under the reading: Min, Max, Mean, StdDev, PktoPk, Count, titled "Stats · of the readings shown here". Counted from the press, of the readings that reach the page (at most about ten a second), also while the front is not drawn (single mode). Not the instrument's statistics; the message says so. |
| CH1, CH2 (supply) | Choose the channel the soft keys show (their second line: "CH2 700 mV"). The key's light stays the instrument's own selected channel; the message says the instrument's selection is unchanged. |
| HELP | Help on: every key then only says what it does. |

**Control keys** (neutral caps; pressable, refused through `requestControl`, answered in the strip under the front:
what the key does on the instrument, then "Instrument control is read-only for now: nothing was sent to the
instrument. Control comes in a later step."):

- Meter: DC V, AC V, Ω, DC I, AC I, CAP, SENSOR, diode, HOLD, NULL, TRIG; SAVE RECALL; ◀ ▶ and the knob; soft:
  Auto Range, Range Up, Range Down, 2nd Function, ADC Rate, Auto Zero, Input Imp., Limit, Logging, Power.
- Supply: USER 1, USER 2, ARB, ADV, MEAS, TRACK, TRIG; SAVE RECALL; the four arrows and the knob; soft: Voltage,
  Current, Arb, Fuse.
- **Output keys** (a control key's sub-kind, rounder with a second amber edge; the chip says "Output key"): CH1
  ON/OFF, CH2 ON/OFF, MASTER ON/OFF. And "All outputs off" in the bench's bar: red, broken edge, `aria-disabled`
  but focusable, and a press says why it does nothing yet.

**Local-only keys** (flat, broken edge, `disabled`, so not focusable; the name says they work at the instrument
only): POWER, SETUP (it holds the interface settings: changing them would cut the link), SHIFT (the number pad), and
on the meter ▲ ▼ (no function on the HMC8012).

**The one real action:** the soft key "Unlock Keys" (page 2) calls the worker's existing `panel` (give the front
panel back), and "Take remote" takes it again; the same as the buttons in the line above the front.

## The control seam

`lib/bench/view/control.ts`: `requestControl(instrumentKey, action): { ok: true } | { ok: false, reason:
'read-only' }`. Today it returns the refusal for everything and sends nothing. The control step implements this one
function (hand the action to the worker's command policy); `FrontPanel.press` and the bar's "All outputs off"
already call it and show a refusal. `lib/bench/view/fronts.ts` `keyAction(front, keyId, state)` maps a key to its
action (toggles ask for the other state). The actions:

| `kind` | Fields | Keys |
| --- | --- | --- |
| `meter.function` | `value`: VOLT, VOLT:AC, CURR, CURR:AC, RES, CAP, TEMP, DIOD | the function keys |
| `meter.range` | `value`: auto, up, down | Auto Range, Range Up, Range Down |
| `meter.second`, `meter.rate`, `meter.autoZero`, `meter.inputZ` | | 2nd Function, ADC Rate, Auto Zero, Input Imp. |
| `meter.null` | `on` | NULL |
| `meter.hold`, `meter.trigger` | | HOLD, TRIG |
| `meter.measure` | `what`: limit, logging, power | the MEAS menu |
| `supply.voltage`, `supply.current`, `supply.fuse`, `supply.arb` | `channel` | the channel's soft keys |
| `supply.output` | `channel`, `on` | CH1 ON/OFF, CH2 ON/OFF (arming) |
| `supply.master` | `on` | MASTER ON/OFF |
| `supply.allOff` | | "All outputs off" (instrument key '') |
| `supply.track`, `supply.trigger` | | TRACK, TRIG |
| `supply.user` | `slot` | USER 1, USER 2 |
| `supply.menu` | `menu`: arb, advanced, measure | ARB, ADV, MEAS |
| `supply.select` | `channel` | not asked by a key today (CH1/CH2 are view keys); for the control step |
| `panel.menu` | `menu`: save | SAVE RECALL |
| `panel.arrow` | `dir` | the arrows |
| `panel.knob` | | the knob |

`isOutputAction` marks `supply.output`, `supply.master` and `supply.allOff`. Values (a voltage, a range) are not in
the actions yet: the real keys open an editor, which the control step has to design.

## Design decisions

| # | Decision | Why |
| --- | --- | --- |
| 1 | HTML and CSS, not one SVG: a front is a size container and every size on it is `--u`, a hundredth of its width. Only the terminals are an SVG. | Real `<button>`s with focus rings and hit areas, the live `ScreenFront` reused as it is, and the same crispness as an SVG. |
| 2 | The display is U3's `ScreenFront` (`bezel` false) with its sizes for this place under `[data-deck]`, written by the same `paintValues` as the cards (`frontPaint.ts`, taken out of `InstrumentPanel`). | The same value in every view, by construction. |
| 3 | The body follows the theme (tokens: a case, a raised plate, caps with an edge under them); the display is the fixed dark screen. | The brief. |
| 4 | A press moves a key down by 0.22 u and takes its edge away; lights fade in 0.28 s; none of it under `prefers-reduced-motion`. | Depth without skeuomorphism. |
| 5 | The answer to a key is a strip under its front, which stays until the next key or "Clear"; before a press it holds the legend of the kinds. | Not a modal, not a toast; and the kinds are explained where the keys are. |
| 6 | While an instrument is not read (given back, lost, not answering, frozen, disconnected) the front is desaturated, the display's glow is gone, the state lights are dark, an amber or red plate across the display says why in words, and the state line above is a filled banner. The screen's own "not updating" plate is hidden under it (one message, not two). | What the lights last said may no longer hold. |
| 7 | **Phone:** under 540 px a front flows: the display (256 px high, so the five soft keys beside it are 46 px) over the keys (46 px rows), the knob and arrows, the terminals. Two per row stand one over the other under 760 px of window. Reflow, not tap-to-zoom. | Every key becomes a 44 px target with no extra step, and nothing has to be learnt. |
| 8 | Density: two, one (fronts up to 1080 px), single; `densityFor(width)`: single under 760 px, one under 1180 px, else two; the visitor's choice wins and is remembered, "Fit the window" gives it back. | A default with an obvious way back. |
| 9 | Tabs are `PillTabs` unchanged: the tab's content (mark, model, serial's end, reading, trouble mark) is its `icon`, its accessible name comes through `tabProps` ("HMC8012, serial SIM0001: Logging"). The reading is `aria-hidden` (it would be read out ten times a second). | Reuse without a change to a shared component. |
| 10 | A front that is not shown is not in the page; the bench writes one text per tab an update and feeds the statistics. Its view state (menu, page, help, channel) is kept by the bench for the visit. | No per-update work for hidden instruments. |
| 11 | In single mode on a window of 1100 px or more, the details (the card's back items, pinned first, with their pins) are beside the front. | The spare room. |
| 12 | The Look switch and "Show details on all cards" are not shown in the bench view; Settings is. A card's look, pins and units keep their settings; the fronts use the units and the pins. | They are the cards'. |
| 13 | Settings stay version 1: `view`, `density`, `shown` are new fields read with defaults (cards, by width, the first). | Stored settings from before read as the cards. |

## Self-critique, first round (after the first complete version; all fixed)

1. The line above a front wrapped into three rows and took a third of the card: now two (who and file; state and buttons).
2. The display was half empty: the reading and the screen's base size went up to what fits a negative reading with its unit.
3. A key's light was a dot in the corner that sat on the legend ("DC V", "CH1"): now a slit along the top edge, with the legend moved down a little.
4. SETUP, SAVE RECALL and the two-line keys had their own smaller, uneven sizes: one legend size, and one smaller for all two-line keys.
5. The terminals' names were about 7 px and the sockets small: larger sockets and names.
6. The strip's legend took three lines: shortened to one or two.
7. Case, plate and card were nearly one colour in the dark theme: the case darker against the plate.
8. A supply's "6.000 V" and "10.7 mA" touched the divider between them: centred in their halves.
9. The SHIFT legends "ESC" and "ENTER" ran into the legends of SAVE and HELP: left out; the digits stay.
10. The terminals' fine print was about 6 px at 800 px of front: drawn from 1000 px.
11. On a phone the meter's unit was cut off: the reading's size now fits ten characters and the unit in the flowing front.

## Self-critique, second round (all fixed)

1. A disconnected or given-back front still showed its lights lit, a supply's output key green: state lights are dark while not read.
2. Two amber plates on a front that is not read ("not updating" and the reason): the reason only.
3. The "Ω" legend was smaller than its neighbours: set larger.
4. A paused or lost front's state banner shared its row with the buttons and wrapped badly: the banner takes the row.
5. The message for Stats read "Stats off — Stats on: …" (the key's old label as its name): the name is "Stats".
6. Two per row on a phone gave 30 px keys: one over the other under 760 px.
7. A meter's status line wrapped "USB VCP" onto a second line of the display: the line is set a little smaller and tighter, and holds on one line with Slow and Trig: Auto (longer words, "Medium", may still wrap).

## Measurements

Static export on 3061, headless Edge, four simulated instruments logging, 10 s per density (`Performance.getMetrics`;
script + layout + style time as a share of one core). The whole check's run, with U3's looks measured in the same run:

| View | CPU | Layouts a second | Style recalculations a second |
| --- | --- | --- | --- |
| Bench, two per row | 0.64 % | 9.1 | 18.5 |
| Bench, one per row | 0.77 % | 9.1 | 18.2 |
| Bench, one at a time (three instruments on tabs only) | 0.82 % | 9.2 | 13.9 |
| Cards: Standard / Screen / Front panel | 0.98 % / 1.18 % / 1.24 % | 9.5 / 9.7 / 9.3 | 59.6 / 59.1 / 59.3 |

The bench costs less than the cards (a front has fewer live elements than a card with its pins). Contrast, lowest
measured: key legends 4.7 dark ("ON/OFF", the second line of an output key) and 5.9 light; the display's texts 5.3;
the strips' messages 6.6; bars and heads 7.1. A front is 580 px wide at two per row on a 1280 px window, 1050 px at
one per row, 796 px in single mode; width / height 2.523 at each. At 390 px every key is at least 44 px.

## Checks

- Unit tests: six more in `lib/bench/view/settings.test.ts` (the fronts' legends from the manuals; every control key
  has an action and no other key has one, and every action is refused; toggles and the page's channel; the lit
  function key and the soft keys by menu, page and link; the view, density by width and shown instrument with
  storage; running statistics against sums written out). The 122 bench tests pass on Node 26.8.1 and Node 22.24.0.
  **They are in the settings' test file for a reason outside the bench:** `scripts/run-unit-tests.mjs` gives node
  every compiled test file on one command line; on this workstation (a long temp path) a 347th file takes that
  line past Windows' 32 767 characters and `npm test` then exits 1 without a word. With the tests folded into an
  existing file it runs. The runner should pass a pattern or a short path (not changed here: it is every tool's).
- Browser, static export on 3061: 81 passed, 0 failed (67 before). New: d1–d13 in `check-deck.mjs` (README there);
  `node check.mjs --deck` runs them alone. The page's messages to its worker are recorded from before its scripts
  run: across 182 presses of control keys, MASTER and "All outputs off" the list stays "hello, simulate, log"; the
  link key adds exactly `panel` each way. After the last change (the reading's size in a front, 4.3 to 4 u) the
  export was built again and `--deck` run again: 17 passed, 0 failed; the 81 are from the build before it.
- `npm run verify`: typecheck passes; `npm test` 2168 of 2172 pass, 3 skipped, 1 fails and stops the chain:
  `lib/serial/page/colorRules.test.ts` "colour rules: priority, scope, target and ANSI runs against brute force"
  (a comparison, not a timing; outside the bench and untouched; it passed three times of three when run alone).
  Run separately after it: `npm run check:repo` passes (9 checks), `npm run build:export` passes (71 routes).

## Open, for the owner

- **Pull control forward?** The fronts make the missing control obvious: 90 keys of the four fronts answer "read-only". The seam
  is one function. The smallest useful step would be the supply's set values and the meter's function, range and
  rate; outputs (arming, master, All outputs off) need the plan's safety rules first.
- **Which view keys are worth having?** Stats is the page's own (throttled readings) and says so; the instrument's
  statistics need the worker to count every reading (open since U3). HELP and PAGE are cheap. Is "CH1 / CH2 choose
  what the soft keys show" clear enough, when the key's light shows the instrument's own selection?
- **The soft-key pages** are one arrangement for every meter function (DC V's). Per-function menus (AC filter,
  2-/4-wire, sensor type) can follow the manuals when control comes.
- **The display is larger than on the instrument** (40 % against about 30 %): right, or should the proportions be
  exact and the reading smaller?
- **The HMC8042's socket colours** are not verified (drawn dark − and red +): a look at the instrument settles it.
- **Not seen on the page:** lost, not answering and frozen fronts (the simulated bench cannot lose an instrument;
  given back and disconnected were looked at and use the same look, with a red plate for those three), OVP, OPP and
  fuse trips, CC, a meter function other than DC V, the high-contrast theme, a browser without Web Serial (the
  page's own warning stands above the bench as in the card view; the empty bench then offers only the simulated
  instruments), real instruments.
- **Not checked by the browser check:** hover and pressed looks, the terminals' texts (SVG), `prefers-reduced-motion`.
- A front's message strip is lost when the fronts are laid out anew between single mode and a grid (a window resized across 760 px with the density on automatic, or the density changed): the fronts are made again; their menus, pages, HELP and Stats are kept.
- In single mode the details are longer than the front on a wide window, so there is empty room under the front.
- At two per row on a 1280 px window the soft-key labels are about 7.5 px and a front's display text about 8.7 px:
  readable, small. One per row or single mode is the comfortable size there.
- The bench has no place for a card's look or for "pinned on the front": pins show only in single mode's details.

Pictures (on the workstation, not in the repo): `.local/bench-u4/final/u4-two-dark.png`, `u4-two-light.png`,
`u4-single-dark.png` (tabs, Stats on, the details beside), `u4-control-pressed-light.png` (MASTER and "All outputs
off" pressed), `u4-given-back-dark.png`, `u4-phone-single-dark.png`. Each was looked at once on the export; all but
the phone's on the build before the reading in a front went from 4.3 to 4 u, and the single-mode one also before the
status line was tightened (it showed "USB VCP" wrapped).
