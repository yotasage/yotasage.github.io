# Plotter: module map: Send to FFT (O1b, O1d-1)

Part of the page module map ([modules-page.md](modules-page.md)); the lib side of Send to FFT (O1 items 5–7), kept
here because [modules.md](modules.md) is close to 40 kB. Notes in [notes-O1.md](notes-O1.md) (O1b, O1d-1).

- [lib/waveforms/handoff.ts](../../lib/waveforms/handoff.ts) (shared with the FFT tool): the payload (version 2:
  `samples` a Float32Array or Float64Array, `sampleRateHz`, `reduction` none | decimated ×k | resampled (+ ×k),
  `filled` gaps held at the last value), `MAX_HANDOFF_SAMPLES` (the 1.5 GiB byte budget ÷ 8 = 201 326 592),
  `secondsPerXUnit`, `HandoffSource` and `fftHandoffSteps` (sliced: every sample of the range copied at its stored
  precision in steps of 2^18, an uneven axis resampled to as many evenly spaced points, then `reduceTo` by decimation),
  `buildFftHandoff` (the same run to the end, for tests and the harness).
- [lib/waveforms/decimate.ts](../../lib/waveforms/decimate.ts): decimation with an anti-alias filter. `decimationPlan(n,
  reduceTo)` (the smallest 7-smooth factor k ≥ n / reduceTo, stages largest first and the smallest last),
  `kaiserLowpass` (windowed sinc, Kaiser, 66 dB, odd length, taps sum to 1), `stageFilter` (passband 0.8 × the new
  Nyquist; an earlier stage stops from its output rate − the new Nyquist, the last from the new Nyquist),
  `decimateSteps` (folded symmetric FIR, ends held, ≤ 1.5 M multiply-adds per slice), `decimate`, `chainResponseDb`.
- [lib/plotter/sendFft.ts](../../lib/plotter/sendFft.ts): `SendRange` (`view` | `all`), `SendPlan` (`inRange`,
  `sent`, `rate` per X unit, `from`, `to`, `resampled`, `reduction`), `planFromSpan(count, x0, x1, uniform, reduceTo)`
  (what `fftHandoffSteps` makes: every sample, or the decimation plan's count; rate (count − 1) / span / k),
  `secondsPerUnit`, `rateText` (S/s on a time axis, else S/<unit>), `countText` (thin-space groups),
  `sendSummaryParams`, `needsSendChoice(visibleAnalog, zoomed)`, the session's range `SEND_RANGE_KEY` =
  `ys.plotter.sendFft.v1` with `loadSendRange`/`saveSendRange`.
- [lib/plotter/worker/exportJobs.ts](../../lib/plotter/worker/exportJobs.ts): `sendSpan(tr, range)` (the range's
  `i0..i1` by binary search on a sorted axis), `sendPlanOf(tr, range, reduceTo)` (no copy; the data core's analysis
  kind `sendPlan`, protocol.ts `ANALYSIS_KINDS`, analysis.ts, without `reduceTo` until O1d-2), `fftHandoffJob(tr,
  range, xUnit, reduceTo)`; the request `fftHandoff` carries `reduceTo` (null, or 16 … `MAX_HANDOFF_SAMPLES`) and the
  reply moves the samples' buffer to the page (transfer, no copy).
- [lib/waveforms/fftChannel.ts](../../lib/waveforms/fftChannel.ts) (shared with the FFT tool): `FFT_CHANNEL` =
  `ys-fft-handoff`, `FFT_TARGET` = `ys-fft`, `fftUrl(id)` (`/fft/main?handoff=<id>`, or `=1`: hello only),
  `PING_MS` 150, `ACK_MS` 1500 + 1 ms per 50 kB of samples, `PENDING_MS` 60 s; messages
  `ping`/`pong`/`hello`/`data`/`ack` (`checkChannelMsg`), `checkHandoffPayload` (security.md M3, structural, no copy)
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
- [lib/fft/data/handoff.ts](../../lib/fft/data/handoff.ts): `datasetFromHandoff(p, scan)` (the FFT tool's dataset
  `handoff-<sendId>`, "(from Plotter)", one column and no time column), `handoffNote` (the `fft.received` note: kind
  none | decimated | resampled | resampledDecimated, its parameters, the filled gaps), `siText`, `pause`.
- The FFT tool's side of long records: [components/Fft/FftTool.tsx](../../components/Fft/FftTool.tsx) (takes the
  URL's id from IndexedDB, then the channel; scans in slices with `fft-reading` meanwhile; `defaultSetupFor`: records
  over 65 536 samples are averaged (Welch, 50 % overlap, 2–64 segments of about 65 536) over every sample; the shell's
  `data-*` give the harness the analysis shown), [lib/fft/worker/client.ts](../../lib/fft/worker/client.ts) and
  `dspWorker.ts` (each dataset posted once and named by key after, the last 3 held), `lib/fft/metrics/analyze.ts`
  (`MAX_FFT_N` = 2^20 for one FFT, Welch over any length; no Hann probe unless the estimator is the DFT; times i / fs
  without an array), `lib/fft/dsp/spectrum.ts` (Welch segments over 65 536 rounded down to a power of two),
  `lib/fft/data/parsers.ts` (`MAX_ROWS` = the byte budget ÷ 8, `maxRowsFor(columns)`), `lib/fft/state/settings.ts`.
- [lib/ui/i18n/plotterSend.ts](../../lib/ui/i18n/plotterSend.ts): `plotter.send.*`, EN and NB together, registered
  as plotterFit.ts; the FFT tool's `fft.received*` are in [fft.ts](../../lib/ui/i18n/fft.ts).
- Tests: [sendFft.test.ts](../../lib/plotter/sendFft.test.ts) (3: `sendPlan` equals the payload on uniform, sampled,
  offset, 200 000-sample Float32 and reduced traces, gaps; words, the FFT note, EN/NB parity; popover rule and session
  range), [fftChannel.test.ts](../../lib/waveforms/fftChannel.test.ts) (6: hostile payloads and buffers, the sliced
  scan, sender and listener on a fake bus: open tab with 200 000 Float32 samples, stored send and named tab with its
  id, hello without a store, a tab that never acks, blocked, no channel; 6th: the same paths through `RelayCore`), [decimate.test.ts](../../lib/waveforms/decimate.test.ts)
  (4: plans, identity and DC, passband ≤ 0.1 dB and alias ≤ −60 dB at ×10, ×64, ×200, slices).
