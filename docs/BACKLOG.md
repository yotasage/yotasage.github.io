# Backlog

Wanted, not scheduled, for every tool on the site. Ids `BL<n>`, never reused (**next free: BL723**; BL480–BL482 used by phase 9 (T6), BL483–BL484 left unused, BL485–BL499 by phase 10 (E0, E7); inl-dnl's range BL400–BL499 is used up, BL500–BL503 are the site's connection policy and the Log hub, BL504–BL505 the Python playground, BL506 is the harnesses' Edge sign-in guard, BL507–BL508 the Python playground's move, BL509–BL510 the plotter's unit tests, BL511–BL520 the INL & DNL analyser's A3/B3 work (its BL475–BL480 of 2026-12-14 renumbered when main was merged, as main had used them), BL521–BL566 Instrument control and others on `main` and the bench branches (see main's index), BL567–BL574 left for the bench-ui-c7 session's items of 2026-12-18, BL575–BL577 the INL & DNL analyser's A8/B8 notes and BL578–BL580 Instrument control's R5 (on `bench-ui`), BL581–BL599 the INL & DNL analyser and BL700–BL722 too (BL600–BL699 being the serial monitor's range); fft uses BL300–BL399, next BL348; serial-monitor continues at BL600–BL699, next BL666). When a row is
scheduled it moves into the tool's plan (for the PCB viewer: [pcb-viewer/plan.md](pcb-viewer/plan.md); for the resistor
lookup: [resistor/plan.md](resistor/plan.md); for the Smith chart: [smith-chart/plan.md](smith-chart/plan.md); for the
EM simulation: [em-sim/plan.md](em-sim/plan.md); for the Python playground: [python/plan.md](python/plan.md); for the
plotter: [plotter/plan.md](plotter/plan.md); for the FFT tool: [fft/plan.md](fft/plan.md)) and the move is noted in [backlog/done.md](backlog/done.md); when it is
done the row is removed and recorded there too.

## Rules

- Every new item takes the next free `BL<n>` ID above and bumps the **next free** counter in this index.
- Keep each sub-file under 40 kB; split a category further (as `em-sim.md` / `em-sim-2.md`) before it approaches the cap.
- When an item is completed or merged, remove its table row from its category file and record the closure in [backlog/done-2.md](backlog/done-2.md) ([backlog/done.md](backlog/done.md) holds the history to 2026-12-18).

## Categories

| File | Scope | Open rows |
|---|---|---:|
| [backlog/em-sim.md](backlog/em-sim.md) | EM simulation (BL135–BL201) | 52 |
| [backlog/em-sim-2.md](backlog/em-sim-2.md) | EM simulation (BL69–BL134, incl. phase 2) | 56 |
| [backlog/pcb-viewer.md](backlog/pcb-viewer.md) | PCB viewer | 29 |
| [backlog/smith-chart.md](backlog/smith-chart.md) | Smith chart | 21 |
| [backlog/other.md](backlog/other.md) | Site, Resistor lookup, QR code reader/generator, serial monitor, other tools | 65 |
| [backlog/inl-dnl.md](backlog/inl-dnl.md) | INL & DNL analyser | 24 |
| [backlog/inl-dnl-2.md](backlog/inl-dnl-2.md) | INL & DNL analyser (BL457 on) | 32 |
| [backlog/python.md](backlog/python.md) | Python playground | 4 |
| [backlog/plotter.md](backlog/plotter.md) | Plotter & waveform viewer (BL210–BL222 scheduled into its plan; BL223, BL231–BL238, BL300, BL600; BL224 and BL227 done; BL225, BL228–BL230 moved to the FFT plan) | 12 |
| [backlog/fft.md](backlog/fft.md) | FFT & Spectrum Analyzer (BL225, BL228–BL230 scheduled into its plan; BL300–BL399, next BL348; done rows in [backlog/done.md](backlog/done.md)) | 29 |
| [backlog/done.md](backlog/done.md) | Done, merged, and removed history (to 2026-12-18) | — |
| [backlog/done-2.md](backlog/done-2.md) | Done, merged, and removed history (from 2026-12-18, step K8) | — |

Total open items: **324** (the sum of the table, recounted from the files' rows on 2026-12-19 when inl-dnl.md's count was found 9 short; 2026-12-13, after merging fft, inl-dnl-3 and serial-monitor, the serial monitor's third feedback W1–W7 (BL640–BL665 added, BL646 done), adding BL500–BL503 and BL635, and BL504–BL505 added and done; 2026-12-14: BL506 added, then BL507–BL508, then BL509–BL510; 2026-12-16: BL511–BL517 from the INL A3/B3 work, then BL515 done, then BL513 done, then BL516 done; BL518–BL520 from step S4, then BL514 done in S5, then BL512 done in S6, then BL511 done in S7; 2026-12-18: BL575–BL577 from the A8/B8 notes, then BL575 and BL576 done in step K0, then BL581 added from the owner's answer on BL577; then BL242 and BL243 done in step K1, and BL517 narrowed to the 0.9 s question; then BL518 and BL519 done in step K2, BL520 left by the owner's choice, and BL582 added from K2; then BL240 and BL577 done in step K3; then BL249 done in step K4, BL248 narrowed to levels, steps and pairs and BL463 to its page part; then BL437, BL261, BL416, BL417 and BL410 done in step K8; then BL270 and BL245 done in step K5, and BL299, BL400 and BL258 narrowed to their page parts; then BL499 done in step K13a and BL583 added from it; 2026-12-19: BL246 and BL291 done in step K6b and BL584 added from it; then BL432 and BL434 done in step K14 and BL433 narrowed to code markers; then BL582, BL257, BL241, BL299, BL258 and BL400 done in step K10, BL463 narrowed, BL585 and BL586 added from it; then BL247, BL244 and BL584 done in step K6c and BL587 added from it; then BL439, BL289, BL268 and BL266 done in step K11, BL267, BL419 and BL263 in step K11b, and BL588 added from it; then BL583, BL276, BL277, BL427, BL435, BL283 and BL281 done in step K12 and BL284 narrowed; then BL418, BL288, BL278 and BL279 done in step K17 and BL298 narrowed; then BL290, BL269, BL460, BL429, BL424, BL423, BL425, BL426 and BL436 done in step K9, BL589 and BL590 added; 2026-12-20: BL489 and BL455 done in step K18b, BL497 and BL498 narrowed, BL591 added from it; then BL285, BL286, BL287, BL271 and BL272 done in step K7p and BL592 added from it, BL250, BL259, BL254, BL428, BL260, BL411, BL412 and BL441 in step K16, and BL421, BL477, BL482, BL480 and BL481 in step K20, BL408 narrowed and BL475 given to step K20b; then BL497, BL298, BL433 and BL284 done in step K25a and BL597–BL598 added from it, BL248 narrowed again in step K25b; 2026-12-21: BL589, BL585, BL586 and BL595 done in step K26a, BL597, BL596 and BL592 in step K26b, and BL599 and BL700–BL703 added from them; 2026-12-22: BL701, BL700, BL581 and BL463 done in step K27a and BL591 narrowed, BL599, BL702, BL703, BL593 and BL594 done in step K27b, and BL704–BL709 added from them; 2026-12-23: BL598, BL591 and BL705–BL709 done in step K27c, BL704 in step K27d, BL587 narrowed, the engine parts of BL401–BL403 and BL443–BL445 done in step K21, and BL710–BL714 added; then BL401–BL406, BL442–BL445, BL448 and BL712 done in step K22, BL292 narrowed in step K24a, and BL715–BL718 added; then BL407 done in step K23 and BL719–BL722 added; recounted from the files' rows).
