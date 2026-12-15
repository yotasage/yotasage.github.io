# Lab bench probes

Small Node scripts (no dependencies, Node 22+) and Windows PowerShell scripts (`ScpiLink.cs` has a 5 s write timeout on serial ports since an HMC8042 stopped taking data) used to look at instruments on the LAN and USB before the lab bench tool
exists. Results are in [docs/bench/lab-setup.md](../../../../docs/bench/lab-setup.md). Run them from a scratch folder
when they write files (`scpi.mjs` saves binary blocks such as screenshots to the current folder; never commit those).

| Script | What it does |
| --- | --- |
| `discover.mjs [local IPv4] [broadcasts] [seconds]` | VXI-11 portmapper broadcast, mDNS queries for LXI/SCPI services, and a passive listener for DHCP requests, all bound to one adapter (default: the first 169.254.x.x adapter) |
| `scpi.mjs <ip> [port] "CMD" "QUERY?" …` | Sends each command on a raw socket (default 5025) and prints replies with round-trip times; saves IEEE 488.2 blocks. `QT=<ms>` sets the query timeout (default 6000) |
| `rate.mjs <ip> <n> <nodelay 0\|1> "QUERY?"` | Times `n` queries in a row, then tries a second connection at the same time |
| `conc.mjs <ip>` | Counts how often `FETC?` changes in 4 s, then shows that a second connection waits until the first closes |
| `clock.mjs measure\|set <ip> [ip …]` | Measures each meter's clock against this PC (about ±0.02 s, from the tick-over of `SYST:TIME?`); `set` sets all of them at once on a whole PC second (refused while one logs) and measures again |
| `campaign.ps1 -Lan <ip>\|-Com <COMn> -Out <dir>` | The full HMC8012 command campaign (every documented command, timing, logging, files, errors, `*RST`, sessions) over LAN or VCP; saves the settings first and restores them; uses `ScpiLink.cs` (a small C# link compiled by PowerShell, nothing to install). Results of 2026-12-11 in `results/` |
| `followup.ps1 -Lan <ip>\|-Com <COMn> -LogName <stick file> -Out <dir>` | Range syntax, accepted log intervals, logging rate per ADC rate, `READ?` in single trigger mode; restores afterwards |
| `logtest.ps1 -Lan <ip>\|-Com <COMn> -LogName <stick file> -Out <dir>` | Logs to the USB stick and internal memory under no load, polling, and polling with screenshots, and reports gaps. It no longer deletes its test files: `DATA:DEL` left the meters' file access broken (`-257`, docs/bench/hmc8012.md rule 0) |
| `repro-del.ps1 -Lan <ip>\|-Com <COMn> -OwnerFile <A0.CSV> -Out <dir>` | Reproduces the stuck file access after `DATA:DEL` step by step (one internal delete, then stick deletes until stuck) and checks access after each; writes and deletes BT*.CSV test files. Needs a power cycle afterwards |
| `stream.ps1 -Lan <ip>\|-Com <COMn> -Out <dir>` | The undocumented `DATA:STREAM 1\|0` at SLOW and FAST (counts values) and `FETC2?`; uses `CONF`, so set the owner's settings again afterwards |
| `owner-settings.ps1 -Lan <ip>\|-Com <COMn> -LogName <file> [-NullVal <v>]` | Reads the owner's usual settings, sends only those that differ (nothing while the meter logs on its own) and checks them (docs/bench/lab-setup.md, "The owner's settings"); never sets the null, only reports it (hmc8012.md rule 6: null at the panel); run it after any test or power cycle |
| `hmc8012-state.ps1 -Com <COMn>\|-Lan <ip> -Out <file.json>` | Reads an HMC8012's identity, clock, errors and the 25 owner's settings (queries only) |
| `hmc8012-res.ps1 -Com <COMn>\|-Lan <ip> -Out <dir>` | Resistance on a known resistor: auto range and settling, every range, ADC rates and `DATA:STREAM`, 4-wire with open sense, continuity, diode, `MEAS:RES?`; puts DC V, range, ADC rate and the null offset back (no file commands) and checks the 25 settings |
| `hmc8042-state.ps1 -Com <COMn>\|-Lan <ip> -Out <file.json>` | Reads every documented setting and reading of an HMC8042, both channels (queries only): the backup the other HMC8042 scripts restore from |
| `hmc8042-restore.ps1 -Com <COMn> -Backup <file.json>` | Writes an HMC8042 backup back (master off first, never on), reads the state again and lists any difference |
| `hmc8042-campaign.ps1 -Com <COMn> -Out <dir> [-Outputs] [-Arb] [-Log]` | The HMC8042 command campaign (syntax, timing, screenshots, limits; with `-Outputs`/`-Arb` outputs, OVP, OPP, fuse, sequencing and EasyArb, **only with nothing connected**); backup first, restore and check at the end. Results of 2026-12-14 in `results/` |
| `hmc8042-followup.ps1 -Com <COMn> -Out <dir> [-Ext]`, `hmc8042-followup2.ps1` | Readback update rate on an EasyArb ramp, EasyRamp, sequencing, stale readback, EasyArb limits, logging to the stick (`PT*.CSV` left there), a 1 ms log during a ramp. Outputs on: nothing connected |
| `hmc8042-load.ps1 -Com <COMn> -Out <dir> [-MaxV 32] [-Limit 0.01] [-LogName PT6]` | CH1 stepped through voltages on a known load: voltage and current readback, and with current flowing constant current, the CC/CV bits, the fuse and OPP; a 1 ms log to the stick. Keep `-MaxV` within the load's rating |
| `hmc8042-stream.ps1 -Com <COMn> -Out <dir>` | The HMC8042's last speed questions with outputs off: `DATA:STREAM` variants, rate and averaging headers, reading a stick log while it runs (only with a stick: without one it froze a supply's USB) |
| `loopcheck.ps1 -Supplies COMa,COMb [-Volts 5]` | Which HMC8042 channel has a load: each channel in turn at 5 V, 20 mA limit, for 1.5 s, reading the supply's own current; restores |
| `which-meter.ps1 -Supply COMn -Meters COMa,COMb` | With a supply channel live into a resistor and a meter's current input: each meter through current ranges and back, watching both; restores supply and meters |
| `pair-8042-8012.ps1 -Supply COMn -Meter COMm -Out <dir> [-MaxV 8] [-Channel 1] [-MeterRange ''] [-LogName P<hhmmss>]` | An HMC8042 channel through a resistor into an HMC8012's current input: the supply's current against the meter, output steps, EasyRamp and EasyArb timed from the meter's `DATA:STREAM`, and the supply's 10 ms log lined up with it by the supply's clock offset. Keep `-MaxV` within the resistor's rating and the meter's range; both instruments are restored and checked |
| `set-clocks.ps1 -Ports COMa,COMb,… [-Set]` | Measures each HMC8012's and HMC8042's clock against this PC (tick-over of `SYST:TIME?`, about ±4 ms); with `-Set` sets date and time on every instrument that is not logging, all at once on a whole PC second, and measures again. Changes nothing else |
| `hub.ps1 -Meters COMa,COMb -Supplies COMc,COMd -Out <dir>` | Several instruments on one USB hub: polling alone and together, both meters streaming while the supplies are polled, screenshots at once, a second open of a port, each instrument's clock against the PC. Changes only the meters' ADC rate and puts it back |
| `vxi11.mjs <ip> <hold 0\|1> "QUERY?"` | A minimal VXI-11 client (create_link, device_write, device_read, destroy_link); with `1` it holds port 5025 open at the same time |

`browser/serve.mjs [port] [outdir]` serves `browser/index.html` on `http://127.0.0.1:3061/`: a page that tests the
meter through **Web Serial** (USB VCP mode) or **WebUSB** (USB TMC mode with the WinUSB driver) in Edge or Chrome
(queries, 200 polls, BMP and PNG screenshots, then `HCOP:FORM BMP`) and posts the results back to the server, which
writes them to `outdir`.

Only send commands that change an instrument's state when the owner has asked for it: the meters may be logging.
The campaign scripts change settings and restore them, but note what they cannot restore by reading back: `CONF:`
clears the null offset (written back from the saved value) and `CALC:FUNC POW` turns on DC current as a second
function that only `*RST` cleared (docs/bench/hmc8012.md, rules 6 and 7). Check the meter's screen afterwards.
