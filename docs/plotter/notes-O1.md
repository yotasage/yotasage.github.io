# O1: the owner's requests of 2026-12-07 (notes)

Run: Claude Code (Opus 5.5), workstation, 2026-12-07, worktree `wt-o1a` (from `plotter`), Edge 158 headless. O1b did items 5–6, O1c items 3–4.

## O1a: Fit Y and the sampling rate (items 1–2)

**Fit Y** (Y auto-scale, not curve fitting): four commands in the key table (`lib/plotter/keys.ts`), so the shortcut
sheet, tooltips and the site palette list them:

| Key | Command |
|---|---|
| `Y` | Fit Y to the selected trace (the active one when none is selected), over the X range in view |
| `Shift+Y` | Fit Y to all traces, over the X range in view |
| `Alt+Y` | Fit Y to the selected trace over the whole X axis |
| `Shift+Alt+Y` | Fit Y to all traces over the whole X axis |

Alt+letter is read by its place (`e.code`) when Alt types another character (macOS Option+Y is ¥). The toolbar's
View group has a narrow caret beside Fit (a split button, `plotter-fity-menu`; a full menu button made the one row
9 px too wide at 1024 px) with "Over the X range in view" and "Over the whole X axis", each with Selected trace and
All traces and their keys. An item that cannot run is disabled and its tooltip says why: X–Y, Eye and Histogram
(Y is not a value over X), no analog trace shown, a digital or hidden selected trace.

- **Undo:** D3 keeps view changes out of undo, so a fit is what the plain Fit is: one animated view jump and one
  zoom history entry (`history.onSetView` → `sess.setView`). One Zoom back (B) restores the limits before it; Ctrl+Z
  does not. The milestone's "one undo entry each" is read as this (the brief: "match how the existing Fit is undone").
- **Bounds:** the core's analysis kinds `yFit` / `yFitLog` (worker/analysis.ts): `traceWindowY` over the X range in
  view (the layout's X domain on screen) or `traceYRange` for the whole record, so the pyramid's exact bounds with
  gain, offset and X offset, the smallest positive value on a log axis, NaN skipped; one step, cached per key and
  transform like every analysis. An unsorted time axis falls back to the existing linear `scanWindow`.
- **Limits:** `fitLimits` pads as `buildDomain` does: 7 % (`AUTO_Y_PAD`, now shared with layout.ts) of the span on a
  linear axis, none on a log axis or the left axis of bar and stem plots, ±10 % (±1 at 0) for a flat trace.
- **Lanes and axes:** per lane and side from the layout on screen; one lane sets `yLeftLim`/`yRightLim`, several set
  the lanes' own limits. The layout read a lane's own **right** limits nowhere before (only lane 0's `yRightLim`):
  layout.ts and `present.ts yLimOf` now read `subplotConfigs[i].yRightLim` with several lanes, and `viewAnim.limitsOf`
  names every lane's right axis, so a fit of a right-axis trace in lane 2 works and animates.

**Sampling rate:** the Stats tab shows under the trace badge (`TraceRate.tsx`, `plotter-stats-rate`) "Sample rate
1.25 GS/s (step 800 ps)" for a uniform axis, else "Average rate 1 kS/s (step 700 µs to 1.3 ms) The samples are not
evenly spaced." (S/<unit> for another X unit). The core's `timing` analysis (`lib/plotter/axisTiming.ts`): a uniform
axis at once; a sampled one scanned in steps of 2^17 times, kept per array (WeakMap). 10M times: 77 steps, 44 ms in
all, the longest step 1.8 ms (Node on the workstation).

Words: `lib/ui/i18n/plotterFit.ts` (EN and NB together, registered with `registerI18nModules` in
`lib/ui/i18nRegister/plotter.ts` and in `translations.ts`).

**Checks:** `lib/plotter/fitY.test.ts` (8 tests): bounds equal a scan over view and whole X on uniform and sampled
axes with and without transforms and a NaN gap, log, margins, lanes and right axes, per-lane right limits in the
layout, `fitYBlock`, timing (uniform, uneven with NaN, one sample, sliced step count, cache), the rate lines EN/NB.
keys.test.ts: the four keys and Alt+code. `ui-fity.mjs`: areas `fity` (5 checks), `fitynb` (4); with toolbar, keys,
keysnb, readouts, readoutsnb, undo, a11y, axe, status, packets all pass.

## O1b: Send to FFT says what it sends and opens a tab (items 5–6)

**What it sends:** the trace is the active one (else the first visible analog trace), the range the X range in view
when zoomed, else the whole trace. The data core's analysis `sendPlan` (two binary searches, `sendSpan` shared with
`fftHandoffJob`) gives the samples and rate exactly as `buildFftHandoff` makes them (≤ 65 536, resampled evenly when
more or uneven). The File menu item reads "Send CH1 to FFT Analyzer", its tooltip "Sends CH1 over the X range in view
(1 ms to 3 ms): 2 001 samples at 1 MS/s …" (S/s on a time axis, S/<unit> otherwise); the toast after the send names
trace, range, samples and rate and whether a new tab opened. With several analog traces shown or a zoomed view the item
reads "Send to FFT Analyzer…" and opens a small popover (trace, X range in view or whole trace, the counted summary,
Send/Cancel); its range is kept for the session (`sessionStorage` `ys.plotter.sendFft.v1`), the trace always starts
at the active one (the item's words name it). There was no key for Send to FFT, so none was added.

**A tab, not the same window** (`lib/waveforms/fftChannel.ts`): at the click the plotter pings on the
`BroadcastChannel` `ys-fft-handoff` (beside the core's copy, so the new tab still opens inside the click's user
activation). An FFT tab answers `pong` within 150 ms: the plotter posts the samples (a Float64Array clone) to that tab
id and waits up to 1.5 s for its `ack`; no new tab opens. Otherwise (no answer, no ack, no `BroadcastChannel`) the
payload goes to `sessionStorage` (copied into the tab `window.open` makes) and `window.open('/fft/main?handoff=1',
'ys-fft')` opens or reuses the named tab; the plotter keeps the send 60 s for the new tab's `hello` (a browser that
does not copy the storage, or a named tab that was navigated), each send taken once by its id. Focus: only a tab the
plotter opened and still holds is focused (`win.focus()`); `window.open('', 'ys-fft')` was not used, as it opens a
blank tab when the name is not found (an FFT tab opened by hand is not in the plotter's group). A blocked new tab
gives a warning toast. The FFT tool shows "From the Plotter: CH1, X range in view (1 ms to 3 ms), 2 001 samples at
1 MS/s" above the workbench (`fft-received`) and replaces the last received dataset (it has no undo). The owner's
exception is in architecture.md §11 rule 4 and security.md M3.

**Checks:** `sendFft.test.ts` (3), `fftChannel.test.ts` (5, hostile payloads and the tab protocol on a fake bus).
`ui-sendfft.mjs`: areas `sendfft`, `sendfftnb`; `ui-fft.mjs` area `precision` now goes through the popover and a new
page.

## O1c: the dataset info dialog and the drop zone (items 3–4)

**The source record** (`lib/waveforms/sourceInfo.ts`): `SourceInfo { reader, instrument?: { vendor, family?, model?,
serial?, firmware? }, fields: { key, value, unit? }[], byteOrder?, dataFormat? }`, cut when a reader makes it (64
fields; key 64, value 256, unit 32, other text 128 characters; control characters become spaces). `PlotSource` extends
it (all optional), so `fromWaveformDataset` copies `WaveformDataset.sourceInfo`. Readers: `rsRtb` (FWVersion and every
`<Prop>` in the file's order with its unit; Rohde & Schwarz RTB2000, firmware from `FWVersion`; `DataFormat`; byte
order from `MSBFirst`), `keysightBin` (file version, waveform count, per waveform label, frame, type, points, X
increment and origin with units, buffers, segment; model and serial from the first frame string `MODEL:SERIAL`, vendor
Keysight (Agilent) or Rigol; no firmware in the format), `delimited` (delimiter, decimal comma, header line, columns,
column names, time column, time origin), `wav`, `npy` (dtype, shape, order), `spiceRaw` (binary: title, plotname,
flags, variables, points), `rawSamples` (the form's options); any other read names its reader only
(`streamWaveform`). Whole-file readers keep none (stream.test.ts compares format, name and size only).

**Stored and checked:** the manifest and the workspace file carry `source` (everything but the format, which stays
apart; file name and size are stored now too). `checkSource` in validate.ts reads it field by field (security.md L2):
typed, cut, capped, own keys only, unknown keys dropped, each fix counted; a record missing (autosaves and files from
before O1c) leaves the format alone. The page's `dataset` request goes through the same check.

**The dialog** (`DatasetInfoModal.tsx`, lazy, mounted from its first opening): right-click a dataset's block in the
Data tab or its "i" button (keyboard, touch). Name, file, size, format, reader, rows, channels, X axis, start, end,
sampling (O1a's `rateLine`: a uniform axis from its step; a sampled one from the core's `timing` on one of its analog
traces, else the average from the core's meta), spacing, precision, time origin, the likely instrument, byte order,
data format, then the header fields as a table; Copy as text. Words in `lib/ui/i18n/plotterInfo.ts`, registered by
`i18nRegister/plotterInfo.ts` from the Data tab's chunk and the dialog (not in the first load).

**Drop zone:** the RTB error card shows "Or drop WFMSS02.BXM here" under its message (`plotter-load-drop`); a dropped
file with the needed extension (`.bin` or `.flt` for a header whose name gave no hint) is read with the refused file
as the pair (`pickNeeded`), anything else is refused naming the file (`plotter-load-drop-wrong`); the drop stops there.
A pair dropped together on the plot was already one dataset (N1r-b); `ui-info.mjs` checks it with BIN and BXM.

**Checks:** `lib/plotter/sourceInfo.test.ts` (4 tests: both RTB pairs, a synthetic AG10 with a frame string, a CSV,
a VCD; autosave and workspace round trips; a manifest without `source`; a hostile record with 1000 fields, 10 000
character values, prototype and unknown keys). `ui-info.mjs`: `info` (8 checks: drop of the pair, the dialog by
right-click, Copy as text, the info button by keyboard, the dialog after a reload, the card's drop zone refusing a
.CSV and loading the pair from the .BXM) and `infonb` (4). With `rtb`, `rtbnb` and `autosave`: 27 PASS, 0 FAIL.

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
