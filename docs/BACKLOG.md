# Backlog

Wanted, not scheduled, for every tool on the site. Ids `BL<n>`, never reused (**next free: BL707**: BL705 the plotter's one-column decimal commas ([backlog/plotter.md](backlog/plotter.md)), BL706 the Scratchpad's saving state ([backlog/other.md](backlog/other.md)); BL704 the Smith chart's sweep figures ([backlog/smith-chart.md](backlog/smith-chart.md)); BL701 (done), BL702 and BL703 testing ([backlog/other.md](backlog/other.md)); BL700 the Log hub's IP allowlist ([backlog/other.md](backlog/other.md)); BL567–BL599 are all given and BL600–BL699 are the serial monitor's; BL570–BL589 and BL594–BL599 the debug log (`debug-log`, merged into main 2026-12-19), BL593 left unused; BL521–BL543, BL547–BL555, BL556, BL557, BL558, BL559, BL560, BL561, BL562, BL566, BL567, BL568, BL569, BL591 and BL592 Instrument control ([backlog/bench.md](backlog/bench.md); BL511–BL540 on `bench-ui`, moved by ten when it was merged into main on 2026-12-17), BL544–BL545 the serial monitor's load-sensitive unit tests ([backlog/other.md](backlog/other.md)), BL546 the typecheck cache (done, [backlog/done.md](backlog/done.md)); BL480–BL482 used by phase 9 (T6), BL483–BL484 left unused, BL485–BL499 by phase 10 (E0, E7); inl-dnl's range BL400–BL499 is used up, BL500–BL503 are the site's connection policy and the Log hub, BL504–BL505 the Python playground, BL506 is the harnesses' Edge sign-in guard, BL507–BL508 the Python playground's move, BL509–BL510 the plotter's unit tests, BL511–BL520 the INL & DNL analyser's A3/B3 work (its BL475–BL480 of 2026-12-14 renumbered when main was merged, as main had used them), BL563–BL565 the serial monitor's harness checks ([backlog/other.md](backlog/other.md)), BL590 Instrument control; fft uses BL300–BL399, next BL348; serial-monitor continues at BL600–BL699, next BL670). When a row is
scheduled it moves into the tool's plan (for the PCB viewer: [pcb-viewer/plan.md](pcb-viewer/plan.md); for the resistor
lookup: [resistor/plan.md](resistor/plan.md); for the Smith chart: [smith-chart/plan.md](smith-chart/plan.md); for the
EM simulation: [em-sim/plan.md](em-sim/plan.md); for the Python playground: [python/plan.md](python/plan.md); for the
plotter: [plotter/plan.md](plotter/plan.md); for the FFT tool: [fft/plan.md](fft/plan.md)) and the move is noted in [backlog/done.md](backlog/done.md); when it is
done the row is removed and recorded there too.

## Rules

- Every new item takes the next free `BL<n>` ID above and bumps the **next free** counter in this index.
- Keep each sub-file under 40 kB; split a category further (as `em-sim.md` / `em-sim-2.md`) before it approaches the cap.
- When an item is completed or merged, remove its table row from its category file and record the closure in [backlog/done-2.md](backlog/done-2.md) (earlier ones in [backlog/done.md](backlog/done.md), full at 40 kB).

## Categories

| File | Scope | Open rows |
|---|---|---:|
| [backlog/em-sim.md](backlog/em-sim.md) | EM simulation (BL135–BL201) | 52 |
| [backlog/em-sim-2.md](backlog/em-sim-2.md) | EM simulation (BL69–BL134, incl. phase 2) | 56 |
| [backlog/pcb-viewer.md](backlog/pcb-viewer.md) | PCB viewer | 29 |
| [backlog/smith-chart.md](backlog/smith-chart.md) | Smith chart | 22 |
| [backlog/other.md](backlog/other.md) | Site, Resistor lookup, QR code reader/generator, serial monitor, other tools | 71 |
| [backlog/inl-dnl.md](backlog/inl-dnl.md) | INL & DNL analyser | 102 |
| [backlog/inl-dnl-2.md](backlog/inl-dnl-2.md) | INL & DNL analyser (BL457 on) | 37 |
| [backlog/bench.md](backlog/bench.md) | Instrument control (BL521 on; BL522, BL523, BL525, BL527, BL530, BL538, BL524, BL531, BL542, BL548, BL550, BL551, BL554, BL555, BL526, BL528, BL553, BL552, BL556, BL559, BL549, BL557, BL558, BL567 and BL568 done) | 33 |
| [backlog/python.md](backlog/python.md) | Python playground | 4 |
| [backlog/plotter.md](backlog/plotter.md) | Plotter & waveform viewer (BL210–BL222 scheduled into its plan; BL223, BL231–BL238, BL300, BL600; BL224 and BL227 done; BL225, BL228–BL230 moved to the FFT plan) | 11 |
| [backlog/fft.md](backlog/fft.md) | FFT & Spectrum Analyzer (BL225, BL228–BL230 scheduled into its plan; BL300–BL399, next BL348; done rows in [backlog/done.md](backlog/done.md)) | 21 |
| [backlog/done.md](backlog/done.md) | Done, merged, and removed history | — |
| [backlog/done-2.md](backlog/done-2.md) | Done history, continued (from 2026-12-17) | — |

Total open items: **437** (the sum of the table, recounted 2026-12-23 on `backlog-fixes`, last after the serial monitor's six rows were done and BL666–BL669 added; 440 that day at first, then BL300 and BL232 done and BL705 and BL706 added, while BL465 and BL294, done with them, still stand in the INL & DNL files; first when eight FFT rows and one serial monitor row that were done but still stood in their tables moved to the done list and backlog/other.md was found to hold 72 rows; before that 446, recounted 2026-12-17 on `bench-ui-c7` after BL552–BL554 were added and BL548 and BL554 done, then after BL546 was done, then after BL551 was done, then after BL523, BL525, BL527 and BL542 were done, then after BL530, BL538 and BL555 were done, then after BL524 and BL531 were done, then after BL526 and BL528 were done and BL556 added, then after BL553 was done and BL557 added, then after BL552 was done and BL558 added, then after BL556 was done, when backlog/other.md held 67 rows (it had said 66 with 68 there); 2026-12-13, after merging fft, inl-dnl-3 and serial-monitor, the serial monitor's third feedback W1–W7 (BL640–BL665 added, BL646 done), adding BL500–BL503 and BL635, and BL504–BL505 added and done; 2026-12-14: BL506 added, then BL507–BL508, then BL509–BL510; 2026-12-16: BL511–BL517 from the INL A3/B3 work, then BL515 done, then BL513 done, then BL516 done; BL518–BL520 from step S4, then BL514 done in S5, then BL512 done in S6, then BL511 done in S7; Instrument control on `bench-ui`, merged 2026-12-17 with its ids moved by ten: BL521–BL523 added, BL522 done in X8, BL524 added in K1, BL525 in K2, BL546 added (urgent), BL547–BL550 from the owner's run 5; BL550 done in C7e on `bench-ui-c7`, BL548 done in C9, BL554 added in C9; BL559 done on 2026-12-17, then BL549 done in L1 and L2, then BL560 added in L3, then BL557 done, then BL558 done; 2026-12-18: BL567 and BL568 added from the owner's check-in, then BL569; BL567 done on `bench-cards`; 2026-12-19: BL568 done on `bench-cards`, BL591–BL592 added; on `debug-log` (merged into main 2026-12-19): 2026-12-18 BL575 and BL576 added from G6a, then BL577 from G6b, BL580–BL581 from G7a, then BL582–BL584 from G7b, then BL585–BL587 from G8; 2026-12-19 BL588 from G10, then BL594–BL596 from G9a, then BL575, BL580 and BL587 decided and closed, then BL597–BL599 from G9b, then BL585 and BL586 done in G8b).
