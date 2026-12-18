# Instrument control: status

Part of the plan ([plan.md](plan.md)): every step's state, moved out of plan.md on 2026-12-17 (step C8) to keep it
under 40 kB. The last section is as it was written on 2026-12-14.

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
| B1a | **Live on the site 2026-12-15 (merged into `main` at b899d30d after X1–X6; run 2 in notes-R2.md: readings equal the displays, rows a second fixed; the meters' own logs subtract the null taken at `NULL ON`). Full check, Node 22 and `verify` pass on the live code (2026-12-16, notes-X6.md). Left: review 3's 5 (BL521; 9 and 10 fixed in X7, notes-X7.md), owner-settings.ps1's null, the held-value rule (D61); compare.mjs on a few long levels done in X8 (notes-X8.md).** Code done 2026-12-15 on `bench`: research notes (notes-B1a-R0.md), engine E1 (notes-E1.md), logging E2 (notes-E2.md), worker E3 (notes-E3.md), page P1 (notes-P1.md), browser check V1 on the simulated bench, 35 of 35 (notes-V1.md, `scripts/harness/bench/ui/`); `npm run verify` passes. Module map: modules.md, modules-worker.md, modules-page.md. **Real run R1 done 2026-12-15 (notes-R1.md): the tool reads right, FAIL on D34's bar, which cannot be met (D56); fixes F1–F7 and wishes W1–W7 before live (D59).** Known gaps for B1b: four of the five (events between runs, connect and state lines in a later events file, the session start time and "can be logged" flag, reconnecting one instrument) were closed by G1 (notes-G1.md); left: a streaming meter is only reported ("Stop the stream", K1 and K3 of notes-B1b-B2-R0.md) |
| B1b | **Built on `bench` 2026-12-16; in `main` with the combined UI since `88fbea22` (2026-12-17)** (plan notes-B1b-B2-R0.md, decisions D62–D80 proposed for the owner to confirm): K1 action gate, console, nicknames, Stop the stream (notes-K1.md); K2 live copy to a folder, worker (notes-K2.md); K3 page for K1 and Connect all on load, off by default (notes-K3.md); K4 page for the folder (notes-K4.md); K5 the browser harness on the fake Web Serial (`check.mjs --serial`, w1–w12) and the OG image (notes-K5.md). Full browser check 136 of 136, `--serial` 13 of 13. Every new line to an instrument is checked on the simulators only. Left out: L0/L1 (owner), D72 (BL524), folder events lines (BL525) |
| B2 | **Built on `bench` 2026-12-16; in `main` with the combined UI since `88fbea22` (2026-12-17)** (notes-B1b-B2-R0.md, D62–D81 proposed for the owner to confirm): M1 stop after, averaged rates and plain CSV, size per hour (notes-M1.md); M2 their page (notes-M2.md); M3 the combined file (notes-M3.md); M4 clocks measured and set (notes-M4.md); M5 the meter's stick files (notes-M5.md); M6a and M6b their pages (notes-M6a.md, notes-M6b.md); review 4 (review-4.md) and its fixes X9 (notes-X9.md). **Set clocks, the meter's files and Stop the stream are locked on real instruments (D81, `REAL_ACTIONS_ALLOWED` in `lib/bench/scpi/policy.ts`) until the owner's first real runs of notes-M4.md and notes-M5.md "Before first real use".** Supplies' stick files wait for Q-B2-1. Checks on the final code: bench unit tests 233 of 233 on Node 26 and 22; the full browser check 160 of 160; `--serial` 14 of 14 three times; check:repo and the static export pass; the full unit suite passes but for timing budgets outside the bench that a full run on the laptop misses (BL544, BL545 and the plotter's known ones) |
| The opt-in debug log (G1–G3) | **In `main` since `88fbea22` (2026-12-17)**, with the combined UI: [../debug-log/plan.md](../debug-log/plan.md), notes-G1.md to notes-G3.md there; for visitors [../debug-log/howto.md](../debug-log/howto.md) |
| The combined UI | **Branch `bench-ui`, steps C1–C8 ([ui-combine.md](ui-combine.md), [ui-combine-answers.md](ui-combine-answers.md), notes-C1.md to notes-C7d.md), merged into `main` as `88fbea22` on 2026-12-17 with the debug log.** Fable's frame with Gemini's rail, run bar and Files view, Opus's Clocks view and search button; the HMC8042's Standard look as rows; Remove and the hidden instruments (C6a, C6b); the card experiments behind `?cards=trends\|sizes` with trend lengths (C7a–C7c); the site's theme, language and gear in the top bar (C7d); the docs, the harness README's tables and the OG image with an open inspector (C8). Module map: [modules-redesign.md](modules-redesign.md). **Then on `bench-ui-c7` (2026-12-17, not pushed):** C7e, C7f, C9 and backlog items: [notes-overnight-2026-12-17.md](notes-overnight-2026-12-17.md). **Open:** the owner's choice among the card experiments (As now, Trends, Sizes) and the questions in that note |


## Where things stood (2026-12-14) and how to go on, as written then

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

