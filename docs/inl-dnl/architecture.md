# INL & DNL analyser: architecture

Written by step L0 on 2026-12-07 from the plotter's module maps (`docs/plotter/modules*.md`) and greps that confirmed
each fact named here. It is the target; each step that builds a part updates the part's section and
[modules.md](modules.md).

## 1. What the site already has, and what this tool reuses

| Need | Module and exports | Notes |
|---|---|---|
| Read any file the plotter reads, streamed, with progress and cancel | `lib/waveforms/stream/index.ts`: `streamWaveform(source: ByteSource, filename, options?: StreamOptions, control?: StreamControl): Promise<StreamedRead>`; `lib/waveforms/stream/source.ts`: `byteSource(data: Blob \| ArrayBuffer \| Uint8Array)`, `StreamControl {signal, onProgress, onRows, pause, now, budget…}` | `StreamedRead = {ds: WaveformDataset, skipped}`. `streamWaveform` checks for an HMC log before the other formats. Framework-free, already runs in the plotter's worker |
| The HMC8012 log | `lib/waveforms/hmcLog.ts`: `isHmcLog(head)`, `hmcTimeMs(s)`, `class HmcReader`, `parseHmcLog(text, filename, options?)`, `streamHmcLog(source, filename, {runLabel?, precision?}, control?)` | X = seconds after the first row; a step back of more than 12 h adds a day (`HALF_DAY_MS`); a smaller step back is kept with a warning; with a `Date:` header `timeOrigin` = the first row's local date and time in epoch seconds. Each flag text (up to 7, then `Other flags`) is its own **digital channel** (unit `bit`, 0/1, with a `DigitalTrack`); a non-number value becomes NaN |
| Dataset type | `lib/waveforms/types.ts`: `WaveformDataset {id, name, runLabel, format, x: Float64Array, xName, xUnit, timeOrigin?, sourceInfo?, sampleRateHz?, channels: WaveformChannel[], warnings}`; `WaveformChannel {id, name, unit, kind: 'analog' \| 'digital', values, digital?: DigitalTrack}` | Streamed reads store `Float32Array \| Float64Array` (stream/columns.ts `ColumnArray`) though the type says Float64Array: **this tool always passes `precision: 'f64'`** (F2) |
| Timestamps in CSV columns | `lib/waveforms/timestamp.ts`: `timestampKind`, `parseTimestampMs`, `class TimestampColumn` (`.read`, `.origin`) | For logs from other meters (L1, L12) |
| Limits | `lib/waveforms/limits.ts`: `waveformLimits()`, `withWaveformLimits`, `WaveformLimitError`, `AUTO_F32_ROWS = 20 000 000`, `MAX_ARRAY_BYTES` = 1.5 GiB; defaults `maxRows` 2^28, `maxChannels` 4096, `maxTextHeaderBytes` 1 MiB, ZIP limits | The tool keeps the readers' limits; security.md adds its own visit and level counts |
| Overview envelope | `lib/plotter/data/pyramid.ts`: `buildPyramidChunked(values, chunk, onChunk?)`, `rangeMinMax(p, values, a, b)`, `PYRAMID_BASE = 8` | Imports only a type: reusable as is for the min/max overview (D12, B-PAN) |
| Ticks and number formats | `lib/plotter/ticks.ts`: `linearTicks(lo, hi, o)`, `logTicks`, `timeTicks(lo, hi, originEpochSec, o)`, `formatTickValue`, `siPrefix`, `engExponent`, `decimalsFor`, `prefixedAxisLabel`, `TickOptions`; `lib/plotter/clock.ts`: `formatClockTime`, `formatXValue`; `lib/plotter/dayMarks.ts` | Framework-free (ticks.ts imports one type) |
| Figure primitives and writers | `lib/plotter/scene/list.ts`: `DisplayList`, `DisplayItem` (`DLRect`, `DLPath` over `Float64Array`, `DLRoundRect`, `DLText`, `DLMarkers`, `DLImage`, `DLClip`), `textItem`, `PointList`; `scene/canvas.ts`: `drawDisplayList(ctx, list)`, `drawDisplayListSteps`; `scene/svg.ts`: `displayListSvg(list, opts)`, `displayListSvgSteps`; `scene/pdf.ts`: `writeDisplayListPdf(doc, list, fonts, ptPerUnit)`, `writeDisplayListPdfSteps`, `class PdfFonts`, `type PdfLib`; `scene/steps.ts` (`Steps`, `runSteps`) | D12: the tool builds display lists for its own chart kinds and draws/exports them with these. The PDF writer takes `@cantoo/pdf-lib` (in package.json, `^2.11.1`) loaded with `await import` on first use. **One change to shared code**: `svg.ts` and `canvas.ts` import `fontCss` from `scene/figure.ts`, which imports most of the plotter (eye, fits, decoders, worker caches); move `fontCss` and the `SceneFont` type into a new `scene/font.ts` (re-exported from figure.ts) so this tool's export chunk stays small. That is a refactor without behaviour change, allowed under the plotter's freeze; it runs the plotter's unit tests |
| Waits | `lib/waits/registry.ts`: `class WaitRegistry`, `begin(what: WaitWhat, {cancel?}) → WaitHandle {progress(done, count?), end()}`, `subscribe`, `list`, `SHOW_AFTER_MS = 150`, `shownWaits`; `lib/waits/timeLeft.ts`: `estimateTimeLeft(p, now)`, `ESTIMATE_AFTER_MS = 1000`, `roundTimeLeft` | One registry instance per tool (`lib/inl/waits.ts`, as `lib/fft/waits.ts`). No shared wait UI exists; copy the FFT tool's `components/Fft/FftWait.tsx` pattern (`useSyncExternalStore`) into `components/Inl/InlWait.tsx` |
| Worker with a fallback | Pattern of `lib/plotter/worker/spawn.ts`: `new Worker(new URL('./entry.ts', import.meta.url), {type: 'module'})` with `// @ts-expect-error` (module node16); fall back to an in-page host loaded with `await import('./localHost')` when the worker throws or sends no `ready` within 10 s | This tool needs no OffscreenCanvas in the worker (charts are drawn on the page), so the fallback condition is only "no worker" |
| PNG export | The plotter renders a display list on an `OffscreenCanvas` (`lib/plotter/exporters.ts` `exportCanvas`, `pngScale`) | Reuse `drawDisplayList` on an `OffscreenCanvas` or a canvas; `convertToBlob('image/png')` |
| Shared UI | `components/PageHead.tsx`, `components/KatexSpan.tsx` (theory), `components/Bibliography.tsx` (citations, L14); from `components/UI/` only what the plotter's shell also uses (`PillTabs` in its title bar, `CommandPalette`, `SettingsModal`, `CiteModal` through the footer) | D14: the look is the plotter's studio, not Design System v2, so `ToolHeader`, `TeachingCallout` and the v2 field styles are not used |

**The studio shell (D14).** Reused **as they are** (they import nothing of the plotter's controller): `styles/PlotterTokens.module.css` (imported by `pages/inl-dnl/main.tsx`, its root class on the analyser's root; not moved or renamed, design.md), `components/Plotter/PlotterIcons.tsx` (icons; imports only a React type), `components/Plotter/ToolbarMenu.tsx` (the toolbar's menu button and popover with WAI-ARIA keys; imports only `styles/PlotterToolbar.module.css`), and from `lib/plotter/shellLayout.ts` the pure helpers `shellModeFor(width)` and `sheetAfterSwipe` (its `LAYOUT_KEY`, `LAYOUT_LIMITS` and `parseLayout` are the plotter's own). **Copied as patterns** into `components/Inl/` (each is tied to `PlotterController`, `PlotterUi`, the plotter's `waits` registry or `AnalysisTab`): `PlotterShell.tsx` (the `100dvh` grid, `data-mode` wide/medium/narrow/phone, panes, dock, overlays), `useShellLayout.ts` (splitters with ARIA, pointer drag on CSS variables, collapse, sizes kept; ours in `inl.layout.v1`), `PlotterTitleBar.tsx`, `PlotStageToolbar.tsx`, `PlotterStatusLine.tsx` with `StatusWait.tsx`, `useWaits.ts` and `waitWords.ts`, `Inspector.tsx` with `inspector/` (target resolution, fixed section order), `PhoneSheet.tsx` (bottom sheets), `dockTabs.tsx`, and the plotter's `ClockChip.tsx` for the clock chip's look. Their CSS (`PlotterShell.module.css`, `PlotterInspector.module.css`) is copied into `styles/Inl*.module.css` on `--pl-*` tokens, so a plotter restyle cannot break the analyser. If the FFT branch lifts these into a shared studio module first, the analyser imports that instead.

**Shared DSP (FFT plan).** The FFT branch (`fft`) creates `lib/dsp/` (FFT plans, windows equal to scipy's, tone metrics, an IEEE 1057 sine fit). L11's sine-histogram test uses its sine fit and metrics once they are on `main`, never a copy.

**Not reused:** the plotter's data core and renderer (`lib/plotter/worker/*`, `lib/plotter/render/*`,
`scene/figure.ts`): they are built around traces, cursors and the plotter's figure config, which this tool does not
have. **Handoff into the plotter does not exist**: the plotter reads only `?plotterHost=local`; the only handoff is
plotter → FFT (`lib/waveforms/handoff.ts` `buildFftHandoff`, `lib/waveforms/fftChannel.ts` BroadcastChannel
`ys-fft-handoff` and `fftUrl(id)` → `/fft/main?handoff=<id>`, IndexedDB store `ys_fft_handoff_v1` with a 60 s TTL in
`handoffStore.ts`). A receive path in the plotter is a feature, and the plotter is frozen until its U6 (CLAUDE.md), so
L9 exports a CSV the plotter opens and a backlog row asks for "Open in Plotter" through the same handoff design.

## 2. Data model (D4), types in `lib/inl/types.ts`

```ts
interface Part {            // one file, read once
  id: string; fileName: string; bytes: number; sha256?: string;
  values: Float64Array;     // the measured channel (f64 always)
  tAbsMs: Float64Array | null;  // ms since the epoch when the file has a time origin, else null
  tRelS: Float64Array;      // seconds after the part's first sample (the reader's x)
  flags: Uint8Array;        // bit per flag kind (bit 7: other), 0 = clean
  flagNames: string[];      // e.g. ['Overrange', 'Clipped']
  source: { reader: string; instrument?: string; intervalS?: number; header: Record<string, string> };
  stem: string; index: number | null;   // 'A', 0 for 'A0.CSV' (D5)
}
interface Log { id: string; name: string; parts: string[]; reason: string[]; colour: string;   // parts in time order
  clock: { offsetMs: number; ratePpm: number; auto: boolean } }   // D19: added to the log's times for display and pairing
interface Pair { p: string; n: string; mode: 'matched' | 'separate'; auto: boolean }           // D18
interface LogView {         // the joined log, made once per grouping change; parts copied end to end
  values: Float64Array; tMs: Float64Array; flags: Uint8Array;
  partStarts: Int32Array;   // sample index where each part begins (a boundary always ends a segment)
}
interface Selection { fromMs: number; toMs: number; exclusions: Array<[number, number]>; flagMask: number }
interface Visit {           // one stay on a level
  log: string; start: number; end: number;          // sample indices in LogView, end exclusive
  settledStart: number; settledEnd: number;         // after lead and trail trim
  mean: number; sigma: number; n: number; nKept: number; se: number; nEff: number;
  slope: number; rho1: number; tau: number; flags: number /* quality bits */; transitional: boolean;
}
interface Level { id: number; value: number; visits: number[] /* indices into Visit[] */ }
interface Run { id: number; dir: 1 | -1; visits: number[]; full: boolean; partialReason?: string;
                dwellClass: number; startMs: number; endMs: number }
interface CodeMap { kind: 'log' | 'run' | 'value' | 'typed'; first: number; step: number; reverse: boolean;
                    codeOfLevel: Int32Array }
interface PairedVisit { pVisit: number; nVisit: number; fromMs: number; toMs: number; nPairs: number;
  diff: number; cm: number; seDiff: number; seCm: number; r: number }   // matched in time: from paired readings
interface CodeResult { code: number; level: number; mean: number; seWithin: number; spreadBetween: number;
                       visits: number; dnl: number; inl: number; uDnl: number; uInl: number; perRun: Float64Array }
interface Linearity { line: 'terminal' | 'independent' | 'ideal'; lsb: number; offset: number; gainError: number;
                      codes: CodeResult[]; maxDnl: [number, number]; maxInl: [number, number]; rmsDnl: number;
                      monotonic: 'yes' | 'inverting' | { badAt: number[] }; missing: number[] }
```

A pair's results are four `Linearity` sets: P, N, the differential (default) and the common mode (levels only).

Settings are one versioned object `InlSettingsV1` (`{v: 1, logs, clocks, pairs, selection, steps, levels, codes,
linearity}`), each
part with an `auto` flag per value so the page can show "automatic: 1350 s" and a way back (no forced modes).

## 3. The pipeline

| Stage | In | Out | Cache key | Module |
|---|---|---|---|---|
| 1 Read | files | `Part[]` | file name + size + `lastModified` (+ SHA-256 when computed for the report) | `lib/inl/logs.ts` (calls `streamWaveform`) |
| 2 Group | `Part[]`, grouping edits | `Log[]`, `LogView[]` | part ids + grouping edits | `logs.ts` |
| 3 Select | `LogView`, `Selection` | sample mask (run list of kept ranges) | stage 2 key + selection | `lib/inl/selection.ts` |
| 4 Steps | `LogView`, mask, step settings | `Visit[]`, transitional segments, schedule, settling profile | stage 3 key + step settings (w, k, Δ_min, trims; `auto` values resolved) | `lib/inl/steps.ts`, `settling.ts` |
| 5 Levels and runs | `Visit[]`, level settings | `Level[]`, `Run[]`, unassigned visits with reasons | stage 4 key + level settings | `lib/inl/levels.ts` |
| 5b Clocks and pairs | edges and visits of every log, typed offsets, pair marks | clock offset and rate per log, pair suggestions, `PairedVisit[]` | stage 4 keys of both logs + clock and pair settings | `lib/inl/pairs.ts` |
| 6 Codes | levels, runs, code settings | `CodeMap`, warnings (non-monotonic order, gaps) | stage 5 key + code settings | `levels.ts` |
| 7 Linearity | visits (or paired visits), levels, runs, codes, linearity settings | `Linearity` pooled and per run (for a pair: P, N, differential, common mode), run differences, bit weights | stage 6 key + line, combine runs, run filter, dwell classes, ideal FS/bits | `lib/inl/linearity.ts`, `bitweights.ts` |

A key is a short hash of the stage's own settings joined to the previous stage's key; a changed setting reruns its
stage and those after it only (B-SETTING ≤ 100 ms for stage 7, B-REDETECT ≤ 300 ms for stages 4–7 at 141 k
readings). Stages 1–2 keep their output for the session; later stages keep the last result per log.

## 4. Worker protocol (outline, `lib/inl/worker/protocol.ts`, versioned and checked)

Page → worker: `{v: 1, id, type: 'open', files: File[]}` (File objects are cloned cheaply; the worker reads them),
`{type: 'group', edits}`, `{type: 'clocks', offsets}`, `{type: 'pair', pairs}`, `{type: 'analyse', settings: InlSettingsV1}`, `{type: 'cancel', id}`,
`{type: 'export', what: 'csv' | 'visits' | 'session', ...}`, `{type: 'overview', log, fromMs, toMs, px}`.

Worker → page: `{type: 'ready'}`, `{type: 'progress', id, stage, done, of, unit}` (feeds the wait registry: B-1M
progress after 150 ms, time left after 1 s), `{type: 'result', id, stage, payload}` (typed arrays transferred, never
the raw log), `{type: 'overview', columns: Float32Array min/max per pixel}`, `{type: 'error', id, code, detail}`,
`{type: 'cancelled', id}`.

Each stage runs as a generator sliced at a 6 ms budget (as `StreamControl.budget`), checking the cancel flag between
slices (B-10M: cancel within 200 ms). The same core runs on the page through a `LocalHost` with the same messages
when no worker can be made (D13).

## 5. Page state and undo (outline, L6–L7)

- **State:** `InlSettingsV1` (the only thing undo, the session file and the settings link hold), the open parts
  (names, sizes, hashes; never the data in a link), the view (range shown, selected code, open panels), and the
  results by stage key.
- **Undo:** a stack of settings snapshots (max 100) with labels ("minimum step 19 mV → 10 mV", "move A1 to log B", "B's clock 8 h 02 min 53 s → 8 h 03 min", "A and B paired");
  every automatic value the visitor overrides, every exclusion and every manual visit or code edit is one entry.
  Ctrl+Z / Ctrl+Shift+Z, as the plotter.
- **Kept per browser** (L10): `localStorage` keys `inl.settings.v1`, `inl.ui.v1`, `inl.layout.v1` (panel sizes) (D17 changed to the storage
  manager's prefix style); recent logs in IndexedDB `ys_inl_recent_v1`. `lib/ui/storageManager.ts` classifies only
  localStorage keys (`PREFIX_MAP`), so L10 adds `{prefixes: ['inl.'], groupId: 'inl', labelKey:
  'home.tool.inl.title'}` and lists the IndexedDB store the way the plotter's recent files do (L10 reads how).

## 6. What a new route must add (L6)

`scripts/check-repo.mjs` and the site rules require, for `/inl-dnl/main`:

1. `pages/inl-dnl/main.tsx` renders `<PageHead` (check 5c), the home link, `<style jsx global>` for `html, body`.
2. `/inl-dnl/main` appears in `lib/ui/toolCatalog.ts` (`SITE_TOOLS` entry: `{id: 'inl', href: '/inl-dnl/main',
   group: 'electronics', titleKey: 'home.tool.inl.title', categoryKey, descKey, tagsKey, icon: 'inl', accentLight,
   accentDark, searchKeywords, aliases}`; check 5a looks for the href in `pages/index.tsx` or `toolCatalog.ts`).
3. An icon: add `'inl'` to `HomeIconName` and an SVG to `ICONS` in `components/Home/ToolIcon.tsx`.
4. An OG image `public/og/inl-dnl.png` (1200×630) passed as `ogImage` (check 5c only checks that a named file exists;
   the plotter borrows `fft.png`, this tool gets its own, D1).
5. Words: `lib/ui/i18n/inl*.ts` exporting `{en, nb}` with equal keys (or an `<stem>Nb.ts` twin), each imported in
   `lib/ui/translations.ts` as `'./i18n/<stem>'`, no key duplicated across modules; the runtime registration in
   `lib/ui/i18nRegister/inl.ts` with `registerI18nModules` and a lazy `registerI18nNbLoader` (as `plotter.ts`); the
   home keys `home.tool.inl.*` in the home module.
6. `npm run generate:meta` so `lib/generated/page-meta.json` and `page-head.json` hold the route (check 7); add
   `'/inl-dnl/main'` to `CANONICAL_TITLES` in `scripts/generate-page-meta.mjs`. The sitemap picks the page up itself.
7. No file over 40 kB (check 3); no new package (check 4 licences: none expected); relative imports with exact case;
   no `pages/api`, no server features (static export).
8. Not needed: `lib/pdf/tools.ts` (only `pages/pdf/*`).

## 7. Budgets in this design

B-OWNER (1.5 s): reading 2 × 3.4 MB with the streamed HMC reader plus stages 4–7; the unoptimised scratch script did
one log's parse and analysis in 0.25 s in Node (Measured). B-10M (20 s): the detector is O(n·w) with w ≤ 32 and the
other stages are O(visits); 10⁷ f64 samples are 80 MB for values plus 80 MB for times, inside the readers' limits.
B-JS (120 kB): the worker, the display-list writers, `@cantoo/pdf-lib`, the theory and KaTeX load on first use.
