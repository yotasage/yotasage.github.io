# Plotter: module map: Send to FFT (O1b, O1d-1, O1d-2, O1e, O3c)

Part of the page module map ([modules-page.md](modules-page.md)); the lib side of Send to FFT (O1 items 5–7), kept
here because [modules.md](modules.md) is close to 40 kB. Notes in [notes-O1.md](notes-O1.md) (O1d-1, O1d-2, O1e) and [notes-O1-abc.md](notes-O1-abc.md) (O1b).

- [lib/waveforms/handoff.ts](../../lib/waveforms/handoff.ts) (shared with the FFT tool): the payload (version 2:
  `samples` a Float32Array or Float64Array, `sampleRateHz`, `reduction` none | decimated ×k | resampled (+ ×k),
  `filled` gaps held at the last value), `MAX_HANDOFF_SAMPLES` (the 1.5 GiB byte budget ÷ 8 = 201 326 592),
  `secondsPerXUnit`, `HandoffSource` and `fftHandoffSteps` (sliced: every sample of the range copied at its stored
  precision in steps of 2^18, an uneven axis resampled to as many evenly spaced points or to `resampleRate` per X unit
  (`resampledCount`, O1d-2), then `reduceTo` by decimation),
  `buildFftHandoff` (the same run to the end, for tests and the harness). O1e: version 3 (`HANDOFF_VERSION`, version 2
  still read) adds `more` (further columns, each its own buffer), `names`, `pair`, `mapped`, `filtered`, `replace`;
  `MAX_HANDOFF_COLUMNS` 8 (handoffBase.ts). `HandoffSource.others` (`HandoffColumn`: values, span, `start`/`step` of a
  uniform axis, transform, label) and `pair`; `handoffLayout(src)` (no copy, also the core's plan): the X range every
  trace covers, the first trace's samples in it and per further trace `ColumnLayout` (exact: same step within 1e-6 of
  a sample over the grid and a whole-sample offset within 1e-4, copied from `q`; else mapped from `lo..hi` by linear
  interpolation, with Kaiser `taps` at 0.8 × the grid's Nyquist when its rate is higher, evaluated only where read);
  `reduceTo` decimates every column alike; the budget counts every column.
- [lib/waveforms/diffPair.ts](../../lib/waveforms/diffPair.ts) (O1e): `polarityOf`, `pairByPolarity` (the FFT tool's
  `detectDifferentialPair` rule), `guessDiffPair(names)` (by polarity, else consecutive channel numbers, else the
  first two), for the Advanced dialog without the FFT tool's parsers.
- [lib/waveforms/decimate.ts](../../lib/waveforms/decimate.ts): decimation with an anti-alias filter. `decimationPlan(n,
  reduceTo)` (the smallest 7-smooth factor k ≥ n / reduceTo, stages largest first and the smallest last),
  `kaiserLowpass` (windowed sinc, Kaiser, 66 dB, odd length, taps sum to 1), `stageFilter` (passband 0.8 × the new
  Nyquist; an earlier stage stops from its output rate − the new Nyquist, the last from the new Nyquist),
  `decimateSteps` (folded symmetric FIR, ends held, ≤ 1.5 M multiply-adds per slice), `decimate`, `chainResponseDb`.
- [lib/waveforms/handoffWhy.ts](../../lib/waveforms/handoffWhy.ts) (BL766): the 13 reasons a send can fail (`HANDOFF_WHY`), each a code with its values beside the English sentence; fftSender.ts words them from `plotter.send.why.<code>` (plotterSend.ts).
- [lib/plotter/sendRuns.ts](../../lib/plotter/sendRuns.ts) (BL758): of a family one run is sent: `sendRunOf` (chosen, else the run measured), `sendName` ("V(out) (r=1k)"), `sendRunsAgree`; the core cuts it in exportJobs.ts `sentTraces`.
- [lib/plotter/sendFft.ts](../../lib/plotter/sendFft.ts): `SendRange` (`view` | `all` | `ab` | `typed`, fftChannel's
  `HandoffRange`), `SendPlan` (`inRange`, `sent`, `rate` per X unit, `avgRate`, `from`, `to`, `resampled`,
  `reduction`, `bytes`), `planFromSpan(count, x0, x1, uniform, reduceTo, resampleRate, f32)` (what `fftHandoffSteps`
  makes: every sample, an uneven axis on `resampledCount` points, then the decimation plan's count; rate (points − 1)
  / span / k), `secondsPerUnit`, `rateText`, `countText`, `sendSummaryParams`; O1d-2's dialog: `SendChoice` (range,
  typed from/to, reduce and N, rate as typed), `DEFAULT_SEND_CHOICE`, `checkSendChoice(choice, {view, cursors, xUnit},
  quick)` → `CheckedSend` (span, kind, `reduceTo` 16 … `MAX_HANDOFF_SAMPLES`, `resampleRate` per X unit, i18n error
  keys; Quick keeps the range only and falls back to the view), `parseCount`, `parseRate` (S/s, SI prefixes), the
  session's `SEND_CHOICE_KEY` = `ys.plotter.sendFft.v1` (JSON; O1b's bare range still read) with `loadSendChoice`
  (every field checked, long or odd values dropped) and `saveSendChoice`.
- [lib/plotter/worker/exportJobs.ts](../../lib/plotter/worker/exportJobs.ts): `sendSpan(tr, range)` (the range's
  `i0..i1` by binary search on a sorted axis), `sendPlanOf(tr, range, reduceTo, resampleRate)` (no copy; the data core's
  analysis kind `sendPlan`, its key's `params.send` = `{ reduceTo, rate }` checked in checkRequest.ts and part of
  `keyString`), `fftHandoffJob(tr, range, xUnit, reduceTo, resampleRate, others, pair)` (O1e: `handoffSource` builds the columns;
  `params.send.others` and the request's `others`/`pair` are checked in checkRequest.ts, every buffer transferred); the request `fftHandoff` carries `reduceTo`
  (null, or 16 … `MAX_HANDOFF_SAMPLES`) and `resampleRate` (null or > 0) and the
  reply moves the samples' buffer to the page (transfer, no copy).
- [lib/waveforms/fftChannel.ts](../../lib/waveforms/fftChannel.ts) (shared with the FFT tool): `FFT_CHANNEL` =
  `ys-fft-handoff`, `FFT_TARGET` = `ys-fft`, `fftUrl(id)` (`/fft/main?handoff=<id>`, or `=1`: hello only),
  `PING_MS` 150, `ACK_MS` 1500 + 1 ms per 50 kB of samples, `PENDING_MS` 60 s; messages
  `ping`/`pong`/`hello`/`data`/`ack` (`checkChannelMsg`; O1e: `data` goes on the receiving tab's own channel
  `dataChannel(tab)` by `postData`, so no other thread undoes its clone), `checkHandoffPayload` (security.md M3,
  structural, no copy; O1e: columns, names, shared buffers, `scanColumnsSteps`)
  → `CheckedHandoff`, `scanHandoffSteps` (every sample finite, Float32 → Float64, min and max, slices of 2^20),
  `checkHandoffFull`; `FftSender` (the plotter's half: `probe()`, `send(payload, probe)` → `tab` | `opened` |
  `blocked`: an open tab gets the payload over the channel and acks on receipt, else `store` (IndexedDB) and the
  named tab opens with the id; without a store the send waits for the tab's `hello`), `listenFftHandoff(onPayload,
  { hello, seen })` (the FFT tool's half).
- [lib/waveforms/handoffRelay.ts](../../lib/waveforms/handoffRelay.ts): the relay worker that clones the payload for
  the channel and IndexedDB off the plotter page's main thread (≈ 100 ms for 10 M samples): `Carrier` (in
  fftChannel.ts: `hold` (the buffer transferred), `post`, `store`, `pend`, `drop`), `RelayCore` (the worker's logic:
  posts, stores, answers `hello` for a pending send, drops on `ack`), `relayCarrier(port)` (the page's half);
  `handoffRelay.worker.ts` its entry, `relaySpawn.ts` `spawnRelay()` (null without workers: `FftSender` then moves the
  payload itself).
- [lib/waveforms/handoffStore.ts](../../lib/waveforms/handoffStore.ts): IndexedDB `ys_fft_handoff_v1`, store `sends`
  (key `id`, index `until`): `putHandoff(id, payload)`, `takeHandoff(id)` (read and delete in one transaction), both
  sweeping expired records by the index; `HANDOFF_TTL_MS` 60 s.
- **The FFT tool's side** (its receiving end in `lib/fft/data/handoff.ts`, `FftTool.tsx`, `lib/fft/worker/`, the Coherent setup panel, the window view of FW1/FW2, its waits and words): moved to the FFT plan's module map, [../fft/modules.md](../fft/modules.md) (S0, 2026-12-07).
- O3c, every wait of a send and of the FFT tool shown ([notes-O3.md](notes-O3.md) O3c): `fftHandoffSteps(src, report)`
  (handoff.ts) ticks its work (`Tally`: `W_COPY` 3 per sample copied, `W_INTERP` 6 per grid point, a mapped column's
  taps, the decimation's folded multiply-adds from decimate.ts `decimationWork` and `decimateSteps`' `tick`), which
  exportJobs.ts passes to `reportProgress`; `PlotHostLink.fftHandoff(…, samples)` is the cancellable wait `sendFft`
  (`withWait`); useSendFft.ts keeps the Advanced dialog open while it is prepared (`sending`, `sendCancelled`, the
  toast `plotter.send.cancelled`); fftSender.ts `deliver` adds `sendFftTab` until the open tab's ack, else
  `sendFftOpen` until `FftSender.taken()` (fftChannel.ts: the ack of the send id the new tab posts with `ackTaken`
  after taking it from IndexedDB, in dspWorker.ts or on the page; `TAKEN_MS` 30 s; `close` ends open waits).
- [lib/ui/i18n/plotterSend.ts](../../lib/ui/i18n/plotterSend.ts): `plotter.send.*`, EN and NB together, registered
  as plotterFit.ts; the FFT tool's `fft.received*` are in [fft.ts](../../lib/ui/i18n/fft.ts).
- Tests (O1e): [handoffMulti.test.ts](../../lib/waveforms/handoffMulti.test.ts) (4: hostile multi-column payloads,
  the common grid exact and mapped with the filter, the pair guess, the FFT dataset and `keepReceived`).
- Tests: [sendFft.test.ts](../../lib/plotter/sendFft.test.ts) (5: `sendPlan` equals the payload on uniform, sampled,
  offset, 200 000-sample Float32 and reduced traces, gaps; words, the FFT note, EN/NB parity; O1d-2: `sendPlan` with
  `params.send` (reduced, resampled at a rate, both) equal to the payload and the core's checks of both messages; the
  dialog's checks (typed ranges, A–B, reduce bounds, rates); the session choices from hostile sessionStorage), [fftChannel.test.ts](../../lib/waveforms/fftChannel.test.ts) (6: hostile payloads and buffers, the sliced
  scan, sender and listener on a fake bus: open tab with 200 000 Float32 samples, stored send and named tab with its
  id, hello without a store, a tab that never acks, blocked, no channel; 6th: the same paths through `RelayCore`), [decimate.test.ts](../../lib/waveforms/decimate.test.ts)
  (4: plans, identity and DC, passband ≤ 0.1 dB and alias ≤ −60 dB at ×10, ×64, ×200, slices).
