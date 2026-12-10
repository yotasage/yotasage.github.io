# Serial monitor: notes from S5c0 (signals reported at once, one home for signals, 2026-12-09)

A small step before S5c1/S5c2: D124 in the engine, D118's "as set" display gone, D123 (DTR, RTS and Break leave the
send bar), and D135's `from` used by the page's filters. Rules D137–D138.

## What changed

- **D124, engine:** `SerialCore` (lib/serial/worker/core.ts) marks a source dirty once a `signals` command has been
  applied (also when it failed: the state is whatever the port now holds) and twice during a `break`: once break is
  on (`Source.sendBreak(ms, onSet)`, new optional callback, passed through `PortSource` to `SerialLink.sendBreak` in
  port.ts and called by `SimSource`) and once it has ended. `touchKept` skips a source removed meanwhile.
- **D118 dropped:** `usePorts` no longer keeps `outs` (DTR/RTS "as last set"); the Inspector's DTR and RTS toggles
  show `counters.dtr/rts` as the worker reports them (read four times a second while the Inspector is open). There were
  no "as set" words in `serialPorts.ts`, so the i18n file is unchanged.
- **D123:** SendBar.tsx lost the DTR, RTS and Break buttons, their state, the pointer-held break and its separator;
  `.signals`, `.sig`, `.led`, `.sigOn` left SerialSend.module.css; `serialSend.signals`, `dtrTitle`, `rtsTitle`,
  `break`, `breakTitle`, `sigFailed` left serialSend.ts (EN and NB). The row is now prompt, field, line end, `\n`,
  Echo, Send, separator, Type in terminal and the pacing chip.
- **D135 on the page:** useReading's filter effect passes the active view's top line as `from` when the view is not
  following (`TerminalView.following`, `topLine()`); a following view and other sources scan from the newest line.

## Checks

- Unit test `core: DTR, RTS and a break on a silent source each reach the page in a batch at once (D124)` in
  core.test.ts: the lab board with DTR off, silent for 1.2 s with no batch, then RTS off and a 200 ms break each in a
  batch (break on within 150 ms, off after it) with no new line. Fails without the change (no batch on a silent
  source).
- ui-connect.mjs, area connect: row 4 now times DTR off; new row "D124: with DTR off the board is silent, yet RTS off
  shows within 0.5 s and a break on and off; DTR on brings data back" (Inspector's aria-pressed and the mirror's
  counters, sampled each frame for the break).
- ui-send.mjs, area send: the old "DTR off and on; Break" row (which needed a `ping` to bring counters) is replaced by
  "the send bar has no signal buttons (D123)" and "the send row is tidy at 1440 and 390 px" (no control outside the
  bar or overlapping another; one line at 1440; shot `send-390-light`).

Measured (2026-12-09): `npm run verify` passes (typecheck, 991 unit tests, check:repo, export of 69 routes); the new
unit test takes 2.8 s. `UI_ONLY=connect,send npm run ui`: 35 of 35 PASS in 37.5 s; DTR off shown in the Inspector in
235 ms; on the silent board RTS off shown in 158 ms, break on seen at 61 ms and off at 294 ms, lines 150 → 150; the
send row is one line of 28 px at 1440 and two lines of 88 px at 390, nothing out of place.

## Decisions

- **D137** Break is reported on and off: `Source.sendBreak` takes an optional `onSet` called once break is on, so the
  page sees `brk` true during the break and false after it, even on a silent source; touches after a signal or break
  skip a source removed meanwhile.
- **D138** A filter starts from a paused view's top line only for the source in view; a following view, or a filter
  set up for a source not in view, scans from the newest line as before.

## For the coordinator to merge

- modules.md, line for core.ts: append "; marks a source dirty after `signals` and during and after `break` (D124,
  D137, `touchKept`)". Line for S5b: "`SendBar.tsx` (send bar, history, Type in terminal, D125, D126; DTR, RTS and
  Break moved to the Inspector in S5c0, D123)". Add: "- S5c0: D124 in core.ts (`touchKept`, `Source.sendBreak(ms,
  onSet)` in sources.ts and `SerialLink.sendBreak` in port.ts); `usePorts` without `outs` (D118 dropped); SendBar
  without signals (D123); useReading's filters start at a paused view's top line (D135, D138). Harness rows in
  ui-connect.mjs (D124) and ui-send.mjs (D123, the row at 1440 and 390 px)."
- decisions-build-2.md: D118's row, append "Dropped in S5c0: D124 made it unneeded". D124's row, append "Done in
  S5c0: dirty after `signals` and during and after `break`; DTR off on the lab board shows in the Inspector in
  235 ms, RTS off on the silent board in 158 ms". New rows:
  - `| D137 | **Break reported on and off:** `Source.sendBreak(ms, onSet)` calls `onSet` once break is on, so `brk` rides a batch at its start and at its end; touches after a signal or break skip a removed source | Chosen 2026-12-09 (S5c0) | D124 |`
  - `| D138 | **A filter starts at a paused view's top line** only for the source in view; a following view or another source scans from the newest line | Chosen 2026-12-09 (S5c0) | D135 |`
- plan.md: add a row before S5c: `| S5c0 | Signals reach the page at once (D124), D118's "as set" gone, DTR/RTS/Break only in the Inspector (D123), filters from a paused view's top line | done |`.
- ux.md / design.md: wherever the send bar lists DTR, RTS and Break, they are now in the port Inspector's Signals
  section only (not edited here, to keep this step small).
