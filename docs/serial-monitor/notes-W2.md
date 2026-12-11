# Notes of step W2: simulated ports named like real ones (R37)

The third feedback's R37 ([feedback-3.md](feedback-3.md)): a simulated device gets a port name like a real port
(`SCOM1`, "simulated COM 1"), shown wherever a real port's name shows and written by a logger's `{port}`.

## What it was before W2 (looked up first)

| Place | Simulated port | Real port |
|---|---|---|
| Source entry name (tabs, status line, Ports list, waits, errors) | the device's name in the page's language ("Lab board with a temperature sensor"), from `t('serial.dev.<id>')` | `portLabel(ids, profile name)`: the visitor's name, else the USB name ("Raspberry Pi Pico 2 (RP2350)"), alike names " · 2" |
| Kept loggers and tiles (`portName`) | whatever was made: "Lab board…", the device id ("lab-board", old links), or "" | the port's label when made |
| Tile titles, "Waits for", "Used by", undo words, Logs details | the device name (or the kept `portName`) | the kept `portName` |
| `{port}` in a text template, the CSV/JSON `source` column | the worker's source id: `dev-lab-board` | the source id: `port-1` (never the port's name) |
| Log file names | the logger's name and time only (`rotate.ts fileName`); no port | same |

The keys: a simulated port is `device:<id>` (source `dev-<id>`, one per device: opening an open example shows its tab),
a real one `usb:<vid>-<pid>` (source `port-N`).

## What was built

- `lib/serial/simPorts.ts` (first load, ~0.5 kB): `SIM_PORT_NUMBERS` (lab board 1 … fire hose 7, a fixed table),
  `simPortName(device)` → `SCOM1`, `shownPort(key, kept)` (a `device:` key → its SCOM name whatever was kept, else the
  kept name, else the key), `deviceShort(t, device)` (`serial.dev.<id>.short` where the full name is long: only the
  lab board's, "Lab board"; else the full name).
- Engine: `SourceOptions.name` (protocol.ts); `SerialCore.options` passes it to `LoggerSet.sourceName(source, name)`;
  `LoggerSet.batch` hands loggers the name instead of the id, so `{port}` and the `source` column write it (no name:
  the id, as before).
- Page: an example's source is named `simPortName(d)` (SerialTool `openExample`, the `names` map) and opened with
  `name`; real ports are opened (and reopened after a reload) with their shown name, and `usePorts` sends a rename
  (profile renamed, " · 2") with `setOptions`. Displays of a kept port name go through `shownPort` (`waitingFor`,
  `tileWaitsFor`, LoggersPanel's `portLabel` (Logs details, "Used by", logger states), ValuesStrip's title,
  useValues' waits and undo, useLoggers' undo words, TileInspector); `portChoices` gets `simPortName` for examples, so
  new loggers and tiles keep `SCOMn`; `useReading`'s example seed too.
- The device's own name beside the port name: Ports list row `SCOM1 · Lab board` (the short name, dimmer,
  `.devName`), tooltip `SCOM1, simulated: Lab board with a temperature sensor`; Inspector title `SCOM1 · simulated:
  Lab board with a temperature sensor`; the Port fields (logger editor, Inspector › Tile) list `SCOM1 · Lab board`
  (the short name, so every choice fits the Tile Inspector's field whole, finding 19: the full name was 277 > 254 px).
  Words `serial.port.kindSimOf`, `serial.port.simTitle` (serialPorts), `serial.dev.lab-board.short` (serial).

## Checks

- Unit: `lib/serial/simPorts.test.ts` (engine only, so the harness's lib/serial compile takes it: every device's
  fixed name; `shownPort` over every kept form; `deviceShort`; `{port}` on a simulated, a real and an unnamed source,
  a rename, the CSV `source` column); `lib/serial/page/simPortsOld.test.ts` (the old kept loggers, session and link of
  `oldFormsFixture.ts` keep their keys and show SCOM names; the page's device list and the numbers agree); `lib/serial/worker/move.test.ts` gains `{port}` through
  the worker (name in the open options, a rename, options for a source not yet open dropped). Updated rows:
  `loggerPorts.test.ts`, `captureModel.test.ts`, `move.test.ts` (waits name SCOM1/SCOM2).
- Harness: `ui-w2.mjs` (areas `connect`, `loggers`); rows updated for SCOM names in `ui-u4a`, `ui-u4b`, `ui-v2a`,
  `ui-v2b`.
- `npm run verify`: passed (2035 tests, 0 failing; typecheck, check:repo 9 checks, static export 70 routes).
- `npm run check` (harness): 173 rows, 169 PASS, 0 FAIL, 4 SKIP (386 s); no `lib/ui/swatches.js` is written (the
  first version of the test pulled page/ code, and through it lib/ui/swatches.ts, into the lib/serial compile; W1
  saw it fail; split as above and the stray .js deleted).
- `UI_ONLY=connect,loggers,logs,start,values,session,bjs npm run ui`: 201 rows, 200 PASS, 1 FAIL: the one FAIL is
  W6's own row in `start` (W6 still at work in the tree); every W2 row passes (SCOM1 in the row, tooltip, tab, status
  line, Inspector; the Port options; `{port}` writes `SCOM1: …` and `Raspberry Pi Pico 2 (RP2350): …`; the Logs
  details' Port SCOM1), and so do the updated rows and "the choices of the Tile Inspector fit their fields". B-JS
  119.4 kB of 120 (with W6's work in the tree).

## What is left

- BL640, BL641 below.

## For the coordinator to merge

Decisions (decisions-build-8.md):

| D660 | **`{port}` writes the port's name as the page shows it** (a simulated port's SCOMn, a real port's label), given to the worker as `SourceOptions.name` at open and again on a rename; before, it wrote the source id (`dev-lab-board`, `port-1`), which meant nothing to the visitor. A source without a name still writes its id | Chosen 2026-12-11 (W2) | R37 asks for `{port}` "as with a real port"; the id was the same mistake for both |
| D661 | **A fixed number per device** (SCOM1 lab board … SCOM7 fire hose, the examples' order, an explicit table in `simPorts.ts`; a new device takes the next number, none is reused). No "next free number": a device is never open twice (opening it again shows its tab) | Chosen 2026-12-11 (W2) | the same name in every visit, link, session and log; the `S` prefix keeps them apart from COMn, and a browser never shows a real port's COM name anyway (Web Serial gives none) |
| D662 | **The key stays** `device:<id>` (source `dev-<id>`); the SCOM name is only shown and written. Every display of a kept port name goes through `shownPort(key, kept)`, so loggers, tiles, sessions and links that kept "Lab board", "lab-board" or nothing show SCOMn; new ones keep SCOMn | Chosen 2026-12-11 (W2) | old forms open as before (tests over `oldFormsFixture.ts`) |
| D663 | **The device's own name beside the port name** where a port is picked or described: the Ports list row (`SCOM1 · Lab board`, the device's short name dimmer; tooltip with its full name), the Inspector's title, the Port fields' options (the short name, so they fit the Tile Inspector's field). Tabs, status line, waits, tile titles, "Used by", undo words and the Logs details say SCOMn alone, as they say a real port's name. The start cards and the Examples menu keep the device names (they open a device) | Chosen 2026-12-11 (W2) | the name the owner asked for everywhere, without losing which example it is |
| D664 | **Log file names unchanged**: they carry the logger's name and time, never the port (`rotate.ts`), so old logs list and open as before; the Logs details' Port says SCOMn | Chosen 2026-12-11 (W2) | nothing to rename |

Module map (modules.md, lib/serial):

- [simPorts.ts](../../lib/serial/simPorts.ts) (1 kB, W2): `SIM_PORT_NUMBERS`, `simPortName(device)` (`SCOM1`),
  `shownPort(key, kept)`, `deviceShort(t, device)`; tests `simPorts.test.ts` (names, kept forms, `{port}`) and `page/simPortsOld.test.ts` (old forms).
- logger.ts: `LoggerSet.sourceName(source, name)` (W2, D660); protocol.ts: `SourceOptions.name`; core.ts applies it.

Module map (modules-page.md): `usePorts.ts` opens real ports with their name and sends renames (`sent`, D660);
`PortsPanel.tsx` row `serial-port-name` with `.devName` (D663); `PortSelect.tsx` lists examples as `SCOMn · short device name`.

Backlog (BL640–BL641):

| BL640 | The start cards and the Examples menu could show each device's SCOM name small beside its name, so the visitor knows the port name before opening it (W6 reworks the start page) | serial-monitor | open |
| BL641 | The terminal's tab could carry the device's name in a tooltip (`SCOM1, simulated: Lab board…`), as the Ports list row does | serial-monitor | open |
