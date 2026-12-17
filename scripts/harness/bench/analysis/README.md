# Instrument control: analyses of the owner's real runs

Scripts written for R4 (docs/bench/notes-R4.md), each reading the owner's files where they are, by exact path; nothing
of them is copied into the repo. Node 22 for `.mjs`; Python 3.11 with numpy (and matplotlib for the figure) for `.py`,
run with `python -I` from any folder.

| Script | Call | What it gives |
| --- | --- | --- |
| `split.mjs` | `node split.mjs <debug log> <out folder>` | Every line of a debug log but the SCPI send/reply lines into `<out>/rest.txt`; where the time jumps (a part the cap dropped). |
| `lat.mjs` | `node lat.mjs <debug log> [ms]` | Each instrument's replies at `ms` (60) or slower, and the intervals between them (a period of the instrument, or the host's hold-ups at the same instant on all). |
| `temps.py` | `python -I temps.py <run folder>` | T6 (the DUT board's sensor) against the two PT100 meters: minute means, hourly table, noise, fits. |
| `dut.py` | `python -I dut.py <run folder> <out folder>` | The DAC sawtooth (64 codes of 1 s) on A and B: steps, codes, per-cycle offset, LSB, INL, A + B, full scale; hourly table and fits against the socket, the room and T6; the figure `dut-vs-temp.png`. |
| `windows.py` | `python -I windows.py <run folder> <out folder>` | `dut.py`'s parameters in a cold and a warm stretch (and the 10:40–11:20 event), each change with its standard error, per °C. |

File names inside the scripts are R4's (`HMC8012_029970603_3.CSV` and so on): change them for another run.
