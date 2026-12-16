# FFT tool: notes from S1c (`npm run perf` and today's baseline)

S1 is split into S1a ([notes-S1a.md](notes-S1a.md), `npm run check`), S1b ([notes-S1b.md](notes-S1b.md), `npm run ui`)
and S1c (this step). Files in [modules-harness.md](modules-harness.md); budgets in [performance.md](performance.md) §1.
No product code changed. Commit on `fft`.

## 1. What was built

- `scripts/harness/fft/perf.mjs`: `npm run perf [base URL] [-- --budget=B-SETTING,HOVER] [--runs=5]`. Without a base URL
  it builds and serves on 3029 with `ui-lib`'s `startSite`; memory goes through a COOP/COEP proxy on 3031. Every budget
  of §1 has a row; each measured row runs 5 times, each run in a fresh Edge; the table gives the median and p95 over
  the runs of the judged value, max/min of the runs, and PASS / OVER / XFAIL [finding] / XPASS / SKIP [reason] / FAIL.
  Exit 1 only on FAIL (a measurement that broke): OVER is today's baseline until a step makes a budget its gate.
- `perf-lib.mjs`: the plotter's generic measuring helpers copied (long tasks, traced frames, the proxy, memory after a
  forced GC, first-load JS, time limits), plus the FFT parts: the shell's data-* changes recorded with the next frame
  (`__sh`, so a setting or a file is timed to its painted result without polling), `mainThreadBusy` and `driveHover`
  (a `mousemove` per frame: the FFT plot listens to mouse, not pointer, events).
- `fixtures/perf.mjs` and `npm run fixtures -- --perf`: `noise-white-10M.wav` (40 MB), `perf-noise-white.csv` (its
  samples as `time,v` rows to 101 MB, 4.75 M rows: 10 M rows would be 210 MB), `perf-tone-coh-16-1M.wav` (2^20 coherent
  tone, 16 bit), `perf-cmp-1..4.wav`, `tone-coh-16.wav`. All in the FFT harness's own `fixtures/out/`; about 2 s.

How each budget is measured: a setting is one `change`/`input` event dispatched in the page, timed to the frame after
the shell's settled result; a file from `setInputFiles` to the frame after the shell shows its sample count; B-START from
navigation start to the frame after the example's first settled analysis (local server, cold cache), long tasks to 1 s
later; B-MEM is the increase of `measureUserAgentSpecificMemory` (window + worker) from before opening to after Welch;
B-JS fetches every `/_next/static/**.js` the route's HTML names and gzips at level 9 (as `scripts/harness/site/`);
B-EXPORT clicks SVG and Vector PDF and times click to download, with the main thread's busy time from a trace.

## 2. Baseline

Machine: the workstation, AMD Ryzen 9 7950X (32 threads), Windows 11, Node 26.12.1. Browser: Edge 158.0.4370.61
headless, 1440×900 (B-PHONE 390×844, DPR 3, mobile, 4× CPU). Build: Next.js 16.4.6 `next build` + `next start -p 3029`
on commit bc0fb3e (S1b; no product change since). Two full runs of 5: A against a running server, B the end-to-end
`npm run perf` with its own build. Values are medians of 5 (A / B).

| Budget | Measured today (A / B) | Budget | Status |
|---|---|---|---|
| B-TYPE | not measured: an analysis per keystroke | 0 analyses while typing | XFAIL [P29] |
| B-SETTING | 312 / 334 ms (worker 263 / 292 ms), no long task | ≤ 250 ms | OVER |
| B-WELCH | 1.17 / 1.43 s (worker 1.14 / 1.40 s); share at 171–179 ms; time left never | ≤ 1.5 s, share and time left | OVER (time left) |
| B-CANCEL | no cancellation | old work stops ≤ 50 ms | XFAIL [E34] |
| B-LONG | max task 115 / 139 ms, 2 long tasks (opening the 10 M WAV; the PDF export) | none over 50 ms | OVER |
| B-PAN | no pan or zoom | p95 ≤ 8 ms | XFAIL [P8] |
| B-HOVER | p95 2.2 / 2.1 ms a frame (p50 1.5 / 1.4) | p95 ≤ 4 ms | PASS |
| B-OPEN-CSV | 2.36 / 2.99 s to the spectrum (= fully read); one task of 1.66 / 2.17 s | ≤ 3 s / ≤ 8 s, no task > 50 ms | OVER (task) |
| B-OPEN-WAV | 1.37 / 1.56 s, of which the default Welch 1.16 / 1.33 s; task 116 / 146 ms | ≤ 1.5 s | PASS / OVER |
| B-RECEIVE | — | no task > 50 ms | SKIP (plotter's harness, O1e) |
| B-MEM | +171 MB (window +89, worker +82) | ≤ 80 + 25 MB | OVER |
| B-START | 339 / 362 ms to the settled example; one task of 60 / 63 ms | ≤ 1.0 s, no task > 50 ms | OVER (task) |
| B-JS | **335.3 kB** gzip (1078 kB raw, 16 scripts) | **≤ 251.5 kB** after P2 | XFAIL [P2] |
| B-PHONE | hover (no pan): p95 7.9 / 9.1 ms a frame | p95 ≤ 16 ms (pan) | PASS (hover) |
| B-EXPORT | SVG 61 / 56 ms (main thread 30 ms); PDF 120 / 129 ms (main thread 82 / 91 ms, task 63 / 54 ms) | ≤ 1 s, off the main thread | OVER (task) |
| B-COMPARE | one task of 448 / 511 ms opening Compare with four 2^20 tones and the example | no task > 50 ms | XFAIL [P32] |

Totals: A PASS 3, OVER 7, XFAIL 5, SKIP 1, FAIL 0 (184 s); B PASS 2, OVER 8, XFAIL 5, SKIP 1, FAIL 0 (208 s + a
10 s build). `next-env.d.ts` unchanged.

**Stability.** Within a run, max/min of the 5 values is at most 1.33 (B-OPEN-CSV, B-LONG, B-SETTING, B-EXPORT,
B-COMPARE; the 4th and 5th of A's runs were slower). Between A and B the medians agree within 20 % except B-WELCH
(+22 %), B-LONG (+21 %) and B-OPEN-CSV (+27 %): run B was slower everywhere, also in the worker's own times (Welch
1.14 → 1.40 s), so the workstation was busier (another session works on it); not the harness. B-OPEN-WAV sits on its
budget (1.37 / 1.56 s) and flips between PASS and OVER: judge it with the interleaved A/B timing of agent-workflow.md.

## 3. Is each budget realistic? (for the coordinator)

| Budget | Verdict | Proposal |
|---|---|---|
| B-TYPE, B-CANCEL, B-PAN, B-COMPARE | realistic once the feature exists (A4, P1, U2, P1) | keep |
| B-SETTING ≤ 250 ms | realistic: 85 % of today is the worker (2^20 DFT, metrics, five unit arrays cloned back); P1's one transferred array and A1's cached window and plan | keep |
| B-WELCH ≤ 1.5 s | the time holds today; "time left from 150 ms on" contradicts the site's own rule (`lib/waits/timeLeft.ts` `ESTIMATE_AFTER_MS = 1000`, shared with the plotter): an estimate needs a second of rate | **move**: "share shown from 150 ms on; time left once the wait passes 1 s"; today that is PASS. Segments of 156 250 are Bluestein (A1) |
| B-LONG none over 50 ms | realistic: two causes (the WAV's 116–146 ms task on open, the PDF export's 54–63 ms) | keep |
| B-HOVER p95 ≤ 4 ms | holds with room (2.2 ms); U2b's overlay outside React should keep it | keep (could tighten to 3 ms after U2b) |
| B-OPEN-CSV | ≤ 3 s holds or nearly; the 1.7–2.2 s parse task on the main thread is the fix (reader in the worker) | keep; "first spectrum" and "fully read" are one time today |
| B-OPEN-WAV ≤ 1.5 s | on the line: 85 % is the default Welch over 10 M after opening; A1 makes it short | keep |
| B-MEM ≤ 105 MB | realistic with D13 (the page's copy of the record is the 89 MB) | keep; judged as the increase from before opening |
| B-START ≤ 1.0 s | the time holds (0.34–0.36 s on a local server); only one 54–64 ms task over | keep; S0's 1.1–1.3 s were timed from the harness's `goto` |
| B-JS | baseline **335.3 kB** gzip | target **≤ 251.5 kB** (`JS_BASELINE_KB` in perf.mjs) |
| B-PHONE p95 ≤ 16 ms | measured as hover until pan exists: 7.9–9.1 ms | keep |
| B-EXPORT ≤ 1 s off the main thread | the time holds (≤ 0.13 s); "off the main thread" is judged as no task over 50 ms; there is no 1600 px setting (SVG 768×576) | **move** the wording to "≤ 1 s; no main-thread task over 50 ms; at 1600 px once U2 has the setting" |
| B-RECEIVE | covered by the plotter's `npm run perf` (needs `gen-10M-4ch`) | keep as SKIP here |

## 4. Surprising

- A 100 MB CSV of 10 M samples does not fit: `time,v` rows are 21 bytes, so the fixture holds the first 4.75 M samples.
- `__sh` must observe `childList` too: the shell is rendered by the server with `data-analysing="0"`, so a settled
  result is the first `0` after a `1`.
- The CSV's one main-thread task (up to 2.2 s) is the largest in the tool; P14-style hover costs are small.
