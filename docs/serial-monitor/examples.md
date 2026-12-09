# Serial monitor: built-in examples

Simulated devices (D4, D5) in `lib/serial/devices/`, written in TypeScript against the device contract, seeded, in
real time (D18). Each is a card on the start screen and in "+ Port ▾ › Simulated device"; opening one also sets up the
loggers, tiles and colour rules listed, so the logging is visible within seconds. The same devices are the harness's
fake devices (`scripts/harness/serial/fakeSerial.js` gives them USB IDs). Their text is generic: no real product,
project or person is named.

| # | Device | What it sends | Opens with | Shows |
|---|---|---|---|---|
| 1 | **Lab board with a temperature sensor** | On open: a help text (about 20 lines, as a board's firmware prints when a terminal connects, on DTR). Then once a second, CRLF: `Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 31.25 C`; the temperature drifts slowly (a warm-up curve to about 31 °C, ±0.02 °C noise); every few minutes one `T1 not ready`. Answers `help`, `status`, `sine <Hz>`, `dc <code>`, `stair <s>` with an echo `> cmd` as the owner's firmware does; in stair mode the line carries `stair, code 12 (1350 s each, 640 s left, 4:56:40 since start)` | A CSV logger `temperature` (rule `T1 (?<temp>-?\d+(?:\.\d+)?) C`, columns time, temp), a values tile `T1` in °C, a colour rule for `not ready` | R4: a regex logger to CSV, the tile, the stale mark, device time from `since start` |
| 2 | **Weather station** | Every 2 s: `temp=21.4,hum=48.2,press=1013.2` with slow realistic changes | A CSV logger of the three values, three tiles | Several captures in one rule; the live plot (T1) |
| 3 | **GPS receiver** | NMEA sentences at 1 Hz (`$GPGGA`, `$GPRMC`, `$GPGSV` ×3, `$GPVTG`) with valid checksums, a fix after 20 s | Two loggers: `position` (GGA only, latitude, longitude, fix, satellites) and `all` (raw); an exclude filter hiding GSV in the view | Include and exclude rules; one logger per sentence type |
| 4 | **Booting gadget** | A boot log with ANSI colours (green OK, yellow WARN, red ERROR), a `\r` progress bar to 100 %, then a prompt `gadget> ` without a line end; answers `help`, `version`, `reboot` (boots again) | Colour rules for ERROR and WARN; a logger `errors` (lines with ERROR or WARN) | Colours, `\r` overwrite, a partial prompt line, search, bookmarks |
| 5 | **Command console** | Silent until spoken to: answers `help`, `get <name>`, `set <name> <value>`, `ping` (`pong <ms>`), `echo <text>`, with errors for unknown commands | Macros `ping`, `get all`, a repeat macro `ping` every 1000 ms | Send bar, history, macros, repeat, local echo |
| 6 | **Flaky sensor** | Like 2, but unplugs for 3–8 s every minute or so (the port goes away and comes back) | A CSV logger | Reconnect, gap lines, loggers that carry on |
| 7 | **Fire hose** | Text at 1 MB/s (about 15 000 lines/s) with a sequence number in each line | A raw logger (off until started) and a counter tile | Speed: the view stays smooth; the sequence numbers prove no line was lost |

Hex and binary devices come with the later hex work (R12).

## The device contract in use (D5)

```ts
// lib/serial/devices/labBoard.ts (sketch)
export const labBoard: DeviceProgram = async (d) => {
  d.onSignal('dtr', (on) => { if (on) printHelp(d); });
  for (;;) {
    d.print(`Internal, 25000000 samples/s, ${wave.describe()}, clock locked, ${tempText(d.time())}`);
    const cmd = await d.readLine(1.0);          // null when a second passes without a command
    if (cmd !== null) answer(d, cmd);
  }
};
```

T5's Python devices use the same functions (`device.print`, `await device.read_line(1.0)`, `device.time()`), and
"Make your own" starts from a Python copy of the chosen example.
