# O1: the owner's requests of 2026-12-07 (notes)

Run: Claude Code (Opus 5.5), workstation, 2026-12-07, worktree `wt-o1a` (from `plotter`), Edge 158 headless. O1b did items 5–6, O1c items 3–4.

O1a (Fit Y, rate), O1b (Send to FFT in a tab) and O1c (dataset info, drop zone): [notes-O1-abc.md](notes-O1-abc.md).

## O1d-1: Send to FFT sends every sample (item 7)

Run: Claude Code (Opus 5.5), workstation, 2026-12-07, worktree `wt-o1d`, Edge headless. Item 8 (quick and advanced
commands, the dialog, the context menu) is O1d-2.

**Done:** the 65 536 cap and its unfiltered interpolation are gone. The data core's `fftHandoff` job
(`fftHandoffSteps`, lib/waveforms/handoff.ts) copies every sample of the range at its stored precision (Float32 or
Float64, gaps held and counted), resamples an uneven axis to as many evenly spaced points, and with `reduceTo` (in the
request; no UI until O1d-2) decimates by the smallest 7-smooth factor with Kaiser windowed-sinc stages
(lib/waveforms/decimate.ts). The buffer is transferred to the page and on to a relay worker (handoffRelay.ts), which
posts it on the channel or stores it in IndexedDB `ys_fft_handoff_v1` under a random id for `/fft/main?handoff=<id>`
(read once, 60 s); sessionStorage is no longer used. The FFT tool checks the payload (version 2, typed arrays, up to
the 1.5 GiB budget ÷ 8 = 201 326 592 samples), scans it in 2^20 slices, keeps no time column, posts each dataset once to
its worker (key, last 3 held), averages records over 65 536 samples by Welch over all of them (segments over 65 536
rounded to a power of two, no Hann probe outside the DFT, one FFT capped at 2^20), and its file caps follow the budget.
The note says "all 10 000 000 samples at 100 MS/s", or decimated ×k / resampled from N.

**Numbers:** gen-10M-4ch (10 M samples, f64) sent whole: new tab opened 464 ms after the click, the note 721 ms, the
analysis (Welch, 75 segments of 262 144) 1 779 ms (worker 938 ms); to the tab already open: note 1 000 ms. Longest
task during the send: 0 ms over 50 on both pages (110 ms on the plotter before the relay: the 80 MB clone). Peak
1 000 000.63 Hz, −4.9485 dBV, identical to the WAV opened in the FFT tool. Core job (Node): every sample 32 ms in 40
slices ≤ 2.4 ms; reduced to 65 536 (×160 = 5·2⁵, 62 500 samples) 81 ms, slices ≤ 2.8 ms; to 1 M (×10) 153 ms, one GC
slice of 7.5 ms. Memory for 10 M f64: the plotter's 80 MB payload lives until delivered; the FFT tab keeps 80 MB plus
80 MB in its worker (and 160 MB of temporaries during an analysis). Decimation response at ×160: −0.012 dB at
0.8 × the new Nyquist, −74 dB from it on; unit tests: passband ≤ 0.1 dB, aliases ≤ −60 dB at ×10, ×64, ×200.

**For O1d-2:** the `sendPlan` analysis key has no `reduceTo` yet (`sendPlanOf` and `planFromSpan` take it); the
popover's "Resampled to a uniform grid" note and the toast's "all N" already follow the payload.

**Checks:** `decimate.test.ts` (4), `fftChannel.test.ts` (6, with the relay), `sendFft.test.ts` (3); check-engine's
handoff round trip (1 M whole and reduced without alias); `ui-sendfft.mjs` adds the 10 M sends (area `sendfft`).

## O1d-2: Quick and Advanced Send to FFT (item 8)

Run: Claude Code (Opus 5.5), workstation, 2026-12-07, worktree `wt-o1d2`, Edge headless.

**Done:** two commands replace O1b's item and popover (SendFftPopover.tsx deleted). **Quick** sends at once: the
active visible analog trace (in the right-click menu the trace under the pointer), the session's range (default the
X range in view, else the whole trace; a kept A–B or typed range that cannot be used falls back to the view), every
sample at the average rate; its label names the trace and its tooltip what is sent (O1b's words, now also for A–B and
typed ranges). **Advanced…** opens SendFftDialog.tsx (lazy, the plotter's modal frame, `useDialogFocus`, Esc, Enter
sends): trace; range in view, whole, between cursors A and B (disabled until both are on), or typed from/to (SI
prefixes, either order); every sample or reduce to N (16 … 201 326 592) by O1d-1's decimation with the factor and the
count it starts from; for an uneven axis the grid's rate (empty: the average, shown; below it a warning that
interpolation alone aliases); a live summary from the core's `sendPlan` (samples, rate, ends, duration, size).
Send keeps the choices in `ys.plotter.sendFft.v1` (now JSON, each field checked on read; O1b's bare range still read).
The `sendPlan` key takes `params.send` = `{ reduceTo, rate }`; `fftHandoff` takes `resampleRate`, and an uneven axis
goes onto `resampledCount` points (round(span × rate) + 1, 8 … the budget). The FFT note and the toast name the A–B
and typed ranges (`fft.received.ab`/`typed`).

**Where:** the toolbar's File group has two icon buttons (Quick, Advanced) where the row has room (container ≥ 1120 px:
at 1024 px they made the row scroll by 53 px, so there they are only in File › More, which always has both); the
canvas menu, the phone bar's menu, the keys `Q` / `Shift+Q` (free in the key table, file group) and so the shortcut
sheet and the site palette.

**Numbers (harness):** a 1 M-sample WAV with cursors at 200 and 700 ms: A–B 500 000 samples, reduce to 65 536 gives
×8 → 62 500 samples at 125 kS/s, 500 kB; Quick afterwards sends all 500 000 at 1 MS/s between A and B.

**Checks:** `sendFft.test.ts` (5), `keys.test.ts` (Q, Shift+Q); `ui-sendfft.mjs` rewritten (both areas), `ui-fft.mjs`
(precision) sends with Quick, `bigFlow` through the dialog.

## O1e: differential pairs and several traces to the FFT tool (item 9)

Worktree `wt-o1e`, Edge headless. **Done:** Advanced Send to FFT has "What to send": one trace, several traces (checkboxes; the first gives the time
base) or a differential pair (P and N, guessed by `lib/waveforms/diffPair.ts`: outp/outn, V(out+)/V(out-) (the FFT
tool's rule, now shared), else CH1/CH2, else the first two). The
payload is version 3 (version 2 still read): `samples` plus `more` (other columns, each its own buffer), `names`,
`pair`, `mapped`, `filtered`, `replace`; at most 8 columns, every column counted in the budget. `handoffLayout`
(handoff.ts, also the core's `sendPlan` with `params.send.others`) takes the X range all traces cover; a trace on the
same time base (uniform, step equal to 1e-6 of a sample over the grid, offset a whole sample within 1e-4) is copied
exactly, any other is mapped onto the first trace's grid by linear interpolation, after a Kaiser low-pass (passband
0.8 × the grid's Nyquist, stop at it, evaluated only at the samples read) when its rate is higher. `reduceTo` decimates
every column alike. Summary and note say how many were mapped.

**FFT tool:** a received send is one dataset with its columns, named after the trace(s) and range; a pair opens as
Diff (P − N) with the CM monitor. Every send (Quick too) adds a dataset; "Replace the previous" (Advanced, kept in
sessionStorage `ys.plotter.sendFft.replace.v1`) replaces the last received one. Received datasets are kept within the
1.5 GiB budget, oldest dropped first with a note (`keepReceived`).

**Long task (63–82 ms):** the structured clone of a 10 M-sample message is undone lazily by whichever thread reads
`ev.data`: the FFT page (its listener) and the plotter page's own sender (every `BroadcastChannel` of the name gets
the message). Now `data` goes on the receiving tab's own channel (`dataChannel(tab)`), and the FFT tool's analysis
worker (`dspWorker.ts` `listen`) runs the tab's half of the protocol, takes the IndexedDB send, scans, holds the
dataset under its own key and moves a copy to the page (`listenInWorker`, `adoptDataset`). Without a worker the page receives as before. 10 M to the open tab: longest
task 0 ms on both pages (was 63–82 on the FFT page, 52 on the plotter after the first fix).

**Numbers:** the pair (12.5 kHz differential, 3 kHz common mode, 20 000 samples) gives 12 500 Hz −3.0103 dBV, equal
to the same CSV opened in the FFT tool. A 4× faster trace mapped onto the grid: in-band tone within 0.1 dB, residue
below −50 dB with a tone at 0.7 × the grid rate (unit test). B-JS 263.5 kB.

**Checks:** `handoffMulti.test.ts` (4); `ui-sendfft-pair.mjs` in `sendfft`/`sendfftnb`.
