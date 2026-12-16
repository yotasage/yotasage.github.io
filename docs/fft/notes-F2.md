# F2: B-MEM back under its budget (BL343)

Fix step F2 after Checkpoint 3. B-MEM (the 10 M-sample `noise-white` WAV analysed by Welch K = 64, budget: the record
once, 80 MB, plus 25 MB) was +116 MB in 5 of 5 runs (CP2 +100 MB). The coordinator widened the step's scope to
lib/dsp/metrics.ts and lib/dsp/fft.ts (their exported signatures kept, no number changed, F1's speed kept: B-SETTING
median ≤ 230 ms, T2's band change ≤ 0.15 s, B-OPEN-WAV PASS).

## The baseline was not the cause

BL343 asked whether X1b-1a moved B-MEM's baseline to an unanalysed start screen. It did not: perf.mjs's `newPage()`
defaults to `start: 'example'`, so m0 is taken after the 12-bit ADC example is analysed **in the worker** (the
worker holds 5.1 MB at m0, its FFT plans included), as before X1b-1a. The measurement is unchanged.

## The account (heap snapshots of the worker and the page after the B-MEM sequence)

| Owner | Before F2 | After F2 |
|---|---|---|
| The record (held dataset; the stage `clean` is a view of the same buffer) | 80.0 MB | 80.0 MB |
| lib/dsp/fft.ts plan cache: the 307 200-point real plan and its 153 600-point inner plan (Welch) | 4.8 MB | 4.8 MB |
| lib/dsp/fft.ts plan cache: the 307 200-point **complex** plan, used only by the off-grid window response | 4.6 MB | 0 |
| lib/dsp/metrics.ts `responseCache`: the tone's off-grid and on-grid responses, re and im of 307 200 doubles each | 9.8 MB | 0 |
| Windows (Kaiser β 30 for the probe, Auto's pick), each one buffer shared by lib/dsp/windows.ts, lib/fft/dsp/spectrum.ts and the stage cache | 4.9 MB | 4.9 MB |
| Stage cache: D46's probe spectrum (power, freqs) and the result's freqs; the result's power (shared with the panel's result) | 4.9 MB | 4.9 MB |
| F1's whole-record tone estimate (D47) | 1 kB | 1 kB |
| Smaller objects (code, plans and arrays under 256 kB) over m0 | about 1.6 MB | about 1.3 MB |
| **Worker** | **+110.6 MB** | **+95.9 MB** |
| Page: the result's power, the plot trace's values, the spectrum's dBV (3 × 1.23 MB), code | +5.3 MB | +5.2 MB |
| **B-MEM** | **+115.9 MB** | **+101.0 MB** |

No file bytes are held in the worker or on the page after the read (the recent file is a Blob in IndexedDB).

**Cause.** The stage cache is bounded at 24 MB for B-MEM's 25 MB, but two caches of lib/dsp sat beside it with no
such bound: the window responses (the last two kept, whatever their size: 9.8 MB for a 307 200-point segment,
33.5 MB at 2^20) and the complex FFT plans (up to 160 MB; the off-grid response's plan is 4.6 MB at 307 200 and 16 MB
at 2^20). The tone this record's analysis measures is off the bin grid, so each analysis makes a pair of responses and
that plan. Which change since CP2 added the 16 MB was not bisected (no other commit may be checked out in this
worktree). The two lib/dsp caches are 14.4 MB of it, and the stage cache's probe spectrum (D46, after CP2) is another
2.5 MB.

## The fix

- lib/dsp/fft.ts `fftPlanOnce(n)`: the kept plan when there is one, else for a smooth n the same tables
  (`buildSmooth`) made for that call and not kept. `windowResponse` uses it for the off-grid transform, so its plan is
  no longer held. The plotter's harmonics.ts still builds `fftPlan(N)` in a step of its own, which keeps it, and the
  response then finds it. `fftPlanKept(n)` is for the tests.
- lib/dsp/metrics.ts: `RESPONSE_KEEP_BYTES` = 4 MiB (a 2^17-point window's pair, the examples' size). A response
  over it is not kept, and the older one goes when the two pass it. `keptResponseBytes()` is for the tests.
- Values: the tables are built by the same code, and each response is computed in the same way, so every number is
  the same. The FFT check's output is identical row for row with HEAD's lib/dsp: the same 788 rows sorted, with only
  the timing columns different.
- Tests (lib/dsp/metrics.test.ts, "what a measurement leaves held"): a 307 200-point Kaiser pair leaves at most
  RESPONSE_KEEP_BYTES and no complex plan, and is made again with the same values (this fails before the fix: 4.9 MB
  kept and the plan held). The off-grid response is bit-equal with the kept plan and with the plan made once. A
  4096-point pair is still kept and found.

## Speed, the cost of making them again (quiet machine, CPU 0–8 % before each)

- **B-SETTING** (Hann → Blackman–Harris, 2^20 DFT; the window changes, so the responses were made anew before too):
  the 2^20 complex plan is now made again each time (about 25 ms). After the plan step: median 198 ms (154–241, 5 runs).
  After both steps: median 213 ms (p95 214 ms, 5 runs, worker 195 ms). F1 had 165–186 ms. The limit is ≤ 230 ms.
- **T2's band change** (`npm run bench -- --task=T2 --runs=3`): band f2 0.13 s (F1 0.11–0.12; limit ≤ 0.15 s),
  band f1 0.21 s (CP3 0.17), page work 1.54 s (F1 1.55 s; numpy 1.60 s), 4 of 4 right. The band keeps the window, so
  its two responses (one off-grid transform, one real one) are now made again.
- **B-OPEN-WAV** median 1.18 s (1.5 s budget), PASS.

## Checks

- `npm run perf -- --budget=B-SETTING,B-MEM,B-OPEN-WAV --runs=5`: B-MEM PASS, +101 MB in 5 of 5 runs (window +5,
  worker +96). B-SETTING PASS (213 ms). B-OPEN-WAV PASS (1.18 s).
- FFT `npm run check`: PASS 788, FAIL 0, XFAIL 0, NOTE 32. npm test: 1242 of 1242 (3 new).
- `npm run ui -- --area=waits,files,start,compare`: PASS 82, FAIL 0, NOTE 2.
- The whole `npm run ui` (quiet machine): PASS 716, FAIL 1, NOTE 11 (728 rows, 1178 s). The FAIL was area `auto`'s
  palette row ("Keep the window: …" listed while Auto, keeping the window as the chip does). It is a page check with no
  memory or numbers in it, and area `auto` alone passed 4 of 4 (43 PASS, 0 FAIL each), so it is an intermittent
  failure in the whole run. (An earlier whole run was cut short when this step stopped its own server too early, and
  is not counted.)
- `npm run verify`: typecheck and npm test (1242 of 1242) pass, and build:export makes the static export (68 routes).
  check:repo has one issue, which comes before this step: docs/fft/coordinator.md is 41 578 B against the 40 KiB file
  budget (unchanged from HEAD a10262ac; it is the coordinator's file, outside F2's scope).

## Method (scratch probe, kept here)

The probe is a Node script run from scripts/harness/fft (it imports `launchBrowser`, `startExample`, `idle` and
`ROUTE` from ui-lib.mjs, `PERF_INIT`, `memoryNow`, `settledAfter`, `now` and `startIsolatedProxy` from perf-lib.mjs,
and `perfFixtures`), against `next start` on 3029 through the COOP/COEP proxy on 3031. It:

1. opens /fft/main in headless Edge (`--enable-precise-memory-info --enable-blink-features=ForceEagerMeasureMemory`),
   clicks the example, and takes m0 with `memoryNow`;
2. opens noise-white-10M.wav, sets Welch, N = 10 000 000 and K = 64 as perf.mjs's `noiseWelch` does, and takes m1
   along with `measureUserAgentSpecificMemory`'s breakdown;
3. on a page CDP session, sends `Target.setAutoAttach {autoAttach: true, flatten: false}`. For each attached worker it
   runs `HeapProfiler.enable`, `collectGarbage` and `takeHeapSnapshot` through `Target.sendMessageToTarget`, and
   collects the chunks from `Target.receivedMessageFromTarget`. The page is snapshotted on its own session;
4. parses the snapshot (node and edge fields from its meta), builds the reverse edges without weak ones, and lists
   every node of 256 kB or more (in practice `JSArrayBufferData` backing stores). For each it gives a chain of up to
   nine retainers that prefers non-system holders, and every typed-array view of its ArrayBuffer with that view's
   holders, so a buffer shared by several caches is counted once and named by all of them.

The worker's snapshot total matched UASM's worker figure (115.7 MB both), so garbage was not counted.
