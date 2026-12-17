# Notes: BL526 and BL528 (2026-12-17, `bench-ui-c7`)

## BL526: "Which queries?"

- The list is the driver's `policy.console`, sent with each `InstrumentView` as `queries` (`PROTOCOL` 12). A command
  was the other choice; a field needs no round trip and one frozen array per driver (`state.ts` `queriesOf`) costs a
  few hundred bytes a snapshot. An instrument without a driver gets the identify list (`*IDN?`, `SYST:ERR?`).
- A pick replaces the line in the field, focuses the field and closes the list. Closing it keeps the console short on
  a phone (the list is about 20 buttons of 44 px there), and one press opens it again. Nothing is sent until Ask.
- Found by q8: a refusal under the field was put into words once, so after a change of language it stayed in the old
  one. It is now kept as word keys (`Why`) and put into words at render.
- q7 reads the lists from the drivers' source files (`hmc8012.ts`, `hmc8042.ts`), so the page is compared with the
  driver, not with itself. q8 reuses x4's `CONTRAST` (4.5:1, both themes, at least 20 texts).

## BL528: the `--serial` run's gaps

- w13–w17 run in the second tab after mf9 and before w12, so w12's allow-list check also covers their lines.
- The fake is unchanged. For D48, w16 replaces `close` on supply 2's one port object in the worker with a promise
  that never settles (harness code, not the fake's). After Disconnect the card is frozen after about 1.97 s, no
  Connect is offered and no line reaches the port.
- w14's NetworkError needs no `disconnect`: the fake's `inject(slot, 'NetworkError')` loses the port while it stays
  plugged in. Seen: connected → lost → starting → connected in about 1.55 s, with `*IDN?` as the first line.
- w13: the three receive errors left the meter connected and read on, with no reconnect. They also leave no trace:
  no diagnostic entry and no events line (`webserial.ts` reads only `lost`). Filed as BL556; making it is not small
  (from the transport through the session to the core's diagnostics).
- w17 changes the language at 1280 px. At 390 px the site's language button measures 0×0 on this page, so clicking it
  there did nothing (the first run failed for that reason only). Whether phones have another way to change the
  language was not looked at.
- The part of BL528 about f4's `_3` files (a row time not later than the one before) moved to BL521's row, as it said.

## Checks

The 293 bench unit tests pass on Node 22; typecheck, check:repo and build:export pass. `--k3` passes 11 of 11.
`--serial` passed 21 of 21 twice, after one run that failed only at w17 (the language click at 390 px).
