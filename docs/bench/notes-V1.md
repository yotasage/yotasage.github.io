# Instrument control, step V1: the page checked in a browser (B1a)

The check is kept in the repo: [scripts/harness/bench/ui/](../../scripts/harness/bench/ui/README.md) (what each
check asserts is in its README). Run on 2026-12-15 against `next dev` on 127.0.0.1:3061, Edge headless, the simulated
bench (`#sim`). It passed twice in a row, 35 of 35, nothing skipped.

## Results (second run)

| Check | Result | Measured |
| --- | --- | --- |
| a1 boot | pass | four connected panels with live values 1.9 s after the page opened |
| a2 identity and order | pass | HMC8012 SIM0001, HMC8012 SIM0002, HMC8042 SIM0003, HMC8042 SIM0004 |
| a3 meters move | pass | both values changed within 1.5 s |
| a4 console | pass | no console error, failed request or uncaught exception in any tab or worker |
| b1 meter rate | pass | 5.00 and 5.05 rows/s over 20 s |
| b2 supply rate | pass | 1.00 rows/s |
| b3 supply with master off | pass | 0 rows, "off", "No live output yet" |
| b4 supply values | pass | `6.000 V`, `0.0107 A`; set values `6 V · 0.5 A`, `0.7 V · 0.0005 A` |
| b5 files while written | pass | 4 files (3 data, events), Download and Delete off |
| c1 files finished | pass | all 4 "finished" 0.4 to 0.6 s after Stop all |
| c2 data files | pass | 119, 136 and 27 rows: file = panel = list; 13 and 10 `#` lines; rows in shape, times rising |
| c3, d1 events file | pass | `start`, `stop` and the note line |
| e1–e4 front panel | pass | meter 1 gained 0 rows in 2.5 s, meter 2 13; resumed into the same file; a step of 3.4 s in the file; `panel-pause` and `panel-resume` in the events file |
| f1 next number | pass | `_2` after the first stop |
| f2 reload while logging | pass | page back in 1.7 s; the page asked before leaving; files listed as recovered ("finished": the page's shutdown ran), 31, 31 and 6 rows, 0 or −1 rows against the last count shown (the file had one row more) |
| f3 after the reload | pass | `_3`; no name twice |
| f4 renderer killed | pass | new tab up in 1.8 s; files "recovered"; 56, 56 and 11 rows, 0 or −1 against the last count shown |
| g1 delete | pass | asked; "Keep" kept it; "Yes, delete" removed it; private storage 8 files, then 7 |
| h1 second tab | pass | no panels, "open in another tab or window. This one waits…"; the first tab logged on |
| i1 was hidden | pass | window minimised 3.3 s: the warning's time grew by 3 s; the meter gained 18 rows meanwhile |
| j1–j5 widths | pass | 1280 px: scrollWidth 1265; 390 px: 390; also with 12 files listed |
| j6, j7 themes | pass | dark: background luminance 0.003, contrast link 17.0, value 16.3, title 17.0; light: link 17.9 |
| k1 Norwegian | pass | 0 of 38 English labels left, 10 of 10 Norwegian ones there |

Looked at once (desktop light, desktop dark, phone at 390 px): nothing broken or unreadable. The files-hint links are
underlined and in the text colour; the supplies show `6.000 V` and `0.0107 A`; meters come first, then supplies, by
serial.

## Fixed in this step

1. **The events file could not be downloaded after Stop all.** It stayed "being written" until the page closed, so
   a session's events were only to be had after a reload. Now the worker closes the events file when the last log
   stops (`setLogging` in `lib/bench/worker/core.ts`); the next thing worth a line (a start, a note, Connect all)
   opens a new one. Unit test: the first test of `core.test.ts` (the events file is `ready` after the stop, downloads
   with its `stop` line, and a note opens a second one).
   What follows from it: a second run in the same visit gets an events file without the `connect` and `state` lines
   of its instruments (they are in the first one; the data files' headers hold the settings), and events between a
   stop and the next start (a disconnect, a state change) are not written anywhere. Two events files started in the
   same second would have the same name (they are told apart in storage, not by name).
2. **A set current of 0.5 mA read `5.000e-4 A`** on the supply panel; `fmtShort` in `components/Bench/live.ts` now
   gives `0.0005`.

## Seen and left

- "Rows a second" on a panel shows the readings a second also when nothing is logged or written (5.0 on an idle
  meter, 0.8 on the supply whose master is off and that writes no rows).
- A supply without a live output gets no file at all, so "Start all" on four instruments lists three data files.
- The protocol gaps notes-P1.md lists are unchanged: no session start time, no per-instrument "can be logged" flag,
  a hand-disconnected instrument returns only through "Connect all".
- In headless Edge the first tab is `hidden` while a second tab exists (4 s of the was-hidden time in the run came
  from check h1); the log went on.

## Still unchecked

Real Web Serial and the real instruments (notes-P1.md's checklist), the high-contrast theme, the route-change
question (the home link while logging), hours-long runs and a real background tab, Firefox and Safari.
