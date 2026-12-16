# Instrument control: plan (index)

A tool on the site that connects to the owner's bench instruments to control them, log their readings, and show
their readings and a live view of their screens. Name **Instrument control**, route `/instruments/main` (owner,
2026-12-14, D6); the working name in these docs is "the bench" (D30). Owner's request 2026-12-11; answers to the plan's
questions 2026-12-14 (D6–D31), after the review of the plan ([review-1.md](review-1.md)) D32–D44. **Status: plan
done; B1a started 2026-12-14 (owner's go), built by another Claude session (yotasage-github-io-f2).**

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
| [review-1.md](review-1.md) | The first review of this plan (2026-12-14): eleven findings and the decisions they led to (D32–D44) |
| [review-2.md](review-2.md) | The second review (2026-12-14): eleven findings and the decisions they led to (D45–D55) |
| [notes-B1a-R0.md](notes-B1a-R0.md) | What the code steps of B1a read in place of the sources: instrument replies, the log file shape, the serial monitor code used, route chores |
| [notes-B1b-B2-R0.md](notes-B1b-B2-R0.md) | The plan of B1b and B2 (2026-12-16): facts, proposed decisions D62–D80 for the owner to confirm, steps K0–K5 and M1–M8, open questions |
| [real-run.md](real-run.md), [notes-R1.md](notes-R1.md), [notes-R2.md](notes-R2.md), [notes-R3.md](notes-R3.md) | The real run's sheet, and run 1 (2026-12-15): what was seen, the comparison, findings F1–F7 and the owner's wishes W1–W7; run 3 overnight (21.7 h): the files equal the meters' own logs, a held-up page four times, fixed on `bench-ui` |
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
| D9 | *(Timing amended by D32.)* **Logging is on the shared logging engine** (the serial monitor's, moved into shared code; Log hub D2, D4, D13), not a logger of the bench's own. The bench work does steps L0 and L1 of the engine move (D31). | Q10 (option c) |
| D10 | *(Amended by D41.)* **Front panel:** an instrument stays in remote while connected; each panel has a button that gives the front panel back (`SYST:LOC`), which is also sent on disconnect. Whether a running `DATA:STREAM` survives `SYST:LOC` is measured before the meter driver relies on it. | Q11 |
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
| D19 | *(Narrowed for B1 by D43.)* **Where logs are kept:** the serial monitor's storage (kept in the browser, copied live to a folder the visitor picks, recovered after a crash, rotated); the instruments' own logs on their USB sticks are read back later. | L1 |
| D20 | **One file per instrument at its own rate**; a combined file with a column per reading at a common rate comes later. With every file stamped by the PC's clock, two meters pair without a clock fit. | L2 |
| D21 | *(Exact shape: D40.)* **Format chosen per log**, defaulting to the instruments' own log formats (HMC8012 for meters, HMC804x for supplies) with a date and the PC's time, which the INL & DNL analyser and the plotter read unchanged (`lib/waveforms/hmcLog.ts`); plain CSV as the other choice. | L3 |
| D22 | **Rate per instrument:** every reading (default) or an average per interval with min, max and count; the size per hour is shown before starting. | L4 |
| D23 | **Supplies log** measured V and I per channel, plus set values, output and master state, CV/CC and protection trips, logged when they change. | L5 |
| D24 | **Events and notes** (settings changed, outputs switched, trips, disconnects, the visitor's notes) go to a separate events file per session, so data files stay clean. | L6 |
| D25 | **Start and stop** for everything and per instrument; "stop after" a duration or at a time comes later. | L7 |
| D26 | *(Amended by D39, D40.)* **An instrument lost mid-log:** a gap is marked, the others keep logging, and it continues in the same file when it comes back (matched by the serial number in `*IDN?`). | L8 |
| D27 | *(Amended by D38.)* **Long runs:** the screen is kept awake while logging and the page warns when it is a background tab (Edge discarded background tabs after 58 s to 8 minutes on a busy PC in the Log hub's measurements, findings.md "Staying loaded"; a window of its own lived); an hour hidden with the real instruments is measured before relying on it. | L9 |

**Last answers** (owner, 2026-12-14, each as recommended):

| # | Decision | From |
| --- | --- | --- |
| D28 | *(Amended by D33.)* **The full check bar from the first version:** unit tests against the simulated instruments, the browser harness with the serial monitor's fake Web Serial, then a run on the owner's four instruments, before B1 goes live. | Q17 |
| D29 | *(Replaced for B1 by D34.)* **HMC8012 readings: chosen per meter**, by default polling `FETC?` (9 digits) at SLOW and MED and the stream (5 digits, every reading) at FAST; checked once against the meter's own log running at the same time. | Q19 |
| D30 | **Internal names stay `bench`** (docs, `lib/bench/`, `components/Bench/`, `styles/Bench*`, the branch, the storage folder of Log hub D36); only the page is `pages/instruments/main.tsx`. | Q20 |
| D31 | *(Reversed by D32.)* **The bench work does the Log hub's engine-move steps L0 and L1** (seams; the storage half moved to `lib/logging/`) and writes its rows through the moved storage; the shared logger (L2–L4) replaces that row writer when the Log hub's work reaches it. The serial monitor's checks pass unchanged at each step, under the freeze of [../log-hub/engine-steps.md](../log-hub/engine-steps.md) §7. | Q21 |

### After the review (owner, 2026-12-14, every recommendation of [review-1.md](review-1.md) accepted)

| # | Decision | From |
| --- | --- | --- |
| D32 | **B1 uses the serial monitor's storage where it is:** `lib/serial/logger/{journal,recover,copy,download,files}` with an OPFS root `bench/` (`Journal.start(root)`, `scanLogs(root, …)`), changing no serial monitor file. The fixed `serial-journal:` lock prefix is harmless, as session names are unique. L0 and L1 come after B1a is live, as Log hub D84 says (a branch of their own in the serial monitor's worktree, under engine-steps.md §7's freeze); the shared logger (L2–L4) replaces the bench's row writer later. | Review 4 |
| D33 | **B1a goes live after the unit tests against the simulated instruments and the real run**, with the page's note saying the browser harness is not done yet; the harness is in B1b. | Review, scope |
| D34 | *(Hold rule replaced by D45.)* **No `DATA:STREAM` in B1.** The meter driver polls `FETC?` at 20–50/s (4–10× the ADC rate; 330/s measured without disturbing the meter's own log, hmc8012.md "Polling does not disturb logging") and keeps a reading when its value changes, or when about 1.5 ADC periods have passed since the last kept one (the phase tracked from the change times), stamped when the reply arrives. FAST gets at most about 10 readings/s in B1, and the page says so. Check bar: the same row count and the same values (to 6 decimals) as the meter's own log running at the same time, over at least 10 minutes. A meter left streaming by a dead tab is recognised at connect (bytes that are no `*IDN?` reply) and the page offers "Stop the stream" instead of sending it unasked. | Review 1, 9 |
| D35 | *(Moved to B1b by D46.)* **The raw console sends queries only in B1** (commands ending in `?`, with a timeout); the full console comes with control in B3. | Review 10 |
| D36 | *(Amended by D48, D52.)* **HMC8042, read-only:** each supply is polled 1–2 times a second; reading a channel needs `INST:NSEL`, so the selection found on connect is put back on stop, on disconnect and before `SYST:LOC`. Probe once for a read that names the channel without selecting it. An output that is off is logged blank, never 0 V (hmc8042.md rule 14); never `LOG?` or `DATA:*` (rule 12); every write has a timeout. | Review 8 |
| D37 | **The real run is allowed on 2026-12-15** with the device under test connected (lab-setup.md, end of 2026-12-14): remote mode, `INST:NSEL`, `SYST:LOC` and queries only on the four instruments; ask the owner when it starts; never `*RST`, `DATA:DEL` or `DATA:STREAM`. | Owner |
| D38 | **One bench worker owns the ports, the session queues, the polling and the journal** (the journal needs `createSyncAccessHandle`). The page holds a Web Lock of its own while any log runs (Edge froze a hidden tab and its worker after 900 s without a page lock; the journal's lock in the worker did not stop it) and takes the screen wake lock again on `visibilitychange`. After a reload: recovery, then reconnect and a new file. | Review 2 |
| D39 | *(Amended by D47.)* **Identity after every open and resume:** drain, `*IDN?`, and bind the link to its driver and file by serial; `ports.ts`'s `ask` (two alike ports) is resolved by probing, never by asking the visitor; then `SYST:ERR?` and the state are read again (a power cycle drops range and null, hmc8012.md), and the gap and any changed setting go to the events file. | Review 5 |
| D40 | *(Narrowed by D50, D52.)* **The exact file shape** (read by `parseHmcLog` and `lib/inl/logs.ts`): the title line, `"Date:"; yyyy-mm-dd`, `"Start Time:"`, the instrument's settings as header lines, the column line, rows ending in the local time of day as `hh:mm:ss:mmm` (three digits after the colon); no Stop Time or Actual Count. A new file with a full header after a reload, a power cycle, a changed function, range or rate, or a gap over about an hour (a time going back by under 12 h is read as a step back, not a new day). Supplies: `U1[V];I1[A];U2[V];I2[A];Timestamp`; set values, CV/CC, trips, master and arming go to the events file. A unit test feeds the writer's files to both readers. | Review 6 |
| D41 | **The front-panel button:** the real run first measures whether `FETC?` alone locks the keys (hmc8012.md:41 says any command; lab-setup.md:103 saw a query-only LAN session stay in local). If it does, the button pauses that instrument's polling, sends `SYST:LOC` and marks a gap until pressed again. The page says that a crashed tab leaves "Unlock Keys" on the meter. | Review 7 |
| D42 | **Pairing two meters by the PC clock has a limit:** the ADCs free-run, so the two readings of an instant cover windows up to about 100 ms apart at SLOW, plus the poll interval; the page's note says so. Stamps come from `port.ts`'s `stamp()` at reply arrival, and a clock pair line (as `format.ts` `clockLine`) goes to the events file at the start and every hour. | Review 11 |
| D43 | **B1's storage:** the OPFS journal, recovery on load, Download; the live copy to a folder in B1b (its start and folder handling live in the serial worker and page today, so the bench writes its own); no rotation in B1 (about 1–2 MB an hour for both meters at SLOW). | Review 3 |
| D44 | *(Amended by D54.)* **B1 is split into B1a and B1b** (Phases). | Review, scope |

### After the second review (owner, 2026-12-14, every fix of [review-2.md](review-2.md) approved)

| # | Decision | From |
| --- | --- | --- |
| D45 | *(Replaces D34's hold rule.)* **A held value is kept once per ADC reading:** the meter driver tracks the next expected ADC tick, locked to the observed change times (period 200 ms at SLOW, 100 ms at MED); when no change has arrived half a period after that tick, the held value is kept, stamped at the tick, and the tick advances by one period. A changed value is stamped at arrival as before. Unit test: flat plateaus, single repeats and jitter of ±0.4 periods against a simulator with a known reading count. | Review 2, 1 |
| D46 | *(Amends D35.)* **The console moves to B1b.** When it comes: one query per line, refusing any `;` or line break, from an allowlist of read-only queries; never `MEAS`, `READ`, `DATA:`, `HCOP:` or `LOG`. | Review 2, 2 |
| D47 | *(Amends D39.)* **A link's bytes reach a driver only after identity:** each link's incoming bytes go through a table the bench owns, bound by the serial in `*IDN?`; until then they go to the identity probe only, never into a driver or a file. Unit test: two alike simulated meters come back in swapped order and each file keeps its own meter. | Review 2, 3 |
| D48 | *(Amends D36.)* **A frozen port:** closing a link is raced against about 2 s; on timeout the instrument is marked "USB frozen: power-cycle the supply, then reload the page" and that port object is never reopened. The supply's selected channel is put back at the end of every poll cycle, and still on stop, on disconnect, before `SYST:LOC` and after a failed poll. | Review 2, 4 |
| D49 | **Download is offered for a file only after the journal has released it** (`released(entry)`). | Review 2, 5 |
| D50 | *(Narrows D40.)* **File names have no date:** `HMC8012_<serial>_<n>.CSV` and `HMC8042_<serial>_<n>.CSV`, so the INL & DNL analyser joins a run across midnight and reloads; never `rotate.ts`'s dated names. Unit test: two files spanning midnight join into one log. | Review 2, 6 |
| D51 | *(Amends D27, D38.)* **Long runs need a window of their own:** the page's warning tells the visitor to keep Instrument control in its own window (minimised or covered is fine), never a background tab. The wake lock is taken again on `visibilitychange`; the hour-hidden measurement stays as planned. | Review 2, 7 |
| D52 | *(Narrows D36, D40.)* **A supply with every output off writes no data rows;** the events file records it and the panel shows "no live output yet". Once any channel is live, rows are written with off channels blank. Unit test: both cases. | Review 2, 8 |
| D53 | **Signal polling is never 0:** the link keeps `signalPollMs` at its default or higher; the real run watches for latency spikes or errors on the HMC8042. | Review 2, 9 |
| D54 | *(Amends D44.)* **B1a has no OG image and no console;** both are in B1b. The route, the home card and icon, and the EN/NB words stay in B1a. | Review 2, 2, 10 |
| D55 | **The page's keep-alive Web Lock is a need shared with the Log hub's** `loghub-alive` lock: it moves into `lib/logging/` during the L-steps, or the connections policy's E1 lists it. No code change in B1a. | Review 2, 11 |
### After the first real run (owner, 2026-12-15; [notes-R1.md](notes-R1.md))

| # | Decision | From |
| --- | --- | --- |
| D56 | *(Replaces D34's check bar.)* **The meter's own log holds other readings than `FETC?` returns** (94 of 10 289 rows equal; X3: it holds the same conversions offset by a constant, and the 94 came from its row stamps running 2 360 ppm slow, [notes-X3.md](notes-X3.md)), so a bench file is checked by **rows and levels**: the same rows a second as the meter's own log running at the same time (no doubled or missing rows), each staircase step's level (its median) within about 0.1 mV of the meter's log, and A + B constant within the noise, over at least 10 minutes. | Owner |
| D57 | *(Answers D41.)* **Queries do not lock the keys over USB VCP:** every instrument stayed in Local while read. The page never claims Remote: the status line says Local while the tool only reads, and "No link" (kept, owner) when the link is down. The front-panel button stays, as the way to pause the tool's reading. | Real run |
| D58 | **A panel's "Log" shows the instrument's own logging**, re-read while connected (the meter's `DATA:LOG:STAT?`); the tool's own logging keeps its own signs (green outline, "Logging for", the file). | Owner |
| D59 | **Before going live (D33):** the run's fixes F1–F7 and the owner's wishes W1–W7 (notes-R1.md), then a short rerun checked by D56, then a review by a fresh session; then the merge. | Owner |
| D60 | **HOLD is never guessed** (owner): the tool shows and acts on HOLD only when the meter reports it through a query; until one is known (run 2 tries candidates) it does not know HOLD, and every reading is written. Settles review 3's findings 1, 2, 3 and 6 (notes-X6.md). | Review 3 (owner, 2026-12-15) |
| D61 | **The tool shows only what it knows** (owner): (a) a supply channel's CV/CC only as its status register reports it; when it reports neither, no mode is shown (nothing told from the current; `modeInferred`, the ≈ mark and their words are gone); (b) a timeout soon after the meter starts or stops its own logging is a missed answer like any other, the fact noted in its entry ("came 1.2 s after the meter's own logging started"), with no `busy` kind or count; (c) no "Local" or "Remote" on any display or front: the status line shows the link (Reading, Paused, "No link" kept exactly), never the instrument's remote state, which the tool cannot read (D57's words go); (d) a supply's own Log is not read, so its sign shows "not read" (not dark as if off) with a short reason on hover and focus. The meter's held-value rule (D45, X1: equal readings written once per conversion at their expected time) stays for now; the owner will reconsider it later. Done in X6 (notes-X6.md). | Owner, 2026-12-15 |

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
- **Digits by polling, every reading by streaming later.** The HMC8012's undocumented `DATA:STREAM 1` sends every
  reading (200/s at FAST) but with **5 significant digits only** (0.1 mV at 1–10 V); `FETC?` gives 9 and the meter's own
  log 6 decimals (1 µV). Polling sees at most about 10 new readings/s and has no reading counter. B1 polls (D34).
- **Polling fast enough, never too much.** The meter is polled at 4–10× its ADC rate so no reading is missed or
  doubled (D34; polling did not disturb the meter's own log at 330/s); supplies at 1–2/s, as their readback changes no
  faster (D36).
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
   (D9, D31; today `lib/serial/logger/`, moving to `lib/logging/`); reading the instruments' own log files back
   (`DATA:LIST?`, `DATA:DATA?`); exports and hand-offs.
6. **Page** (`components/Bench/`, `pages/instruments/main.tsx`, `styles/Bench*.module.css`; D30):
   built from each driver's declared capabilities.
7. **Helper** (`helper/`, Log hub D27): Python first (D15).

## Phases (rewritten 2026-12-14 from the owner's answers)

Smallest useful version first (docs/agent-workflow.md). The owner wants to use B1 as soon as possible (2026-12-14:
"tomorrow or the next day").

1. **B1a — Read-only logging of both HMC8012s and both HMC8042s over USB** (D8, D16, D44). The bench worker (D38),
   session queue, Web Serial transport over `lib/serial/port.ts`, identity by `*IDN?` (D39); simulated HMC8012 and
   HMC8042 built from `probe/results/`, with unit tests; read-only polling drivers (D34, D36); HMC-format files (D40)
   in OPFS through the serial monitor's storage in place (D32, D43) with Download and recovery, the events file (D24,
   D42); plain panels with live numbers and state, the front-panel button (D41), the
   page's Web Lock and wake lock (D38, D51), the honest note; the route's chores (home card and icon, PageHead,
   EN/NB words: `check:repo` fails without them; D54). The real run on 2026-12-15 (D37), compared with the meters'
   own logs (D34), then live (D33).
   **B1b:** the browser harness on the serial monitor's fake Web Serial (D28), the query-only console (D46), the OG image (D54), the live copy to a folder (D43),
   nicknames, "Connect all" on load (D14), the events file's details; then L0 and L1 as Log hub D84 says (D32).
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

Answered 2026-12-14: Q1 (D6), Q2 (D15), Q3 (D7), Q7 in part (D16), Q9 (D8), Q10 (D9), Q11–Q15 (D10–D14), Q17 (D28), Q18 (D17), Q19–Q21 (D29–D31),
L1–L9 (D19–D27). Open:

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
| Plan confirmed by the owner | done 2026-12-14 (D6–D44, review in review-1.md); open only for later phases: Q4–Q8 |
| B1a | **Live on the site 2026-12-15 (merged into `main` at b899d30d after X1–X6; run 2 in notes-R2.md: readings equal the displays, rows a second fixed; the meters' own logs subtract the null taken at `NULL ON`). Full check, Node 22 and `verify` pass on the live code (2026-12-16, notes-X6.md). Left: review 3's 5 (BL511; 9 and 10 fixed in X7, notes-X7.md), owner-settings.ps1's null, the held-value rule (D61); compare.mjs on a few long levels done in X8 (notes-X8.md).** Code done 2026-12-15 on `bench`: research notes (notes-B1a-R0.md), engine E1 (notes-E1.md), logging E2 (notes-E2.md), worker E3 (notes-E3.md), page P1 (notes-P1.md), browser check V1 on the simulated bench, 35 of 35 (notes-V1.md, `scripts/harness/bench/ui/`); `npm run verify` passes. Module map: modules.md, modules-worker.md, modules-page.md. **Real run R1 done 2026-12-15 (notes-R1.md): the tool reads right, FAIL on D34's bar, which cannot be met (D56); fixes F1–F7 and wishes W1–W7 before live (D59).** Known gaps for B1b: four of the five (events between runs, connect and state lines in a later events file, the session start time and "can be logged" flag, reconnecting one instrument) were closed by G1 (notes-G1.md); left: a streaming meter is only reported ("Stop the stream", K1 and K3 of notes-B1b-B2-R0.md) |
| B1b | **Built on `bench` 2026-12-16, not merged** (plan notes-B1b-B2-R0.md, decisions D62–D80 proposed for the owner to confirm): K1 action gate, console, nicknames, Stop the stream (notes-K1.md); K2 live copy to a folder, worker (notes-K2.md); K3 page for K1 and Connect all on load, off by default (notes-K3.md); K4 page for the folder (notes-K4.md); K5 the browser harness on the fake Web Serial (`check.mjs --serial`, w1–w12) and the OG image (notes-K5.md). Full browser check 136 of 136, `--serial` 13 of 13. Every new line to an instrument is checked on the simulators only. Left out: L0/L1 (owner), D72 (BL514), folder events lines (BL515) |
| B2 | **Built on `bench` 2026-12-16, not merged** (notes-B1b-B2-R0.md, D62–D81 proposed for the owner to confirm): M1 stop after, averaged rates and plain CSV, size per hour (notes-M1.md); M2 their page (notes-M2.md); M3 the combined file (notes-M3.md); M4 clocks measured and set (notes-M4.md); M5 the meter's stick files (notes-M5.md); M6a and M6b their pages (notes-M6a.md, notes-M6b.md); review 4 (review-4.md) and its fixes X9 (notes-X9.md). **Set clocks, the meter's files and Stop the stream are locked on real instruments (D81, `REAL_ACTIONS_ALLOWED` in `lib/bench/scpi/policy.ts`) until the owner's first real runs of notes-M4.md and notes-M5.md "Before first real use".** Supplies' stick files wait for Q-B2-1. Checks on the final code: bench unit tests 233 of 233 on Node 26 and 22; the full browser check 160 of 160; `--serial` 14 of 14 three times; check:repo and the static export pass; the full unit suite passes but for timing budgets outside the bench that a full run on the laptop misses (BL534, BL535 and the plotter's known ones) |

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
- **Next:** B1a (started 2026-12-14), planned in steps by
  [docs/agent-workflow.md](../agent-workflow.md) (the engine move's part first, then transport, session queue with the
  rules of hmc8012.md and hmc8042.md, Web Serial transport, the simulated instruments, the read-only drivers, logging;
  then the page).
- **Before touching the owner's meters:** read lab-setup.md ("The owner's settings", "State at the end of
  2026-12-11") and hmc8012.md's rules. Ask the owner whether the meters are free (they may be logging), never send
  `DATA:DEL` or `*RST` unasked, and put the owner's settings back with `probe/owner-settings.ps1` afterwards.

