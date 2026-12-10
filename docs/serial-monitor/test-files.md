# Serial monitor: test hardware and files

## The owner's Pico 2 on COM11

- **What it is:** a Raspberry Pi Pico 2 (RP2350) running the owner's DAC stimulus firmware (source:
  `E:\OneDrive - NTNU\ULDAC\PCB\ARTI-CARRIER-PICO2\sw\pico2`, read by exact file name only: `pico2.cpp`, `tmp117.cpp`,
  `README.md`, `docs/firmware.md`; never listed recursively or searched, CLAUDE.md). On the owner's workstation it is
  **COM11**, USB vendor 0x2E8A, product 0x0009 (the Pico SDK's USB serial) (Measured 2026-12-09, `Win32_PnPEntity`).
  It may have another COM number on another machine; the harness finds it by vendor and product.
- **Connected to nothing** (owner, 2026-12-09): no carrier, no clock chip, no temperature sensor.
- **What it sends** (Measured 2026-12-09, a 6 s read-only capture at 115200 8N1 with DTR and RTS on):
  - On open (DTR on), 111 ms later: the help text, 23 lines, starting with an empty line and `Commands (type one and
    press Enter):`, ending with `LBS=1 RST=0 IRS=0 CDS0=0.` and an empty line. Through Web Serial in Edge (S0a) it
    came **1.1 ms** after `open()` resolved, because Chromium raises DTR during the open (PowerShell raises it after).
  - Then about once a second (789, 1795, 2809, 3806, 4836, 5842 ms after open, as read by a 50 ms poll):
    `Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples) on GP0-5, DAC_CLK on GP15, RC32504A NOT configured, U10 no answer`
  - Every line ends in **CRLF** (the Pico SDK turns `\n` into `\r\n`).
- **With the sensor connected** the line ends `, U10 31.25 C` (`printf(", U10 %.2f C")`), or `, U10 not ready`, or in
  external-clock mode below 12 MHz `, U10 not read below 12 MHz` (`TEMP_EXT_MIN_CLK_HZ`) (`pico2.cpp` `temp_print`). The simulated lab board
  ([examples.md](examples.md) #1) plays this form as `T1 31.25 C`.
- **Commands** (`pico2.cpp` `help_print`, `cmd_run`): typed text ends at CR or LF, or after a 300 ms pause
  (`CMD_IDLE_MS`), and is cut at 31 characters (`CMD_MAX` 32); the firmware lower-cases it and echoes `> <command>` before acting. Words are split at space, tab and `=`. Because of the 300 ms pause, keys typed one by one in "Type in terminal"
  mode with longer gaps arrive as several commands; the send bar sends a whole line at once.

### What the harness may do (owner, 2026-12-09, Q6, Q12)

- Open it at any baud rate **except 1200** (1200 baud reboots a Pico into BOOTSEL), with DTR and RTS on or off.
- Send: `help`, `h`, `?`, `ctrl`, `lbs`, `rst`, `irs`, `cds0` (showing a control output), `sine 2000`, `sine 1000`,
  `ramp`, `triangle`, `square`, `dc 0`, `dc 63`, `f 500`, an unknown word (to see `Unknown command`), and an empty
  line. Leave it as found: `sine 1000` as the last waveform command.
- Never: the stair command with a long hold left running, setting control outputs to new levels without setting them
  back, a reflash, or anything at 1200 baud.
- Skip the hardware rows with a note when no port with vendor 0x2E8A and product 0x0009 is present, or when it is
  busy (another program holds it).

### What to check on it (S6)

The help text arrives on open; status lines about 1 s apart with CRLF found automatically; a command and its echo;
`Unknown command`; a logger on the waveform (`(?<wave>sine|ramp|triangle|square|dc) (?<hz>[\d.]+) Hz`) follows
`sine 2000` within one line; a temperature logger (`U10 (?<temp>-?\d+(?:\.\d+)?) C`) matches nothing and its tile
says "No match yet"; closing and opening again; Stop waiting. The owner checks unplug and replug by hand (S6 asks).

### How the harness reaches it (S0, 2026-12-09)

- **A dedicated Edge profile** in `scripts/harness/serial/.edge-profile/` (git-ignored). The first time, the harness
  opens the page in that profile and asks the owner to choose the Pico in Edge's port chooser and press **Connect**,
  once. The grant is **persisted** because the Pico has a USB serial number (its instance ID is
  `USB\VID_2E8A&PID_0009\F246B7E2897CA8E2`): after a browser restart `getPorts()` listed it in page and worker with
  no chooser (Measured, research-platform §1 and §6). Nothing (CDP, Playwright) can answer the chooser; the policy
  `SerialAllowUsbDevicesForUrls` would need a registry value and is not used.
- The harness never leaves a chooser open, and when `getPorts()` in that profile has no 0x2E8A:0x0009 port, the
  hardware rows are skipped with a note.
- **Timing measured on it** (Edge worker read, 2 min, 130 status lines, research-platform §3): interval mean
  **1000.50 ms**, σ **0.69 ms**, 5–95 % range 1000.2–1000.7 ms, min 996.5 and max 1006.7 ms; one outlier +6.0 ms
  against the firmware's own 1000.505 ms period. Read chunks of 1 to 255 bytes (median 25); each 127-byte line came
  in about 4 chunks within 3 ms. `getSignals()` gives all four inputs false. Minimised for 17 min with the port open,
  every line arrived, some up to 3.7 s late.
- **Background checks** (S6) launch Edge by path with `--remote-debugging-port` and drive it over the browser-level
  CDP socket, not through Playwright's launch, which keeps pages visible even when minimised.

## The disk test folder

`E:\repos\yotasage-serial\.local\serial-disk-test\` (under the worktree's git-ignored `.local/`). Edge refuses folders
under AppData, so the scratchpad and `%TEMP%` cannot be used. A check creates it, picks it through the native dialog
by Win32 messages (`WM_SETTEXT` on edit control 1152, `BM_CLICK` on button 1, then "Allow" by UI Automation;
research-storage-view §1.2), and deletes every file and the folder when done. Used by S0 on 2026-12-09, then S3, S5e
and S6.

## Generated test data

The simulated devices (seeded) are the required set; the real Pico 2 is an extra the harness skips with a note.
No file from the owner's machines is copied into the repo.

`pico.mjs` (S6b) holds the hardware rows; the worktree has no `.edge-profile` yet (S0’s was in the main folder): the owner’s steps are in [notes-S6b.md](notes-S6b.md) §5.
