# Step C6b: Remove an instrument, on the page

The owner's decision: [ui-combine-answers.md](ui-combine-answers.md), "C6". The engine is C6a ([notes-C6a.md](notes-C6a.md));
`lib/bench` was not changed. Module map: [modules-redesign.md](modules-redesign.md).

## What changed

- **Remove in three places**, all through `RemoveButton` (`components/Bench/Remove.tsx`, `data-act="remove"`): the
  card's new ⋯ menu beside Details (`card-more`, `CardMore` on the frame's `Popover`, which got `buttonClass`), the
  inspector's "On this page" (`data-own="remove"`), and the rail roster's menu (`RosterMenu`: Details, Remove…),
  opened by a ⋯ on the open rail (hover and focus) or by a right-click, Shift+F10 or the menu key, also on the 60 px
  folded rail. The roster's menu is portalled into the page's root (the rail's container query implies layout
  containment, which would clip a fixed panel) and kept inside the window. While a long run logs on that
  instrument, Remove first asks the long-run question in its place (`Confirm`, as Disconnect does).
- **Remove's dialog** (`bench-remove`, a native modal `<dialog>` in the page's dialog look; a bottom sheet on a
  phone): what Remove does (not listed or connected, not by Connect all or on load, until shown again in Settings;
  disconnected first when connected; files kept), the option `remove-forget-port` (off) with the serial monitor's
  words, only for a real instrument where `SerialPort.prototype.forget` exists; Remove (`remove-confirm`) and Cancel
  (focused). Escape or the backdrop cancel and give the focus back to what opened it (the card's ⋯, the roster's
  item, the inspector's button); after Remove the focus goes to the selected view tab. The wait while it disconnects
  is in the dialog, and a refusal is said there.
- **Settings: "Hidden instruments"** (`HiddenList.tsx`, `hidden-list`): name, model and serial, the Sim tag, "Plugged
  in now" / "In the simulated bench" / "Not here in this visit", last seen, the note when the port's permission waits;
  Show again (`hidden-show`) and Forget completely (`hidden-forget`, behind its question) act at once; their wait shows
  in the row from 150 ms; the focus moves to the next row or the card's title when the row leaves. One quiet line when
  empty.
- The card's old Forget (disconnected or absent, real only) is Remove now, for simulated ones too.
- Words: `bench.rm.*`, `bench.hid.*` in `lib/ui/i18n/benchFrame.ts` (English and Bokmål). Styles:
  `styles/BenchRemove.module.css` (element-and-class selectors where it overrides `BenchDiag`'s dialog, so the order
  of the CSS files does not matter).

## Checks

`scripts/harness/bench/ui/check-c6.mjs`: rm1–rm6 on `#sim` (check.mjs, and alone with `--c6`), rm7–rm8 over the fake
Web Serial (check-serial.mjs). In the harness a press behind an open modal dialog lands on its backdrop (and
cancels), so rm6 changes the theme from script while the dialog is open.

## For the owner

- **Forget completely on a simulated instrument** drops it until the simulated bench starts again (a reload of the page):
  Connect all does not bring it back (rm4 says so). A real one forgotten with its
  permission does not come back either, unless it is added again.
- `bench.panel.forget` is no longer used on the page (`client.forget` stays in the worker's API).
