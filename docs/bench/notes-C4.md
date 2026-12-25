# Step C4: the Clocks view

Plan: [ui-combine.md](ui-combine.md). Module map: [modules-redesign.md](modules-redesign.md) ("The other views", "Styles").

## What changed

- **Arranged as Opus's** (`components/Bench/Clocks.tsx`, `styles/BenchViews.module.css`; Opus's commit 9a3bd15f and
  its `clocks-*` shots), in Fable's tokens, icons and panels:
  - The view's bar is kept (title, short note, Check clocks with the clock icon, Set clocks from this computer…), as
    every view has one. The `clocks` wait (after a connect, Check clocks, a row's Check clock, a set) and a failed
    Check clocks are right under it, outside the scroll, so they stay in sight.
  - A row per instrument in one card (`ClockRow`): name and serial (a nickname first, then model and serial, as the
    Files view's meters), its state as the rail says it (a pill with the rail's mark, ringed while it logs); the offset
    in large tabular mono figures ("+15.716 s", "−6.116 s", "±0 ms") over `ClockText`'s words; a mark on a scale
    round this computer's time with a bar from the middle to it; the row's own Check clock (Opus's; `ClockLine`'s
    `data-act="clock-check"` and its aria-label), its refusal or failure said across the row.
  - The scale is one for every row (`axisScale`, kept), so the rows compare at a glance; its ends keep bench-ui's
    words ("20 s behind", "20 s ahead") rather than Opus's "−20 s"/"+20 s", "This computer" in the middle.
  - "What the offsets mean" is a panel under the rows (Opus's card) with `bench.clock.intro`; the `i` popover in
    the bar, which said the same, is gone. The column heads row is gone (Opus has none).
  - The page is up to 1180 px wide, centred. Below 1100 px the scale goes on a line of its own under the row; on a
    phone the row is name and state with Check clock at the right, then the offset, then the scale, and the view's
    bar wraps (other views' bars scroll sideways) so both buttons are on a line under the title.
- **Kept:** Check clocks and Set clocks (`clocks-check`, `clocks-set`) with their locks, SetClocks unchanged,
  `ClockLine` and `ClockText` unchanged, `#bench-clocks-title`, `data-testid="bench-clocks"`, `li[data-key][data-status]`,
  `[data-clock]` with its `data-offset`/`data-unc`/`data-t`, `[data-said="failed"]`.
- **Words** (`lib/ui/i18n/benchFrame.ts`, English and Bokmål): `bench.clock.here`, `bench.clock.aboutTitle` (Opus's);
  `bench.clock.col` is gone.

## Measured (dev server on 3061, `#sim`, after Check clocks; light at 1366, 900, 390, dark 1920, high contrast 1366)

| Window | What | Document |
| --- | --- | --- |
| 1366×768 | the four rows (77 px each) and "What the offsets mean" in sight | 1366×768, nothing scrolls |
| 1920×1080 | everything in sight | 1920×1080 |
| 900×768 | scale under each row; the view scrolls inside itself | 900 wide |
| 390×844 | one column per row, buttons 44 px | 390 px wide |

## Checks (Node 22.24.0)

- `check.mjs`: **160 of 160**. `--serial`: **14 of 14**. z1's regular expression for a row's text now allows the
  row's other parts around the words (row in `scripts/harness/bench/ui/notes-redesign.md`).
- typecheck passes; check:repo passes (9 checks); bench unit tests 34 files, **233 of 233**; build:export verifies
  71 HTML routes.

## For the owner / later steps

- The scale's ends say "20 s behind" / "20 s ahead" in words (Opus: "−20 s" / "+20 s"); the big figure carries the sign.
- In high contrast the bar from the middle to the mark is faint (22 % of the ink); the mark itself is clear.
