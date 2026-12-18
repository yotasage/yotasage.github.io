# Instrument control's combined UI: the owner's later answers

Answers given in the chat after [ui-combine.md](ui-combine.md) was written (2026-12-16).

## C5: the HMC8042's Standard look

Confirmed: each channel is a row, CH1 above CH2, volts and amps side by side, as in the Screen look (Fable's base has
two columns with V over mA).

## C6: Remove an instrument

- **Remove hides** the instrument: the page keeps its own list of removed instruments (by model and serial number);
  the browser keeps its permission for the port. A removed instrument is never listed or connected: Connect all and
  Connect on load skip it. Remove is on each card's menu, in the inspector and in the rail's roster; it works on a
  connected instrument (disconnects first, behind the long-run question) and on a simulated one.
- **Forget the port's permission is an option in Remove's dialog** (`SerialPort.forget()`), for an instrument taken
  away for good; the dialog says the serial monitor on this site loses the port too, and that it comes back only
  through Add instrument and the browser's list.
- **A list of every hidden instrument in the Settings tab**, shown also while they are not connected, where each can
  be shown again or forgotten completely (dropped from the page's lists; the port's permission forgotten when the
  browser still holds it and the port is present).
- What the owner was told and accepted: the browser tells a granted port only by USB vendor and product, so two
  HMC8012s look alike; after a reload the page opens a port it does not recognise for a moment and asks `*IDN?` (as
  it does today), then closes it at once if the serial number is hidden, with nothing shown or logged. Within one
  visit a port once identified is not asked again. The meter stays in Local for a query over USB (hmc8012.md); the
  supply may show Remote for a moment, and the page sends `SYST:LOC` as it does when a session ends. Nothing else is
  ever sent to a hidden instrument.

## C7: the card experiments

- **Both Fold and Flip** (2026-12-16): every card has the fold-away strip and the flip button at once (`?cards=trends`;
  Sizes builds on it).
- **The supplies' volts must be plotted** (2026-12-16): a low-resistance load can pull a CV supply's voltage down, and
  that drop must show. Volts and amps each have a lane of their own, with a least span for its scale.
- **How much a trend holds** (2026-12-16): chosen as a tool-wide setting and per instrument: 1, 5, 15, 30 or 60
  minutes, or a custom length. The trend's own label says which ("Last 5 min"). Step C7c, after C7b.

## The top bar (2026-12-16)

- Light, dark and high contrast, and the EN/NB toggle, stay in the top bar as in every other tool (the site's
  `ToolHeader` controls), not at the rail's foot (C1 had moved them there).
- The settings button is a gear, the site's own (`GearIcon` in `components/UI/ToolHeader.tsx`, as in the time and date
  tool); the page's own `gear` icon read as a sun. Step C7d, after C7c.

## Arranging the instruments (2026-12-16)

- The cards and the bench view's fronts can be moved by dragging them to where they should stand. Step C7e, after C7d.
- **Two orders** (owner, 2026-12-16): one for the cards and one for the bench view's fronts; moving one does not move
  the other. The rail's roster follows the cards' order.
- The coordinator's defaults, open to the owner: each order kept by instrument key in the page's settings; new instruments go last; a keyboard and
  menu way too ("Move earlier" / "Move later" in the ⋯ menu, and Alt+arrow keys on a focused card); on a phone a
  long press starts the drag.

## The next steps (owner, 2026-12-17)

- **C7e** takes in BL550 with the dragging: on the cards, Connect and Disconnect stand in the same place, and Pause
  and Resume too, so the mouse need not move between them (the card's action row, which C7e touches anyway).
- **C9** is BL548, after C7e: the Files view sorts (date and time, name, size, model or instrument), filters (kind,
  model) and searches.

## The owner's check-in on the morning of 2026-12-17 (after BL552 and BL553 were built)

- **Combine files** (the section's name, the owner's word was right): a combined file can also be downloaded
  compressed (.gz) from there, as a file in the Files view can.
- **Compressing while a file is written** (the owner's idea, "add only if you agree it makes sense"): optional, a
  setting **off by default**; in batches, for example every 5 minutes. The debug log grows much faster than the other
  logs. Built as the coordinator judged sound (see notes-L-steps or the step's notes): each 5-minute batch is
  compressed once and appended to the `.gz` as a gzip member of its own, rather than compressing the whole file
  again every 5 minutes, whose cost grows with the file's length through a night.
- **"Log it as" becomes a logging mode** (this is what BL549 meant): the drop-down offers a mode, not every
  combination; the mode's own controls appear under it (the seconds of a mean, and so on). Modes, as examples whose
  names the coordinator may improve: "Every" (every reading), "Mean over x seconds", and a new **"Every x seconds":
  an instantaneous reading every x seconds**, so that less data flows from the instruments than reading every
  measurement (the reason the owner also asked about the live update rate). "On change" is better as an option of
  every mode (a checkbox) than a mode of its own. The format (HMC or plain CSV) is its own choice where it applies.

## The owner's answers of 2026-12-17, after the night's work

- **BL557, yes:** "Only when it changes" gets a tolerance, and the visitor chooses an **absolute** and a **relative**
  tolerance.
- **BL558, yes, and all configurable:** compression is a setting **per file type** (data, mean, events, debug,
  combined, stick, …), both for the logs stored in the browser and for the folder copy.
