# Serial monitor: notes from S5a2 (Ports panel and the port's Inspector, 2026-12-09)

## How it is wired

- `components/Serial/usePorts.ts` owns real ports: `connect`, `change(id, patch, what)` (one hub commit, part
  `ports`), `reopen`, `reconnect`, `choose`, `setOut`, `sendBreak`, the touch (`askTouch`/`confirmTouch`), `full`
  states and input `signals` (`attach(c)` runs as the client is made), `profileOf`, `pending`. An undo of a line
  setting reopens the port by itself (the effect compares with what it opened with; a change during a reopen is
  queued): S5c's undo needs nothing more. `window.__serialPortsTrace` (set by the harness) logs the reopen decisions.
- S5b's "send on connect" macros reach every open through `connectFor(usb)`, after the profile's own commands.
- The status line's port chip opens the Inspector. The Firefox add-on note shows in the empty Ports panel in Firefox.

## For S5c–S5d

- The Inspector has no line-end field (S5b's bar is its home); `profileOf(entry).lineEnd` is there for a default.
- Pacing applies at the next open: a protocol `setPacing` would make it immediate. No DTR/RTS hover buttons on rows.
- At 390 px the side panels do not show (S5d's sheets); the 390 screenshot shows the terminal only.

## Screenshots (area `connect`: `connect-1440-light`, `-1024-light`, `-390-light`, `-390-ports`)

1440: two Pico 2 rows (the second "· 2" on two lines) and the FTDI, each "115200 8N1 · open", RX/TX lights, "83 B/s
in · 0 B/s out"; the Inspector with Connection (name, baud 115 200, 8, None, 1, None, XON/XOFF note, buffer 65.5 kB,
Reboot to BOOTSEL) and Signals (DTR On, RTS On, break, inputs "not reported", at open). 1024: Inspector as a rail.

## For the coordinator to merge

Module map (modules-page.md): `usePorts.ts`, `PortsPanel.tsx` (rewritten), `PortInspector.tsx` (with the 1200-baud
dialog), `styles/SerialPorts.module.css`, `lib/ui/i18n/serialPorts.ts`; harness `ui-connect.mjs` (area `connect`).

| ID | Decision | Status | Reason |
|---|---|---|---|
| D115 | **1200-baud touch is one shot (D17):** 1200 on a 0x2E8A board or "Reboot to BOOTSEL" opens a modal naming the effect; Reboot opens at 1200 with `confirmTouch`, then closes; the profile keeps its baud and never opens a Pi board at 1200 | Chosen 2026-12-09 (S5a2) | A link left at 1200 would reboot the board at every reconnect |
| D116 | **When settings apply:** baud, bits, parity, stop, flow reopen an open port at once (also on undo); DTR/RTS at open, pacing, connect commands at the next open, with "Reopen now" | Chosen 2026-12-09 (S5a2) | A reopen resets many boards; no live pacing command |
| D117 | **Profiles in the hub (D57, D80):** part `ports` (`serial.ports`), one undo entry per change; the open count (open ports of the kind plus those missing at the reload) written with `restore`; folded sections in `serial.inspector.closed` | Chosen 2026-12-09 (S5a2) | A board unplugged at a reload still reopens next time |
| D118 | **Output signals as set:** DTR/RTS shown as the page set them until the next open | Chosen 2026-12-09 (S5a2) | Counters come only with data; the lab board falls silent at DTR off |
| D119 | **Lights (D29):** RX green, TX accent, lit 160 ms after the last byte or after the tick that first sees new bytes (counters can arrive later with the next data); one 100 ms timer writes lights and B/s into the DOM | Chosen 2026-12-09 (S5a2) | A line a second still blinks; no render per batch |
| D120 | **Names (D58):** profile name, else usbNames; alike names get " · 2", " · 3"; two lines allowed | Chosen 2026-12-09 (S5a2) | Identical boards differ only at the end |
| D121 | **Row actions (D52–D55):** waiting: Stop waiting, and Reconnect once `reconnect` (`requestPort(requestFilter)` then `rescan`); ask: Port 1…n (row and Inspector); closed/failed: Open again, then Reconnect if it failed; a port missing after a reload is named | Chosen 2026-12-09 (S5a2) | ux.md "Reconnect" |
| D122 | **Area `connect`:** two identical Pico 2 and an FTDI with an ephemeral grant; reloads keep grants and unplugged slots via `__fakeGrant`/`__fakeUnplug` in localStorage | Chosen 2026-12-09 (S5a2) | The fake starts over at a reload |

Plan: `| S5a2 | … | Done 2026-12-09 (notes-S5a2.md) |`.

Shared files touched (small edits): `SerialTool.tsx`, `SerialStatusLine.tsx` (`onPort`), `lib/serial/settings.ts`
(part `ports`), `lib/ui/i18nRegister/serial.ts`, `lib/ui/translations.ts`, `scripts/harness/serial/ui.mjs`.

Seen beside: S5b's send bar has DTR, RTS and Break buttons too (design.md: one home, Inspector › Signals). The core
sends counters only for dirty sources; marking the source dirty on `signals`/`break` (S4c's file) would retire D118.
