# Backlog

Wanted, not scheduled, for every tool on the site. Ids `BL<n>`, never reused (**next free: BL551**; BL521–BL543 and BL547–BL550 Instrument control ([backlog/bench.md](backlog/bench.md)), BL544–BL545 the serial monitor's load-sensitive unit tests ([backlog/other.md](backlog/other.md)), BL546 the typecheck cache (urgent, [backlog/other.md](backlog/other.md)); BL480–BL482 used by phase 9 (T6), BL483–BL484 left unused, BL485–BL499 by phase 10 (E0, E7); inl-dnl's range BL400–BL499 is used up, BL500–BL503 are the site's connection policy and the Log hub, BL504–BL505 the Python playground, BL506 is the harnesses' Edge sign-in guard, BL507–BL508 the Python playground's move, BL509–BL510 the plotter's unit tests, BL521–BL599 are not given to any tool yet; fft uses BL300–BL399, next BL348; serial-monitor continues at BL600–BL699, next BL666). When a row is
scheduled it moves into the tool's plan (for the PCB viewer: [pcb-viewer/plan.md](pcb-viewer/plan.md); for the resistor
lookup: [resistor/plan.md](resistor/plan.md); for the Smith chart: [smith-chart/plan.md](smith-chart/plan.md); for the
EM simulation: [em-sim/plan.md](em-sim/plan.md); for the Python playground: [python/plan.md](python/plan.md); for the
plotter: [plotter/plan.md](plotter/plan.md); for the FFT tool: [fft/plan.md](fft/plan.md)) and the move is noted in [backlog/done.md](backlog/done.md); when it is
done the row is removed and recorded there too.

## Rules

- Every new item takes the next free `BL<n>` ID above and bumps the **next free** counter in this index.
- Keep each sub-file under 40 kB; split a category further (as `em-sim.md` / `em-sim-2.md`) before it approaches the cap.
- When an item is completed or merged, remove its table row from its category file and record the closure in [backlog/done.md](backlog/done.md).

## Categories

| File | Scope | Open rows |
|---|---|---:|
| [backlog/em-sim.md](backlog/em-sim.md) | EM simulation (BL135–BL201) | 52 |
| [backlog/em-sim-2.md](backlog/em-sim-2.md) | EM simulation (BL69–BL134, incl. phase 2) | 56 |
| [backlog/pcb-viewer.md](backlog/pcb-viewer.md) | PCB viewer | 29 |
| [backlog/smith-chart.md](backlog/smith-chart.md) | Smith chart | 21 |
| [backlog/other.md](backlog/other.md) | Site, Resistor lookup, QR code reader/generator, serial monitor, other tools | 66 |
| [backlog/inl-dnl.md](backlog/inl-dnl.md) | INL & DNL analyser | 102 |
| [backlog/inl-dnl-2.md](backlog/inl-dnl-2.md) | INL & DNL analyser (BL457 on) | 33 |
| [backlog/bench.md](backlog/bench.md) | Instrument control (BL521 on; BL522 done) | 8 |
| [backlog/python.md](backlog/python.md) | Python playground | 4 |
| [backlog/plotter.md](backlog/plotter.md) | Plotter & waveform viewer (BL210–BL222 scheduled into its plan; BL223, BL231–BL238, BL300, BL600; BL224 and BL227 done; BL225, BL228–BL230 moved to the FFT plan) | 12 |
| [backlog/fft.md](backlog/fft.md) | FFT & Spectrum Analyzer (BL225, BL228–BL230 scheduled into its plan; BL300–BL399, next BL348; done rows in [backlog/done.md](backlog/done.md)) | 29 |
| [backlog/done.md](backlog/done.md) | Done, merged, and removed history | — |

Total open items: **412** (the sum of the table; 2026-12-17, BL547–BL550 added from the owner's run 5; 2026-12-16, BL546 added (urgent), BL525 added in K2, BL524 added in K1; BL521–BL523 added for Instrument control, BL522 done in X8; 2026-12-13, after merging fft, inl-dnl-3 and serial-monitor, the serial monitor's third feedback W1–W7 (BL640–BL665 added, BL646 done), adding BL500–BL503 and BL635, and BL504–BL505 added and done; 2026-12-14: BL506 added, then BL507–BL508, then BL509–BL510).
