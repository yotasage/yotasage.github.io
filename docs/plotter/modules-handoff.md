# Plotter: module map: Send to FFT (O1b)

Part of the page module map ([modules-page.md](modules-page.md)); the lib side of Send to FFT (O1 items 5–6), kept
here because [modules.md](modules.md) is close to 40 kB. Notes in [notes-O1.md](notes-O1.md) (O1b).

- [lib/plotter/sendFft.ts](../../lib/plotter/sendFft.ts) (4.4 kB): `SendRange` (`view` | `all`), `SendPlan`
  (`inRange`, `sent`, `rate` per X unit, `from`, `to`, `resampled`), `planFromSpan(count, x0, x1, uniform)` (what
  `buildFftHandoff` makes: ≤ 65 536 samples, rate (sent − 1) / span), `secondsPerUnit`, `rateText` (S/s on a time axis,
  else S/<unit>), `countText` (thin-space groups), `sendSummaryParams`, `needsSendChoice(visibleAnalog, zoomed)`, the
  session's range `SEND_RANGE_KEY` = `ys.plotter.sendFft.v1` with `loadSendRange`/`saveSendRange`.
- [lib/plotter/worker/exportJobs.ts](../../lib/plotter/worker/exportJobs.ts): `sendSpan(tr, range)` (the range's
  `i0..i1` by binary search on a sorted axis, shared with `fftHandoffJob`) and `sendPlanOf` (no copy), the data core's
  analysis kind `sendPlan` (protocol.ts `ANALYSIS_KINDS`, analysis.ts).
- [lib/waveforms/fftChannel.ts](../../lib/waveforms/fftChannel.ts) (13.9 kB, shared with the FFT tool):
  `FFT_CHANNEL` = `ys-fft-handoff`, `FFT_TARGET` = `ys-fft`, `FFT_URL`, `PING_MS` 150, `ACK_MS` 1500, `PENDING_MS` 60 s;
  messages `ping`/`pong`/`hello`/`data`/`ack` (`checkChannelMsg`), `checkHandoffPayload` (security.md M3) →
  `CheckedHandoff` with `HandoffInfo` (trace, range, from, to, xUnit, inRange); `FftSender` (the plotter's half:
  `probe()`, `send(payload, probe)` → `tab` | `opened` | `blocked`, answers `hello` with the pending send, focuses only
  a tab it opened), `listenFftHandoff(onPayload, { hello, seen })` (the FFT tool's half), `consumeCheckedHandoff`.
- [lib/fft/data/handoff.ts](../../lib/fft/data/handoff.ts) (3.0 kB): `datasetFromHandoff` (the FFT tool's
  dataset `handoff-<sendId>`, "(from Plotter)"), `handoffNote` (the `fft.received` note's words), `siText` (4 digits with an SI prefix, as the plotter writes them), `sessionStore`.
- [lib/ui/i18n/plotterSend.ts](../../lib/ui/i18n/plotterSend.ts) (3.6 kB): `plotter.send.*`, EN and NB
  together, registered as plotterFit.ts; the FFT tool's `fft.received*` are in [fft.ts](../../lib/ui/i18n/fft.ts).
- Tests: [sendFft.test.ts](../../lib/plotter/sendFft.test.ts) (3 tests: `sendPlan` equals the payload `fftHandoffJob`
  builds on uniform, sampled, offset and capped traces; words, the FFT note, EN/NB parity; popover rule and session range) and
  [fftChannel.test.ts](../../lib/waveforms/fftChannel.test.ts) (5 tests: hostile payloads and messages, storage read
  once, sender and listener on a fake bus: open tab, new named tab, hello answered once, a tab that never acks,
  blocked, no channel).
