# Serial monitor: notes from step W6 (closing the terminal in place of Start)

W6 builds the owner's R42 from [feedback-3.md](feedback-3.md): the title bar's **Start** is gone; the terminal closes
with an × to the start page, and only the view changes. It replaces U1a's D354. Decisions D700–D706 in
[decisions-build-8.md](decisions-build-8.md) (D707–D709 unused); backlog BL650–BL651 in
[../backlog/other.md](../backlog/other.md).

## What was built

- **No Start** (D700): `SerialTitleBar.tsx` lost the button, its `start` prop and the `.startBtn` style; words
  `serial.shell.start` and `serial.shell.startTitle` removed (EN and NB).
- **The terminal's ×** (D701): the terminal has a head (`serial-term-head`) whenever a source is open, now also with one
  port (one tab), holding the tabs (they scroll sideways) and, outside that scroll after a line, the × `serial-term-close`
  ("Close the terminal"; tooltip: the start page shows, ports and loggers keep running, the Monitor tab brings it back).
  With nothing open there is no head: the start page is the page, as before.
- **Closing is only the view** (D700, D705): the start page lies over the stage as it did for Start; the terminal stays
  mounted under it, so the ports read on, loggers write on, tiles update and the lines are kept. Not an undo entry and
  not in `serial.layout`.
- **The start page over open ports** (D702) starts with **Back to the terminal** (focused when the × opens it) and
  "Your ports and loggers keep running meanwhile." StartScreen now focuses only when it opens: before, its effect ran
  again on every new `onClose` function, i.e. on each render while a port was streaming.
- **Ways back** (D703): Back and Escape (the focus goes into the terminal), the Monitor tab (also pressed while chosen,
  by `onClickCapture` through PillTabs' `tabProps`; also from the Guide, Logs or Captures tab, and those views' links to
  the Monitor), a port's row, and anything opened (Connect, an example, a saved log).
- **Keys** (D704): no key closes the terminal (Ctrl+W and Ctrl+Shift+W are Edge's; Escape has other uses there); the
  key map gains "On the start page with a port or log open: back to the terminal" (Esc) in its page group.
- **Phone** (D706): the title bar's second row is the tabs and settings; the × is in the head as on a computer.
- **Words**: the Guide's first minute (`first.s1`, `first.s4`, `fig.title`, EN and NB) and howto.md step 4 tell the ×
  and the ways back; the Guide names the × as a control (`serial-term-close`), which the guide area checks exists.

## Checks

- `npm run verify`: passes (typecheck both configs; 2 037 unit tests, 2 034 pass, 0 fail, 3 skipped; check:repo 9 of 9
  with EN/NB parity; build:export 70 routes).
- `scripts/harness/serial`: `npm run check` 172 rows, 169 PASS, 0 FAIL, 3 SKIP (the usual information rows).
- `UI_ONLY=start,phone,keys,terminal,offline,guide,bjs npm run ui`: 119 rows, 117 PASS, 2 FAIL. One was the new row's
  own measure (the logger rows: the harness's lab board has no logger, so it now checks that the loggers are as they
  were); the other U3a's phone row "All logs goes back to the row (row focused)" in the Logs view, which touches
  nothing of W6 (no source open, no start page) and passed on the rerun. Rerun `UI_ONLY=start,phone`: 67 rows, 67
  PASS, with the new rows of `ui-w6.mjs`: no Start, the × at the head's end outside the tabs (32 × 29 px at 1440,
  40 × 40 at 390), the start page with Back focused while the lab board streams on (lines 23 → 29), Back with the
  focus in the terminal, back by Escape, the Monitor tab (also from the Guide), a port's row, another example (two
  tabs); at 390 px within the width, back by the Monitor tab. U1a's start and phone rows were rewritten for the ×;
  keys, terminal, offline (presses the ×) and guide (the Guide names `serial-term-close`; every named control found)
  pass unchanged.
- B-JS 119.4 kB ≤ 120 (with W2's, W3's and W5's work in the same tree; 119.2 before W6's part).
- Screenshots looked at: `w6-terminal-1440`, `w6-start-1440`, `w6-terminal-390`, `w6-start-390` (Light).
- Not run: the areas loggers, values and session, where the other presses of the old Start button (ui-u2b, ui-v2a,
  ui-v2b, ui-v3a, ui-v3b, ui-v4, ui-w1, ui-w2) became presses of the × (each guarded by "the start page is not
  shown", or made with a port open); W7's whole run covers them.

## Left

- BL650: the head with one port costs 31 px of the terminal's height, most felt on a phone.
- BL651: the status line's chips go to the Monitor but keep the start page when it was shown.
