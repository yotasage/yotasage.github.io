# P5c notes: first-load trim after the O1, N1b, N6 and E2 steps

Run: Claude (Claude Code, Opus), on the workstation (Windows 11), 2026-12-07; branch `wt-p5c` from `103ba4f`. Edge
headless. B-JS as `perf.mjs` measures it (every `/_next/static/**.js` the served HTML names, gzip 9).

## Result

B-JS: **274.1 → 261.8 kB gzip** (budget ≤ 282 kB; 260.0 kB at `ae0478b`); **263.1 kB** after merging O1d-2 (Quick and
Advanced send, `273acb3`), which added the Quick send's choice checks and the toolbar's two buttons (B-START 674 ms). B-START 894 ms (runs 894 / 820 / 993 ms; ≤ 1.5 s). Run: `npm run perf -- --only B-JS,B-START` (ports 3036/3037).

Found by building `ae0478b` and this branch with `productionBrowserSourceMaps` (a temporary `next.config.js`), then
counting each source's bytes in the first-load scripts from their source maps (scaled to the script's gzip size; a
few tenths of a kB move between modules with the scripts' compression ratio):

| Step | Added to the first load | kB | Now |
|---|---|---|---|
| O1a Fit Y, rate | `plotterFit` words, `fitY.ts`, `FitYMenu`, `useFitY` | 2.0 | 1.0 (words, limits and rate on first use) |
| O1b Send to FFT | `fftChannel.ts`, `plotterSend` words, `useSendFft`, `SendFftPopover` with `PlSelect` and `useDialogFocus`, `sendFft.ts` | 5.7 | 1.2 (`useSendFft`, `sendFft.ts`) |
| O1c dataset info | `sourceInfo.ts` and the record's check in `validate.ts` | 0.7 | 0.7 |
| O1d-1 relay | `handoffStore`, `handoffRelay`, `decimate.ts` (through `protocol.ts` → `handoff.ts`) | 1.7 | 0.1 (`handoffBase.ts`) |
| N6 Bode | `plotterBode` words | 0.4 | 0 |
| E2c/E2d | `plotterExport` parity words; TeX and Python escapes in `escape.ts` | 2.8 | 0 |
| N1b readers | none: `detect.ts` and the readers are only in the data worker's chunks | 0 | 0 |

## What moved

- Words registered by the chunk that shows them (`lib/ui/i18nRegister/`): `plotterExport` by `ExportModal`,
  `plotterBode` by `BodeMargins` (also the chips' chunk), `plotterSend` by `SendFftPopover`, `plotterFit` by
  `TraceRate` and `DatasetInfoModal`; `useSendFft` and `useFitY` ask for theirs right after the first render (the File
  menu and the Fit Y menu show them only when opened). The Fit Y caret's own label moved to `plotterToolbar`.
- Send to FFT: `components/Plotter/fftSender.ts` (sender, IndexedDB store, relay worker) loads on the first send,
  beside the core's copy, and the probe starts when it arrives; after the merge of O1d-2 it also holds `deliver` (the
  payload's info, the send and the toast). The Advanced dialog (O1d-2's `SendFftDialog`, lazy already) registers the send's
  words (`plotterSend`); the toolbar's Quick and Advanced buttons, tooltips and key names moved to `plotterToolbar.ts`
  (Norwegian in `plotterToolbarNb.ts`, loaded only when Norwegian is chosen). `MIN_REDUCE_TO` lives in `handoffBase.ts`.
  `lib/waveforms/handoffBase.ts` holds the payload's constants, types and `secondsPerXUnit` (re-exported by
  `handoff.ts`), so `protocol.ts` and `sendFft.ts` no longer pull `handoff.ts` and `decimate.ts`; `planFromSpan`
  moved to `lib/plotter/sendPlan.ts` (data core only).
- Fit Y: `lib/plotter/fitYLimits.ts` (bounds, padding, view patch) loads with the first fit beside the core's answer;
  `fitY.ts` keeps what a key press decides at once (`fitYBlock`, `fitTargets`). The rate line is `lib/plotter/rate.ts`.
- `lib/plotter/colour.ts` holds the colour and value checks the workspace reader needs; `escape.ts` (Python, TeX,
  XML, PDF, CSV) re-exports them and loads only with the exports.

## What stays and why

`useSendFft` (the menu item's state and the plan asked for when the view rests, so its tooltip is current),
`FitYMenu`, `fitYBlock`/`fitTargets` (a key press must say at once whether it is handled), `sourceInfo.ts` and its
check (the autosave restore). The examples (`presets.ts` with `vcd.ts`, about 5 kB) were in the first load before
today and stay: moving them is a larger change than this step.

## Fixed on the way

Closing the Export dialog threw React error #300 and blanked the page (since E2d, `1e2b1ff`): the parity notes'
`useMemo` ran after `if (!open) return null`. It now runs before it. `ui-keys.mjs` (Ctrl+E, then Escape) and
`ui-lazy.mjs` found it.

## Checks

- `ui-lazy.mjs` checks that the first-load scripts hold none of these modules (a string literal of each) and opens the
  Advanced dialog on first use. After the merge: `UI_ONLY=lazy,sendfft,sendfftnb,export,keys,toolbar` 113 PASS, 1 FAIL,
  the FFT page's long task (63–82 ms) when 10 M samples reach an FFT tab already open, which `plotter` at `dd2ea40`
  shows as well (63 ms). `exportRun.test.ts`'s slice timing fails now and then in the full `npm test` under load and
  passes alone.
- `npm run typecheck`, `npm test`, `npm run check:repo`: PASS. `tsconfig.json` excludes
  `scripts/harness/plotter/fixtures/out` (the public test set holds Touchstone `.ts` files that broke `tsc` and `next build`).
- `npm run ui` with `UI_ONLY=lazy,fity,fitynb,sendfft,sendfftnb,info,infonb,bode,bodenb,formats,export,start,keys,toolbar,readouts`: all PASS after the Export fix (keys, lazy and export run again: 85 PASS, 0 FAIL; every request same-origin, no console error).
