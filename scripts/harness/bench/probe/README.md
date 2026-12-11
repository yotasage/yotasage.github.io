# Lab bench probes

Small Node scripts (no dependencies, Node 22+) used to look at instruments on the LAN before the lab bench tool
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
| `owner-settings.ps1 -Lan <ip>\|-Com <COMn> -NullVal <v> -LogName <file>` | Sets the owner's usual settings and checks all 25 (docs/bench/lab-setup.md, "The owner's settings"); run it after any test or power cycle |
| `vxi11.mjs <ip> <hold 0\|1> "QUERY?"` | A minimal VXI-11 client (create_link, device_write, device_read, destroy_link); with `1` it holds port 5025 open at the same time |

`browser/serve.mjs [port] [outdir]` serves `browser/index.html` on `http://127.0.0.1:3061/`: a page that tests the
meter through **Web Serial** (USB VCP mode) or **WebUSB** (USB TMC mode with the WinUSB driver) in Edge or Chrome
(queries, 200 polls, BMP and PNG screenshots, then `HCOP:FORM BMP`) and posts the results back to the server, which
writes them to `outdir`.

Only send commands that change an instrument's state when the owner has asked for it: the meters may be logging.
The campaign scripts change settings and restore them, but note what they cannot restore by reading back: `CONF:`
clears the null offset (written back from the saved value) and `CALC:FUNC POW` turns on DC current as a second
function that only `*RST` cleared (docs/bench/hmc8012.md, rules 6 and 7). Check the meter's screen afterwards.
