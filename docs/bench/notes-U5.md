# Instrument control: step U5, fixes from an independent review of the bench view

Another session looked at the page at 1280 and 390 px, light and dark, in English and Bokmål, and left twelve
findings. During the step the owner decided three more points (A–C below). Page-side only, as U4: the worker, its
protocol, the drivers, the command policy and the log files are untouched, and the tool is still read-only (nothing
new is sent to an instrument). For visitors: [howto.md](howto.md), "The bench view". Files:
[modules-page.md](modules-page.md).

## The twelve findings

| # | Finding | What was done | Before → after (measured, static export, headless Edge) |
| --- | --- | --- | --- |
| 1 | "All outputs off" was the loudest control (red, broken edge, power icon) and does nothing. | Drawn muted: a thin solid border, no red, no icon, the label "All outputs off (not yet)" / "Alle utganger av (kommer)", `aria-disabled` and focusable. Its reason is a popover over the page, on a press or on keyboard focus; Escape or leaving closes it. | Border 2 px red dashed → 1 px solid grey; the bench's height is the same with the reason open. |
| 2 | Two per row at 1280 px could not be read (legends 8.7 px, second lines 7.9 px, soft labels about 8 px, status line about 7 px; reading 22 px). | The width's default is one per row under 1500 px (`densityFor`). Every size on a front has a floor of 10.5 px (`--f`; a drawing's text by its scale; SHIFT digits 10 px). **Decision:** two per row stays selectable at every width, and a front that is too narrow to keep its proportions with that floor (under 680 px of its own width) flows: the display over the keys (U4's phone layout, with the knob beside the keys from 540 px). The reading fills its display: 4.25 u of the front (a sign, seven digits and a two-letter unit take 88 to 90 % of the display's width), the range and null lines spread over its height. | Smallest text at 1280 px: 7 px → 10.5 px in each density (one per row 10.5, two per row 10.5, one at a time 12.0; also 10.5 at two per row on 1600 px and one per row on 1024 px). Reading at the default density on 1280 px: 22 px → 45 px; two per row there 54 px (flowing), one at a time 51 px; 2.5 to 3.6 times the next largest text on the display. Keys at two per row: 37 × 26 px → 79 × 46 px. |
| 3 | Colour said a key's kind (MEAS, HELP, CH1, CH2 always teal), not its state. | A fill is only for lit keys (the meter's function, NULL, the MEAS menu, HELP on, the selected channel: accent; armed: amber; output on: green), and a lit key's light is long (64 % of the key against 24 %), so the state is a shape too. The kind is a shape: a corner tick (view), a plain cap (control), rounder with a thin second line (output), a broken edge (instrument only). Soft-key labels are one colour with a thin edge for view and link. | Unlit MEAS, HELP, CH2: the cap's own colour. Light 42 px lit against 16 px at one per row. |
| 4 | Read-only was said too often: a legend under every front, a long sentence on every press. | One legend, in the bench's bar. A front's strip is empty (no background) until a key is pressed. Answers are short: "DC I: measures DC current. Not sent (read-only)." (the key's name, then its sentence without the name). | 3 lines per answer → 1. |
| 5 | The strip grew from one to four lines and "given back" added a row and a paragraph: cards and their neighbours jumped. | The strip's place is two lines high at all times; a longer answer is held to two lines with **more**, which lays the whole answer over what is under the front. The state row has the height of a two-line banner at all times and the state shares it with the buttons; the front's header is one line (the file's name gives way). | Two per row: the four fronts' heights are identical before and after a control key, a view key, Stats on, "more" opened, given back and taken again (7 readings, 1 set of heights). |
| 6 | Given back said the same sentence three times. | The banner stays; the display says "Local" (a filled annunciator) and "not updating", with no plate; the paragraph is gone. Lost, not answering, frozen and disconnected keep their plate. | 3 → 1. |
| 7 | 23 tab stops per front. | A front's keys are one tab stop (a roving `tabindex` kept in the DOM); the arrow keys go to the nearest key in that direction by the keys' rectangles, so it follows the drawn grid in both layouts; Home and End. The line above a front keeps its normal tab stops. "Skip the instruments" (in sight on focus) puts the focus on the files list. | 28 focusable keys per front → 1 tab stop. |
| 8 | HELP had no `aria-pressed`, the strip did not change, local keys could not explain themselves. | HELP is a toggle with `aria-pressed`; while it is on the strip says "Help is on: press any key…" and every answer has a HELP chip. Local keys are `aria-disabled`, in the roving group, and a press says what they do and "Works at the instrument only." in any mode. | |
| 9 | On a phone the first reading was about 1 400 px down. | On a phone: the Instruments bar's buttons are on **Manage** (Add instrument stays while nothing is connected), the session bar's note field, advice and size on **Note and advice**, the bench's bar and legend come after the fronts, a front's display comes before its state and buttons, and the reading stands high in the display. While a log runs a sticky strip at the window's bottom has the time and Stop all (the stop question after the set minutes applies; the document's `scroll-padding-bottom` keeps focused content above it). | First front's reading at 390 × 844 while logging: ends 1 489 + 33 px → 684 px down. Instruments bar 381 → 74 px, session bar 347 → 162 px, strip 61 px. |
| 10 | "Nothing is being logged." stood beside "Written this session 2.08 kB" and an events file "being written". | Page-side only (no change in the worker): the session's size is shown once a run has a data file; while nothing logs the session's events file reads "open", with "The events file is finished when logging stops or the page closes." | |
| 11 | One at a time was the smallest front at 1280 px. | The details are a panel under the front, closed by default below 1700 px (beside the front from there), opened with **Details**, remembered (`settings.details`). | Front at 1280 px: 796 → 1 203 px (one per row 1 050 px). |
| 12 | The drawn display mixed languages in Bokmål. | Everything drawn on the instrument (annunciators, the display's labels and ages, soft-key labels and their sub-lines, the plate's title, the statistics) takes its words from English in both languages; bars, banners, strips, names and explanations are translated. | "Fjernstyrt", "Logg", "Område", "av" → "Remote", "Log", "Range", "off". |

Also: the display has a soft inner shadow and the keys a little more depth (a deeper edge and a faint cast shadow).

## Decided by the owner during the step

- **A. The cards' "Front panel" look is gone.** Cards keep Standard and Screen. A stored look `panel` at any level
  (tool, model, instrument) is read as Screen, silently. The drawn front of a card, its styles and its words are
  removed; a whole front with keys is the bench view.
- **B. The knob turns**, on the page only. A drag round its centre (pointer capture, also touch; `touch-action:
  none` on the knob), with detents of 15° (24 a turn) and a short eased settle (none under
  `prefers-reduced-motion`). The wheel turns it only with Ctrl held or while the knob has the focus: a plain wheel
  over a knob scrolls the page. **Keyboard, the choice made:** Enter or Space on the focused knob starts "turning"
  (a dashed ring, `aria-pressed`); the arrow keys then turn it a step and do not move among the keys; Escape,
  Enter again or leaving the knob ends it. A click with the mouse is still the knob's push. Every detent goes
  through the seam as `{ kind: 'knob.step', steps: ±n }` (refused as read-only), and the strip answers once per
  gesture (a drag, a run of the wheel, a stay in turning mode): "Knob: sets the selected value. Not sent
  (read-only)." It is a button with a name and a description, not a slider (it has no value); a screen reader
  hears the one answer per gesture. The angle is not remembered.
- **C. "Instruments that differ"** in the Settings panel: every instrument with a setting of its own (units, look,
  pins; the side a card shows is a view state and is not listed), known from the stored settings also when it is
  not connected, one line per setting with its value in words and the card's own "As …" button, and "Reset all",
  which asks in place first. `overrides`, `clearOverride`, `clearOverrides` in `lib/bench/view/settings.ts`.

## Checks

- Unit tests (in `lib/bench/view/settings.test.ts`, for the reason in notes-U4.md): the density by width with the
  new step at 1500 px, the details setting, `knob.step` refused, the stored `panel` look at three levels, the
  overrides. The 124 bench tests pass on Node 26.8.1 and on Node 22.24.0.
- Browser, static export on 3061: 97 passed, 0 failed (81 before), all parts, run once on the export built after the last change. New: r1–r13 in `check-u5.mjs` (one per finding, and r13 for the
  knob), o1–o3 for "Instruments that differ"; d1–d7 and l1–l8 changed with what they check (README there).
- `npm run verify`: typecheck passes; `npm test` 2 169 of 2 174 pass, 3 skipped, 2 fail and stop the chain, both timing budgets of the plotter under load and outside the bench ("exports on 10M samples × 4 run as sliced jobs…" and "every analysis job on 10M samples yields within 10 ms…"). Run separately after it: `npm run check:repo` passes (9 checks), `npm run build:export` passes (71 routes).

## Left for the owner

- **Two per row on a laptop flows** (the display over the keys, as on a phone, each front 890 px high at 1280 px).
  The other way would be not to offer two per row under 1500 px. Which is wanted?
- **The reading cannot be larger at the instrument's proportions:** it already takes about 90 % of the display's
  width; only a wider display (U4 made it 40 % of the front against about 30 % on the instrument) or fewer digits
  would give more.
- A phone's session bar hides the session's size with the note and the advice; the files list has each file's.
- The knob's wheel also turns it without Ctrl while the knob has the focus (after a click on it), as asked.
- Not looked at in a browser by this step: Bokmål as a whole page (r12 reads its words), the high-contrast theme,
  lost and frozen fronts, hover and pressed looks, a real touch screen on the knob.
- A meter's status line wraps "USB VCP" onto a second line in a display under about 300 px (two per row at
  1500 to 1700 px, and a phone).
- From notes-U4.md, still open: pulling control forward, the soft-key pages per function, the display's width
  against the instrument's, the HMC8042's socket colours.

Pictures (on the workstation, not in the repo), `.local/bench-u5/final/`: `u5-one-light-logging.png`,
`u5-one-dark-logging.png`, `u5-two-1600.png`, `u5-single-1280.png`, `u5-control-pressed.png`, `u5-given-back.png`,
`u5-phone-top-logging.png`, `u5-settings-differ.png`. Each was looked at once. `u5-one-light-logging.png` and `u5-two-1600.png` were looked at with their upper third blank (a mistake in the capture, since put right) and not again; all were retaken on the last build after three small changes that were not looked at again but measured: the supply's "max. 250 V" fine print on two lines (no text over a socket), a supply's channel values at 2.9 u (23 px between volts and amperes), and the legends of the key block a little lower where the SHIFT digits are drawn (the digit's box still touches the legend's on MASTER ON/OFF).
