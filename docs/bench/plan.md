# Instrument control: plan (index)

A tool on the site that connects to the owner's bench instruments to control them, log their readings, and show
their readings and a live view of their screens. Name **Instrument control**, route `/instruments/main` (owner,
2026-12-14, D6); the working name in these docs is "the bench" (Q20). Owner's request 2026-12-11; answers to the plan's
questions 2026-12-14 (D6–D27). **Status: planning; no tool code yet. Work waits for the owner's go (Q17, Q19–Q21 open).**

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

### The owner's answers (2026-12-14)

| # | Decision | From |
| --- | --- | --- |
| D6 | **Name "Instrument control", route `/instruments/main`.** | Q1 |
| D7 | **A page of instrument panels**, not a studio tool. Charts come later as **a Plotter tab with the real plotter in a live mode** added to the plotter itself (appending data as it arrives), so nothing of the plotter is copied; the serial monitor may use the same live mode. Plotting comes after logging. | Q3 (option C) |
| D8 | **First use: the INL & DNL measurement**: both HMC8012s logging the DAC's P and N outputs, with both HMC8042s logged at the same time. **Read-only to begin with**: no control of any instrument in the first version. | Q9 (option a) |
| D9 | **Logging is on the shared logging engine** (the serial monitor's, moved into shared code; Log hub D2, D4, D13), not a logger of the bench's own. Which steps of the engine move the bench work does is Q21. | Q10 (option c) |
| D10 | **Front panel:** an instrument stays in remote while connected; each panel has a button that gives the front panel back (`SYST:LOC`), which is also sent on disconnect. Whether a running `DATA:STREAM` survives `SYST:LOC` is measured before the meter driver relies on it. | Q11 |
| D11 | **Turning an output on:** one click each for a channel's arming and for master, as on the front panel, and a tool setting that asks for confirmation first. | Q12 (option a, b as a setting) |
| D12 | **Limits per instrument**, set once and remembered; an empty field means the instrument's own limits rule. | Q13 (option b) |
| D13 | **Closing the page or losing the connection leaves outputs as they are**, as the front panel does (and never turns one on). | Q14 (option a) |
| D14 | **Connecting:** the tool remembers the instruments and offers "Connect all" as one click; a tool setting may connect them when the page opens. | Q15 (option b, a as a setting) |
| D15 | **The helper in Python first** (Rust later, Log hub D24); the bench part may use packages such as `pyvisa-py` (Log hub D43). | Q2 |
| D16 | **HMC8012 and HMC8042 first, and complete:** everything works with them before any other instrument is added. LAN and the helper come last; the owner may not use LAN. | Q7 |
| D17 | **Where it runs:** the owner's NTNU laptop and the lab PC, from the live site, so each usable step is merged to `main`. No admin rights are needed: Web Serial uses Windows' own USB serial driver (measured, interfaces.md); only USB-TMC over WebUSB needs a driver change (Q8). Web Serial needs Edge or Chrome (Firefox 151+ through a site-permission add-on, as in the serial monitor). | Q18 |
| D18 | **Work:** branch `bench` in the worktree `C:\repos\yotasage-bench`, dev server on port 3060, merged to `main` at each usable step. | Defaults, accepted |

**Logging** (owner, 2026-12-14, every recommendation accepted; the laptop's lid stays open and it is plugged in for
long runs):

| # | Decision | From |
| --- | --- | --- |
| D19 | **Where logs are kept:** the serial monitor's storage (kept in the browser, copied live to a folder the visitor picks, recovered after a crash, rotated); the instruments' own logs on their USB sticks are read back later. | L1 |
| D20 | **One file per instrument at its own rate**; a combined file with a column per reading at a common rate comes later. With every file stamped by the PC's clock, two meters pair without a clock fit. | L2 |
| D21 | **Format chosen per log**, defaulting to the instruments' own log formats (HMC8012 for meters, HMC804x for supplies) with a date and the PC's time, which the INL & DNL analyser and the plotter read unchanged (`lib/waveforms/hmcLog.ts`); plain CSV as the other choice. | L3 |
| D22 | **Rate per instrument:** every reading (default) or an average per interval with min, max and count; the size per hour is shown before starting. | L4 |
| D23 | **Supplies log** measured V and I per channel, plus set values, output and master state, CV/CC and protection trips, logged when they change. | L5 |
| D24 | **Events and notes** (settings changed, outputs switched, trips, disconnects, the visitor's notes) go to a separate events file per session, so data files stay clean. | L6 |
| D25 | **Start and stop** for everything and per instrument; "stop after" a duration or at a time comes later. | L7 |
| D26 | **An instrument lost mid-log:** a gap is marked, the others keep logging, and it continues in the same file when it comes back (matched by the serial number in `*IDN?`). | L8 |
| D27 | **Long runs:** the screen is kept awake while logging and the page warns when it is a background tab (Edge discarded background tabs after 7–8 minutes in the Log hub's measurements; a window of its own lived); an hour hidden with the real instruments is measured before relying on it. | L9 |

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
- **Live readings by streaming, digits by polling.** The HMC8012 sends every reading with the undocumented
  `DATA:STREAM 1` (200/s at FAST, any link), but with **5 significant digits only** (0.1 mV at 1–10 V); `FETC?` gives 9
  and the meter's own log 6 decimals (1 µV). Polling sees at most about 10 new readings/s, which is every reading at
  SLOW (5/s, the rate of the owner's INL logs A0–A3, B0–B3) and about every one at MED. Which a log uses is Q19.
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
- **Panels, not a studio** (D7): the bench is a page of instrument panels; its charts will be the real plotter in a
  tab (a live mode added to the plotter), never a chart of the bench's own.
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
5. **Logging and data** (`lib/bench/log/`): timestamped readings from many instruments on the shared logging engine
   (D9, Q21; today `lib/serial/logger/`, moving to `lib/logging/`); reading the instruments' own log files back
   (`DATA:LIST?`, `DATA:DATA?`); exports and hand-offs.
6. **Page** (`components/Bench/`, `pages/instruments/main.tsx`, `styles/Bench*.module.css`; folder names by Q20):
   built from each driver's declared capabilities.
7. **Helper** (`helper/`, Log hub D27): Python first (D15).

## Phases (rewritten 2026-12-14 from the owner's answers)

Smallest useful version first (docs/agent-workflow.md). The owner wants to use B1 as soon as possible (2026-12-14:
"tomorrow or the next day").

1. **B1 — Read-only logging of both HMC8012s and both HMC8042s over USB** (D8, D16). The part of the engine move the
   bench needs (Q21); transport interface, session queue, Web Serial transport over `lib/serial/port.ts`; simulated
   HMC8012 and HMC8042 built from `probe/results/`; read-only drivers (meter readings by Q19 at the meter's own
   settings; supply readback, master, arming, set values, CV/CC, trips); logging by D19–D27; the page at
   `/instruments/main` with a panel per instrument (live numbers and state, nickname by serial number), "Connect all"
   (D14), the front-panel button (D10), the raw console, an honest note at the top; home card and icon. Checks by Q17,
   then a run on the owner's four instruments, then live.
2. **B2 — Logging, rest:** "stop after" (D25), the combined file (D20), the instruments' own stick logs read back
   (D19), "Set clocks", the size and rate settings that B1 left out.
3. **B3 — Control of the HMC8012 and HMC8042:** meter function, range and rate; supply set values, arming, master,
   "All outputs off", limits (D11–D13), EasyRamp, and the safety rules above.
4. **B4 — Plotter tab:** a live mode in the plotter (appending data), shown as a tab (D7).
5. **B5 — Screens:** the live screen view of each instrument (`HCOP:DATA?`, about 1 s per frame).
6. **B6 — Other instruments over USB**, in the order the owner chooses (Q7): traces (N9322C, ZNB8: `Trace`,
   Touchstone), SMB100A outputs, HMF2525.
7. **B7 — The Python helper and LAN** (D15, D16), WebUSB if Q8 keeps it; PicoVNA 108 and RSA306B if wanted (Q4).

## Open questions for the owner

Answered 2026-12-14: Q1 (D6), Q2 (D15), Q3 (D7), Q7 in part (D16), Q9 (D8), Q10 (D9), Q11–Q15 (D10–D14), Q18 (D17),
L1–L9 (D19–D27). Open:

- **Q17 Checks before first use.** Recommended: the full bar from the first version (unit tests against the
  simulated instruments, the browser harness with the serial monitor's fake Web Serial, then a run on the owner's
  instruments). An earlier estimate of 3–4 days for that was too high: the serial monitor's phase 1 with its browser
  harness took about a day and a half.
- **Q19 Digits or every reading (HMC8012).** The stream has every reading with 5 digits; polling `FETC?` has 9 digits
  and sees every reading at SLOW and about every one at MED; the meter's own log has 6 decimals but its own clock.
  Recommended: chosen per meter, by default polling at SLOW and MED and the stream at FAST, checked once against the
  meter's own log running at the same time.
- **Q20 Internal names.** Keep `bench` for the docs, code folders (`lib/bench/`, `components/Bench/`), branch and
  storage folder (Log hub D36) with the page at `/instruments/main`, or rename them all to `instruments`.
  Recommended: keep `bench` (the Log hub plan and the history use it).
- **Q21 How much of the engine move the bench does.** The bench needs the storage half (Log hub engine-steps L0, L1:
  `lib/logging/`), and for the shared logger itself L2–L4 (logger, host, value frames). Recommended: the bench work does
  L0 and L1 first, writes its rows through the moved storage, and the shared logger (L2–L4) replaces that row writer
  when the Log hub's work reaches it; the serial monitor's checks pass unchanged at each step, and its coordinator
  agrees the freeze of engine-steps.md §7.
- **Q7 (rest) Which instruments after the HMC8012 and HMC8042**, and which options they have: the HMF2525's interface
  module, and rear-panel photos of the EX752M and EL302RT to confirm they have no remote interface.
- **Q4 PicoVNA 108 and RSA306B.** Worth it? Both need vendor software running on the PC (PicoVNA 5, SignalVu-PC or
  the RSA API); the PicoVNA 5 support for the 108 is unconfirmed.
- **Q5 Phones.** A phone could use the tool over Web Serial/WebUSB with an OTG cable (Android Chrome), or through a
  helper on the laptop listening on the LAN (bends "127.0.0.1 only", needs the token, never on iPhone). Wanted?
- **Q6 Fixed addresses.** Keep the instruments on link-local addresses (found by discovery each time), or give them
  fixed addresses on the switch network?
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
| Plan confirmed by the owner | mostly, 2026-12-14 (D6–D27); open: Q17, Q19–Q21, and Q4–Q8 for later phases |

## Where things stand (2026-12-14) and how to go on

For a new session, on any computer: everything learnt is in this folder; nothing depends on a local memory.

- **Done:** research (research-*.md, firmware.md); the two HMC8012s measured over LAN, USB VCP (natively and through
  Web Serial in Edge) and VXI-11, with every documented command and the undocumented `DATA:STREAM` (hmc8012.md,
  interfaces.md, lab-setup.md); probe scripts and their raw results in `scripts/harness/bench/probe/`.
- **2026-12-14:** both HMC8042s measured over USB VCP ([hmc8042.md](hmc8042.md)), and all four instruments on one
  USB hub (lab-setup.md); probe scripts `hmc8042-*.ps1`, `hmc8012-state.ps1`, `hub.ps1`.
- **Not done:** USB TMC (the owner's managed laptop cannot bind a driver; interfaces.md); the HMC8042 above 20 mA
  load and over LAN; any other instrument; any tool code. The branch `bench` (worktree `C:\repos\yotasage-bench`) holds
  only docs so far.
- **Next:** the owner answers Q17 and Q19–Q21 and says go; then B1 is planned in steps by
  [docs/agent-workflow.md](../agent-workflow.md) (the engine move's part first, then transport, session queue with the
  rules of hmc8012.md and hmc8042.md, Web Serial transport, the simulated instruments, the read-only drivers, logging;
  then the page).
- **Before touching the owner's meters:** read lab-setup.md ("The owner's settings", "State at the end of
  2026-12-11") and hmc8012.md's rules. Ask the owner whether the meters are free (they may be logging), never send
  `DATA:DEL` or `*RST` unasked, and put the owner's settings back with `probe/owner-settings.ps1` afterwards.

