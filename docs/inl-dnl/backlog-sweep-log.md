# INL & DNL backlog sweep: verify runs and early steps

Split from [backlog-sweep.md](backlog-sweep.md) on 2026-12-23.

**Full verify after K27a–K27d and K21** (2026-12-23, 0684d6e0 with docs, no agent running, the owner's A0/B0 and A3/B3): typecheck, `check:repo` (9 of 9), `build:export`, `npm run a3` and `npm run bench` pass. Unit tests on Node 22: 2 467 of 2 472 pass, 3 skipped, 2 fail on time: levels.test.ts' 16-bit timing (passes alone) and lib/plotter's sliced.test.ts (10 M samples, also fails alone; lib/plotter is unchanged on this branch since main). `npm run check`: the 10 known t-factor differences and B-SETTING 119 ms against 100. `npm run ui`: 2 302 PASS, 1 FAIL, a real fault of K27c's BL708 (on the Runs map a hidden run's name kept its line's colour), fixed; area plotview then 423 PASS, 0 FAIL. B-JS 113.3 kB.

**Final verify after K25a and K25b** (2026-12-20, 85c593e0, no agent running, the owner's A0/B0 and A3/B3): `npm run typecheck`, `check:repo` (9 of 9) and `build:export` (71 routes) pass; the unit tests on Node 22 pass 2 360 of 2 370 with 3 skipped and 7 failing under the whole suite's load, each passing alone on Node 22: levels.test.ts' 16-bit timing (2.36 s against 2 s), the plotter's F52, exportRun (tikz slices) and sliced.test.ts (which also passes alone now), and lib/bench's webserial stamp, lib/serial's captures and colorRules; lib/plotter, lib/serial, lib/bench, lib/waveforms and lib/dsp are unchanged on this branch since main. `npm run check`: every golden, Python and TikZ figure check passes; the 10 known t-factor differences (3.0–3.9·10⁻⁹, scipy 1.11.3) and B-SETTING (186 ms, then 90, 135 and 127 ms in three runs of the core alone: the one-reading budget's spread, not a regression). `npm run a3` and `npm run bench` pass. `npm run ui`: 2 135 PASS, 2 FAIL, both checks that predate K13b and K15, fixed in the harness: area parts now waits for the slowed part `pick` (K13b's lazy chart-strip selects) before timing the More ▾ chart's wait, and ui-rows.mjs opens the limits' "Per code range, curve, check" and takes the limit's unit (named by its own aria-label beside the labelled number) as named; areas parts and studio then 114 PASS, 0 FAIL.

Done and committed on `inl-dnl-3` (not pushed): K0 (198ff813), K1 (6bd14a93), K2 (11e51ebd), K3 (76c1d660), K4
(0763ff62), K8 (2ff9d75c), K6a's research notes (ba871f0c), K5 (1dfe0fff), K13a (f3e23b38), K6b (notes-K6b.md), each with its `notes-K<n>.md`; the shared docs merged in
97a5fee3 and faa87e54. After K8, on Node 22 with no agent running: `npm run verify` stopped at `npm test`, 2 211 of
2 221 passing; the 7 failures are outside the sweep's code or timing only: the 3 known plotter budgets and the
plotter's F52 (passes alone), two serial-monitor tests in `lib/serial/page/` (captureMigrate "old forms…" and
exampleModel "the GPS receiver's sentences…"; `lib/serial` is unchanged on this branch and they pass alone), and
`levels.test.ts`'s 16-bit timing (alone 0.71–1.93 s at HEAD against 0.91–1.80 s at 5af6946e, a 2 s budget missed
under the whole suite's load, not a slowdown). `check:repo` and `build:export` (71 routes) pass. On this laptop
Python 3.11 / scipy 1.11.3 gives 10 t-factor differences of 3–4·10⁻⁹ in `npm run check` (the earlier checks used
scipy 1.17.1). B-JS was 119.9 of 120 kB after K8; K13a (f3e23b38, BL499) brought it to 115.7 kB.

**K7** (BL285, BL286, BL287, BL271, BL272, engine halves) is done: [notes-K7.md](notes-K7.md), with the page parts left for a page step listed there (rows narrowed). K6c (the run model, BL247, BL244, BL584) is done: [notes-K6c.md](notes-K6c.md), with page words left for the coordinator there. K7's page parts were done in **K7p** (2026-12-19, 828f64d6, [notes-K7p.md](notes-K7p.md); BL592 added for the Inspector's polynomial and the script and report parts). **K16** (2026-12-19, [notes-K16.md](notes-K16.md)) and **K20** (2026-12-20, [notes-K20.md](notes-K20.md); BL475 left for K20b, BL408 narrowed to the owner's parts) are done; K16's agent stopped at a usage limit after its commits, and the coordinator ran its UI areas again afterwards. Their shared docs were merged in one docs step (module maps, backlog, this file). The owner
allowed two agents at once (2026-12-18): an engine step beside a page step, or a research step beside either, with
the lock `.local/harness.lock` and one agent owning the shared docs.
