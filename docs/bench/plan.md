# Lab bench: plan (index)

A tool on the site that connects to the owner's bench instruments to control them, log their readings, and show
their readings and a live view of their screens. Working name **Lab bench**, route `/bench/main` (open question
Q1). Owner's request 2026-12-11. **Status: research and planning; no tool code yet.**

## Documents

| File | What it holds |
| --- | --- |
| [plan.md](plan.md) | This index: goal, decisions, ground rules, how each instrument is reached, layers, phases, open questions, status |
| [lab-setup.md](lab-setup.md) | The owner's instruments and network, and what was measured on the two HMC8012s (LAN and USB) |
| [hmc8012.md](hmc8012.md) | The HMC8012's command set as measured over LAN and VCP: rules for a driver, timing, readings per second, every command, logging and files, `*RST` state, error codes |
| [hmc8042.md](hmc8042.md) | The HMC8042's command set as measured over VCP: rules for a driver (state first, selected channel, `;:` compounds, stale readback, EasyRamp), timing, readback resolution and rate, limits, outputs and protections, logging to the stick |
| [firmware.md](firmware.md) | HMC8012 firmware versions after 01.207 (change lists are behind an R&S login), what an update could change, what to re-test |
| [interfaces.md](interfaces.md) | The HMC8012's interface modes (LAN raw socket, VXI-11, USB VCP, USB TMC) compared: setup, drivers, browser route, speed, pitfalls |
| [research-browser.md](research-browser.md) | Every way an HTTPS page can reach an instrument: Web Serial, WebUSB, local helper, extension, Direct Sockets |
| [research-rs.md](research-rs.md) | HMC8012, HMC8042, ZNB8, SMB100A, HMF2525: interfaces, commands, screenshots, quirks, risks |
| [research-others.md](research-others.md) | N9322C, Aim-TTi EX752M/EL302RT, PicoVNA 108, RSA306B, RTB2004 |
| [earlier-chat.md](earlier-chat.md) | What an earlier chat (outside this repo) proposed, and what measurement and research changed |

Probe scripts: [scripts/harness/bench/probe/](../../scripts/harness/bench/probe/README.md).

## Goal

- **Control:** set what an instrument does (function, range, frequency, level, outputs) from the page.
- **Log:** record readings over time, with timestamps, for hours, from several instruments at once.
- **Show:** the readings in the page's own fields and charts, and a live view of each instrument's screen.
- **Hand off:** traces and logs go to the site's other tools in formats they already read: the plotter and FFT
  tool (CSV, `.npy`), the INL & DNL analyser (the HMC8012 log format that `lib/waveforms/hmcLog.ts` reads), and
  Touchstone for VNA data.

## Decisions

| # | Decision | Who, when |
| --- | --- | --- |
| D1 | **Several ways to connect, one tool.** The tool supports a local helper program (for LAN, and any instrument a browser cannot reach) and the browser's own Web Serial and WebUSB (for USB and serial instruments, no install). It is built on a transport layer, so a new way to connect is one new module and nothing above it changes. | Owner, 2026-12-11 |
| D2 | **The local helper is allowed** for this tool: a small program the visitor runs on their own computer, listening on `127.0.0.1` only, that the page talks to. It is not a server of the site: the site stays a static export, and nothing leaves the visitor's computer and instrument network. It is optional; USB and serial instruments work without it. Recorded in CLAUDE.md. | Owner, 2026-12-11 (with D1) |
| D3 | **The helper is a dumb pipe.** It lists, opens and closes sessions and moves bytes (write, read to a terminator, read an IEEE 488.2 block, timeouts), and it does discovery (VXI-11 broadcast, mDNS). It knows nothing about any instrument: all instrument knowledge is TypeScript on the site, so a new driver never needs a new helper. Instruments with no byte protocol of their own are reached through their vendor's software where it serves SCPI (PicoVNA 5 software on TCP 5025, SignalVu-PC); only the RSA306B without SignalVu-PC would need an adapter in the helper (Q4). | Proposed |
| D4 | **One session per instrument, owned by one queue.** The HMC8012 allows one remote session at a time, across raw socket and VXI-11 (measured), so polling, screenshots, logging and the visitor's commands share one command queue per instrument. The session is released when the tool does not need it, so other programs can connect. | Proposed, from measurement |
| D5 | **Page ↔ helper:** a WebSocket on `127.0.0.1`. The helper accepts only the `Origin` `https://yotasage.github.io` (and the dev server's), checks `Host` against DNS rebinding, and asks for a pairing token pasted once. Chrome and Edge show one Local Network Access prompt the first time; Safari cannot reach it (research-browser.md §4). | Proposed |

## Ground rules

- **The bench connects only to its instruments and its local helper** (owner, 2026-12-11), never to a remote end.
  It logs by itself, and may also feed the planned Log hub tab to tab, which alone may send logs to a computer of
  the visitor's own ([../log-hub/plan.md](../log-hub/plan.md) D1–D5). Connections follow
  [../connections/policy.md](../connections/policy.md).
- The site's rules hold: no server of the site, self-hosted assets, no third-party requests, licences checked
  (CLAUDE.md). Files and readings never leave the visitor's computer and instrument network.
- **Safety first for outputs.** Connecting never changes an output, a setting or the front panel. **Never `*RST`
  on its own:** it turns the ZNB8's RF source on, resets the SMB100A, and clears the HMC8042's set values
  (research-rs.md §7). Turning on an output always takes an explicit click (on the HMC8042 `OUTP ON` also switches
  the master output on), with per-session limits for voltage, current and RF level checked in the page before a
  command is sent, and an "All outputs off" button that is always visible. Losing the connection never turns an
  output on. The SMB100A may come up with RF on after a power cycle (its power-on RF state is "unchanged"): the tool
  reads and shows the RF state first.
- **Read before write.** On connect, a driver reads the instrument's state and its error queue and shows them; it
  changes nothing until the visitor does. Hameg instruments get `SYST:LOC` when the session ends.
- **Power supplies: state first, never a surprise output.** The owner leaves HMC8042 channels armed with master off;
  the driver shows master, arming and set values on connect, changes EasyRamp only with master off, and treats the
  first ~0.3 s of readback after master on as stale (hmc8042.md rules 1, 7, 8).
- **Identify by `*IDN?`, not by port.** Identical instruments look alike to Web Serial (vendor and product only)
  and COM numbers differ per computer; the serial in `*IDN?` names an instrument (lab-setup.md, the hub section).
- **Live readings by streaming.** The HMC8012 sends every reading with the undocumented `DATA:STREAM 1` (200/s at
  FAST, any link); polling sees at most about 10/s. The multimeter driver streams for live views and logs.
- **Gentle polling.** Poll at the instrument's own update rate, not faster (the HMC8012 at SLOW makes 5 readings/s);
  while an instrument logs on its own, poll even less and say so, since SCPI load can leave gaps in its log
  (lab-setup.md).
- **Unknown commands hang.** The HMC8012 does not answer a query it does not know; it only queues an error. Drivers
  send only documented commands, with per-command timeouts, and read `SYST:ERR?` after a timeout.
- **Every wait is shown** (CLAUDE.md): a 1 s screenshot, a sweep, a long trace transfer all say what is happening and
  how long is left. An instrument that does not answer is named as such (off, starting, or held by another program)
  and retried, never a hang.
- **No forced modes** (CLAUDE.md): poll rate, units, which readings to log, screenshot format are defaults the visitor
  can change and undo.
- **The studio look.** Charts and logs reuse the plotter's parts and look (CLAUDE.md, "The studio tools look and work
  as one"); whether the bench is a studio tool itself is Q3.
- A **simulated instrument** for every driver, so the tool can be developed, checked and tried without hardware (the
  serial monitor's simulated devices in `lib/serial/devices/` are the model).
- **Clocks:** the tool shows each instrument's clock offset against the computer and offers "Set clocks from this
  computer" (measured to about ±0.02 s, lab-setup.md "Clocks"), refused while an instrument logs on its own.
- A **raw SCPI console** and a generic driver (`*IDN?`, `SYST:ERR?`, any command) for every instrument, so an
  instrument without a driver is still usable.

## How each instrument is reached

From research-rs.md and research-others.md; "helper" means through the local helper (D2). Unconfirmed items are
listed in those files.

| Instrument | Without a helper | Through the helper | Live screen |
| --- | --- | --- | --- |
| HMC8012 (×2) | USB VCP (Web Serial) or USB-TMC (WebUSB, needs a WinUSB driver swap) | LAN: raw socket 5025, VXI-11 (measured) | `HCOP:DATA?`, PNG ~8 kB, ~1 s per frame (measured) |
| HMC8042 (×2) | USB VCP (Web Serial; measured, inbox driver, product 0x0135) or USB-TMC | LAN: raw socket 5025, VXI-11 (expected) | `HCOP:DATA?`, PNG 5–8 kB, ~0.9 s (measured) |
| ZNB8 | USB-TMC (WebUSB, driver swap) | LAN: VXI-11, HiSLIP 4880 (raw 5025 not documented) | screenshot to a file, read back with `MMEM:DATA?`; Remote Desktop |
| SMB100A | USB-TMC (WebUSB, driver swap); RS-232 via USB adapter (Web Serial) | LAN: VXI-11, raw socket | screenshot to a file, read back; its own HTML5 "Web Control" (VNC) in a new tab |
| HMF2525 | USB VCP or RS-232 (HO720), Web Serial | LAN with the HO732 module: raw socket, VXI-11 | `HCOP:DATA?` |
| N9322C | USB-TMC (WebUSB, driver swap) | LAN via VISA (raw 5025 not documented) | save a picture, read back (unconfirmed) |
| PicoVNA 108 | no (proprietary USB) | the PicoVNA 5 software's SCPI on TCP 5025, if it supports the 108 (unconfirmed) | traces only |
| RSA306B | no (USB 3, vendor API) | SignalVu-PC's SCPI, or an RSA API adapter (Q4) | traces only |
| EX752M, EL302RT | no remote interface (confirm on the rear panels) | — | — |
| RTB2004 (also on the bench) | USB VCP (Web Serial) or TMC (WebUSB) | LAN: raw socket 5025, VXI-11 | `HCOP:DATA?` |

## Layers (proposed)

1. **Transport** (`lib/bench/transport/`): how bytes reach an instrument. One interface (open, close, write, read to
   a terminator, read an IEEE 488.2 block, timeouts, abort), implementations:
   - `webserial`: SCPI over a virtual COM port or RS-232 adapter, on the serial monitor's port layer
     (`lib/serial/port.ts`, `lib/serial/ports.ts`);
   - `webusb`: USBTMC/USB488 framing over WebUSB (our own, from the IVI-6.2 spec, or `webusbtmc`, Apache-2.0);
   - `helper`: the local helper over WebSocket (raw socket, VXI-11, HiSLIP, VISA, vendor SCPI servers);
   - `sim`: simulated instruments.
2. **Session** (`lib/bench/scpi/`): the command queue (D4), terminators, binary blocks, the error queue, timeouts per
   command, `*OPC?` completion (VCP has no status registers), reconnecting.
3. **Instrument classes** (`lib/bench/instruments/`): small capability interfaces, added only with their first
   driver: Multimeter, PowerSupply, SignalSource, SpectrumAnalyzer, VNA, (Oscilloscope). A shared `Trace` type
   (x, y real or complex, units) for analysers and VNAs.
4. **Drivers** (`lib/bench/drivers/`): one per model or family, matched by `*IDN?` (Hameg instruments answer
   `HAMEG,<model>,<serial>,<firmware>`), declaring capabilities.
5. **Logging and data** (`lib/bench/log/`): timestamped readings from many instruments into long-running storage (the
   serial monitor's logger and storage in `lib/serial/logger/` are the model); reading the HMC8012's own log files
   back (`DATA:LIST?`, `DATA:DATA?`); exports and hand-offs.
6. **Page** (`components/Bench/`, `pages/bench/main.tsx`, `styles/Bench*.module.css`): built from each driver's
   declared capabilities.
7. **Helper** (a top-level folder of its own, never under `pages/`): language and packaging are Q2.

## Phases (proposed, to be confirmed by the owner)

Smallest useful version first (docs/agent-workflow.md). B1 needs no helper, which makes it the cheapest proof of D1.

1. **B1 — Core and the HMC8012 over USB.** Transport interface, session queue, Web Serial transport, the simulated
   HMC8012, the multimeter class and HMC8012 driver: live reading, settings read back, screen view, a log with
   export to the INL & DNL analyser and the plotter, the raw console. Read-only by default. Checked on the real meter.
2. **B2 — The helper and LAN.** The helper's first version (discovery, raw socket, VXI-11), the `helper` transport,
   both HMC8012s over LAN at once. WebUSB (USB-TMC) here or later, after the owner decides on the driver swap (Q8).
3. **B3 — Traces.** The N9322C and/or ZNB8: sweep control and trace readout, the `Trace` type, Touchstone.
4. **B4 — Outputs and safety.** HMC8042 and SMB100A: limits, "All outputs off", the safety rules above.
5. **B5 — HMF2525**, arbitrary waveforms (depends on its interface module).
6. **B6 — PicoVNA 108 and RSA306B** through their vendor software, if the owner wants them (Q4).

## Open questions for the owner

- **Q1 Name and route.** "Lab bench" at `/bench/main`, or another name ("Instruments", "Bench")?
- **Q2 The helper's language and form.** Research recommends one Python script on pyvisa-py and `websockets` (MIT
  and BSD; VXI-11, HiSLIP and raw sockets in pure Python, VISA if installed). Alternatives: a Node script (`ws`, MIT;
  same language as the site) or one downloadable program (Go/Rust; no runtime, but a binary to build and SmartScreen
  warnings). Installing Python packages needs the owner's yes (CLAUDE.md).
- **Q3 Studio or not.** Is the bench a fourth studio tool (Data and Traces on the left, Inspector on the right, tables
  in the bottom dock), or a page of instrument panels that hands data to the plotter?
- **Q4 PicoVNA 108 and RSA306B.** Worth it? Both need vendor software running on the PC (PicoVNA 5, SignalVu-PC or
  the RSA API); the PicoVNA 5 support for the 108 is unconfirmed.
- **Q5 Phones.** A phone could use the tool over Web Serial/WebUSB with an OTG cable (Android Chrome), or through a
  helper on the laptop listening on the LAN (bends "127.0.0.1 only", needs the token, never on iPhone). Wanted?
- **Q6 Fixed addresses.** Keep the instruments on link-local addresses (found by discovery each time), or give them
  fixed addresses on the switch network?
- **Q7 Which instruments next** after the HMC8012, and which options they have: the HMF2525's interface module, and
  rear-panel photos of the EX752M and EL302RT to confirm they have no remote interface.
- **Q8 WebUSB on Windows** needs each instrument's USB driver swapped to WinUSB (Zadig or Device Manager), which hides
  it from VISA tools until undone, and the owner's managed work laptop does not allow it at all (2026-12-11). Keep
  WebUSB for later (other PCs, Android phones), or drop it and rely on Web Serial and the helper?

## Status

| Step | State |
| --- | --- |
| Research: browser paths, R&S, other vendors | done 2026-12-11 (research-*.md) |
| Probes on the two HMC8012s over LAN | done 2026-12-11 (lab-setup.md) |
| HMC8012 over USB | VCP measured 2026-12-11: inbox driver, ~2 ms per query natively and through Web Serial in Edge. USB TMC/WebUSB not testable on the managed laptop (no driver without full admin rights) (interfaces.md) |
| HMC8012 command campaign over LAN and VCP | done 2026-12-11 (hmc8012.md; results in `scripts/harness/bench/probe/results/`) |
| `DATA:STREAM`, `FETC2?`, firmware research | done 2026-12-11 (hmc8012.md, firmware.md) |
| Two HMC8042s over USB VCP: every command, outputs and protections with nothing connected, logging, screenshots | done 2026-12-14 (hmc8042.md) |
| HMC8012 resistance on 560 Ω, the HMC8042 on 560 Ω (current readback, CC/CV, fuse, OPP) | done 2026-12-14 (hmc8012.md "Resistance on a known resistor", hmc8042.md) |
| HMC8042 through an HMC8012 on 560 Ω: current readback against the meter, step timing, EasyRamp, EasyArb, log timestamps | done 2026-12-14 (hmc8042.md "Through an HMC8012 on 560 Ω", "Logging and files") |
| Four instruments on one USB hub: latency, streaming, screenshots at once, clocks | done 2026-12-14 (lab-setup.md, "Four instruments on one USB hub"): the hub costs nothing |
| Plan confirmed by the owner | waiting (Q1–Q8) |

## Where things stand (end of 2026-12-11) and how to go on

For a new session, on any computer: everything learnt is in this folder; nothing depends on a local memory.

- **Done:** research (research-*.md, firmware.md); the two HMC8012s measured over LAN, USB VCP (natively and through
  Web Serial in Edge) and VXI-11, with every documented command and the undocumented `DATA:STREAM` (hmc8012.md,
  interfaces.md, lab-setup.md); probe scripts and their raw results in `scripts/harness/bench/probe/`.
- **2026-12-14:** both HMC8042s measured over USB VCP ([hmc8042.md](hmc8042.md)), and all four instruments on one
  USB hub (lab-setup.md); probe scripts `hmc8042-*.ps1`, `hmc8012-state.ps1`, `hub.ps1`.
- **Not done:** USB TMC (the owner's managed laptop cannot bind a driver; interfaces.md); the HMC8042 above 20 mA
  load and over LAN; any other instrument; any tool code. No branch exists for the tool yet.
- **Next:** the owner answers Q1–Q8 above; then B1 is planned in steps by [docs/agent-workflow.md](../agent-workflow.md)
  (engine first: transport interface, session queue with the rules of hmc8012.md, Web Serial transport over
  `lib/serial/port.ts`, the simulated HMC8012 built from the replies in `probe/results/`, the multimeter driver with
  `DATA:STREAM`; then the page).
- **Before touching the owner's meters:** read lab-setup.md ("The owner's settings", "State at the end of
  2026-12-11") and hmc8012.md's rules. Ask the owner whether the meters are free (they may be logging), never send
  `DATA:DEL` or `*RST` unasked, and put the owner's settings back with `probe/owner-settings.ps1` afterwards.

