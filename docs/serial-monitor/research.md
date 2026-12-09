# Serial monitor: research (S0)

Step S0, done 2026-12-09 by three research agents and a closing agent. Facts are labelled **Measured**, **Web** or
**General knowledge** in each part. Probes ran in the session's scratchpad; none is in the repo.

| Part | What it holds |
|---|---|
| [research-platform.md](research-platform.md) (S0a) | Web Serial in Edge, Chrome and Firefox; ports in a worker; replug and D16; timestamps (D8); throughput; hidden tabs (D11); the harness's fake serial and the Pico grant; the 1200-baud touch |
| [research-storage-view.md](research-storage-view.md) (S0b) | The OPFS journal; the disk copy on OPFS and on a real folder (D7); folder permissions; Firefox's path; the terminal renderer (D14) |
| [research-survey.md](research-survey.md) (S0c) | 15 serial monitors, the feature table with "Lands in", what the plan missed |
| [research-reuse.md](research-reuse.md) (S0c) | Site code to reuse and its limits |

## Main answers

| Question | Answer | Where it went |
|---|---|---|
| Can a worker read a port? | Yes in Edge and Firefox 151+; the page's `requestPort()` grant is the worker's too; a `SerialPort` cannot be posted, so the worker finds it in `getPorts()` | architecture §1, S4 |
| What identifies a port after a replug? | Only USB vendor and product; Chromium makes a new `SerialPort`; a persisted grant fires `connect` | D16, S4 |
| Timestamp resolution | 0.1 ms in Edge, 1 ms in Firefox; the Pico's 1 s line: σ 0.69 ms shown, up to 3.7 s late hidden; the clock drifts 22 ppm from `Date.now()` | D8, B-TIME |
| Hidden tab for hours | An open port (or a Web Lock) keeps the tab from freezing and sleeping (17 min measured); page timers drop to once a minute; a discard under memory pressure stays possible | D11, S4, S5c |
| 1 MB/s | A worker splits and stamps it with about 20× margin; `bufferSize` = max(64 KiB, 4 s of data), ≤ 16 MiB | architecture §4, S4 |
| Journal | Sync handle in the worker: every written line survives a killed tab; flush ≈ 0.3 ms, at most every 100 ms | D7, B-JOURNAL, S3 |
| Disk copy | A part file per copy, joined at stop and rotation: 65 ms per copy on E: whatever the size; reopening with `keepExistingData` costs 0.5 s at 100 MB | D7, B-COPY, S3 |
| Folder permission | Edge keeps it through reloads and crashes, asks again after each browser restart (one click) | D10, S5e |
| Firefox | No folder pickers (Mozilla: negative); OPFS journal plus downloads | D12, architecture §3, S5e |
| Renderer | DOM rows with a selection model of its own; canvas saves 1.4 ms per frame only | D14, S5a |
| Harness | Fake serial by init script on the page and by `route` in the worker; the real Pico through a dedicated Edge profile after one click by the owner | S1, S6, test-files.md |
| Python devices | The Python worker's isolation is scoped to `/python/`: T5 needs JSPI or an async device API | D5, T5 |
| What the plan missed | Send pacing, commands on connect, values without a regex, reopen on load, save the terminal, error counters and lights, font size, scrollback limit, clear codes, settings in a link | D24–D33, S2–S5e |
