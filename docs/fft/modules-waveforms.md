# FFT tool: module map, Send to FFT and the old checks

Part of [modules.md](modules.md), split out in U7h-2 when that file passed 40 kB: the FFT side of `lib/waveforms/` (shared with the plotter) and the FFT's checks in the plotter's harness.

## lib/waveforms/ — the FFT side of Send to FFT (shared with the plotter)

A change here runs the plotter's checks too. The plotter's side (sendFft.ts, exportJobs.ts, handoffRelay.ts,
decimate.ts, fftSender wiring) is in [../plotter/modules-handoff.md](../plotter/modules-handoff.md).

- [handoff.ts](../../lib/waveforms/handoff.ts) (18.1): the payload (version 3, `HANDOFF_VERSION`;
  `MAX_HANDOFF_COLUMNS`, `MAX_HANDOFF_SAMPLES` = 201 326 592, `MIN_HANDOFF_SAMPLES`, `secondsPerXUnit`; types
  `FftHandoffPayload`, `FftHandoffBuild`, `FftHandoffResult`, `HandoffReduction`, `HandoffSamples`),
  `HandoffColumn`, `HandoffSource`, `resampledCount`, `ColumnLayout`, `HandoffLayout`, `handoffLayout`,
  `fftHandoffSteps(src, report)` (sliced copy, resample, decimate), `buildFftHandoff`.
- [fftChannel.ts](../../lib/waveforms/fftChannel.ts) (24.0): `FFT_CHANNEL` (`ys-fft-handoff`), `dataChannel`,
  `postData`, `FFT_TARGET` (`ys-fft`), `fftUrl(id)`, `PING_MS`, `ACK_MS`, `ACK_BYTES_PER_MS`, `PENDING_MS`,
  `TAKEN_MS`, `HandoffRange`, `HandoffInfo`, `WirePayload`, `CheckedHandoff`, `ChannelMsg`, `checkHandoffPayload`
  (hostile payloads refused), `SCAN_SLICE`, `scanHandoffSteps`, `ColumnScan`, `scanColumnsSteps`,
  `checkHandoffFull`, `checkChannelMsg`, `newId`, `ChannelLike`, `ChannelCtor`, `SendOutcome`, `Carrier`,
  `SenderEnv`, `FftSender` (the plotter's half), `ReceiverEnv`, `ackTaken(id)`, `listenFftHandoff(onPayload, { hello,
  seen })` (the FFT tool's half).
- [handoffStore.ts](../../lib/waveforms/handoffStore.ts) (3.6): IndexedDB `ys_fft_handoff_v1` (store `sends`, index
  `until`), `HANDOFF_TTL_MS` (60 s), `putHandoff`, `takeHandoff` (read and delete in one transaction).
- [diffPair.ts](../../lib/waveforms/diffPair.ts) (2.4): `polarityOf(name)`, `pairByPolarity`, `guessDiffPair` (P/N
  by name; the FFT tool's `detectDifferentialPair` and the send's pair guess).
- Tests: `handoffMulti.test.ts` (hostile multi-column payloads, the common grid, the pair guess, the FFT dataset and
  `keepReceived`), `fftChannel.test.ts`, `handoffProgress.test.ts` (the share by the work, in steps; by the clock in
  `handoffProgress.timing.test.ts`, `npm run test:timing`, T2), `decimate.test.ts`.

## Checks today (in the plotter's harness, `scripts/harness/plotter/`)

The FFT tool's own harness, `scripts/harness/fft/` (S1a: `npm run check`, the A-table), is mapped in
[modules-harness.md](modules-harness.md). The browser scripts below move or are mirrored there in S1b.

S0's decision for each (notes-S0.md §8): **move** = S1 makes it an area of `scripts/harness/fft/` and removes it
here; **stay** = the plotter's side of Send to FFT; **mirror** = stays, and the FFT harness gets its own area for the
FFT side.

- `ui-fft.mjs` (area `precision`): the plotter's precision setting and Send to FFT opening `/fft/main`. **Stay.**
- `ui-fftwindow.mjs` (standalone, FW2): the window view on a generated `.npy`. **Moved** in S1b (`scripts/harness/fft/ui-window.mjs`, area `window`).
- `ui-fftcoherent.mjs` (standalone, BL227): the Coherent setup panel on a generated square wave. **Moved** in S1b
  (`scripts/harness/fft/ui-coherent.mjs`, area `coherent`).
- `ui-sendfft.mjs`, `ui-sendfft-pair.mjs` (areas `sendfft`, `sendfftnb`): Quick and Advanced sends, pairs.
  **Stay; mirror** the receiving end (FFT area `receive`).
- `ui-waits3.mjs` (areas `waits3`, `waits3nb`): the send's waits (stay) and the FFT tool's own read and Welch waits
  (that part **moved** in S1b to `scripts/harness/fft/ui-waits.mjs`, area `waits`).
- `ui-realfiles.mjs`: the owner's C3/C4 pair opened in the FFT tool (`fftPair`). **Stay; mirror** (FFT area
  `realfiles`, D31).
