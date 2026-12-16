# Notes from step U1c-2a: the Data & Setup panel

**Done**: Data & Setup is one narrow column of seven collapsible sections with label-left fields at the studio's
density (design.md §3), `SetupPanel.tsx` and `DataPanel.tsx` are replaced by `components/Fft/setup/` (largest file
8.1 kB, P49), each section reads and changes the store itself (P48, P50), the Conventions are written in words with the
setting inline (P6), and the left pane opens at 240 px (was 288). U1c-2 is split into U1c-2a (this) and U1c-2b
(Results, dock, toolbar, FftTool split): [milestones.md](milestones.md).

## 1. Sections, their order and what moved

| Section (`fft-setup-section-<id>`) | Holds |
|---|---|
| `datasets` | drop zone and file input, Paste data, read errors with fixes, starter waveforms, open datasets, read notes |
| `signal` | signal mode, time column, channel A/B or unit, gain, offset; input gain, full scale, bits, interleave M |
| `record` | fs (+ chip), N (+ chip, "Snap to integer cycles" and "Coherent setup…" right under it), Start, resampling; Δf in the header |
| `estimator` | estimator; Welch segments and overlap; CZT from/to |
| `window` | window ("Auto (<the chosen one>)" and the catalogue), its parameter's slider |
| `band` | band from f1 / to f2, two-tone IMD |
| `conventions` | harmonics counted ("H2 to H10 (MATLAB uses 6)"), the four switches as sentences, reference impedance, power for FoM |

The order is design.md §3's. Moved by fit: input gain, full scale, bits and interleave M describe the signal and the
converter, so they left the old "Conventions & bin rules" for Signal; two-tone decides which part of the spectrum is
signal, so it went to Band; power for FoM stays in Conventions (a reference for a figure of merit). No setting was added.

- Header buttons `fft-setup-toggle-<id>` (`aria-expanded`); a collapsed section has `data-collapsed` and no body.
- The collapse is kept in `ys.fft.setup.v1` (`{ "collapsed": [ids] }`, read with every entry checked in
  `lib/fft/setupView.ts`; anything else opens every section). A view setting: no undo entry, not in the session.
- Number fields keep their ids (`fft-fs`, `fft-n`, `fft-start`, `fft-w-seg`, `fft-czt-f1/f2`, `fft-band-lo/hi`,
  `fft-in-gain`, `fft-fs-scale`, `fft-bits`, `fft-interleave`, `fft-gain`, `fft-offset`, `fft-harm-count`, `fft-zref`,
  `fft-power`); sliders too (`fft-kaiser-beta`, …). Lists are the plotter's `PlSelect` with test ids `fft-est`,
  `fft-window`, `fft-w-ov`, `fft-rs-method`, `fft-sig-mode`, `fft-time-col`, `fft-col-a`, `fft-col-b`, `fft-unit`
  (value in `data-value`, the open list `<id>-list`). New: `fft-setup`, `fft-dataset-name`, `fft-parse-error`.
- Not reused, and why: the plotter's `Section`/`Field` carry the Inspector's test ids and words, and a setup field
  needs a message line under it; `SiNumberInput` scrubs, prints SI prefixes and clamps silently, where D19's fields say
  the limit and what they kept. `NumField` keeps D19 and E39 as they were; `DataPanel`'s gain and offset are now
  `NumField`s too (SI input, a message for 0).

## 2. Layout

`styles/FftSetup.module.css`: sections edge to edge like the Inspector's; each section body is a grid with a
`fit-content(48%)` label column and subgrid rows, so a section's controls line up, a section of short labels gives its
controls more room, and a label word is never broken. Fields are `--pl-ctrl-h` high. Some labels were shortened for
240 px (units moved after the control: "Sample rate fs" Hz; "Input gain" V/V; "Differential" instead of
"Differential (A − B)"); EN and NB both. The dead rules of the old panels left `Fft.module.css`.

## 3. Checks and numbers

- New area `setup` of `npm run ui` (12 checks): the pane ≤ 240 px with the sections in order; in EN and NB, as opened
  and with Welch's and Kaiser's fields shown, no row overflows, nothing past the pane, no label over two lines, no
  select value cut, no number field under 56 px; a window change is one undo entry; each section's collapse kept
  across reloads; a damaged stored value opens all; NB section names.
- Harness lists are chosen with `pick(page, id, value)` / `pickOptions` (ui-lib.mjs); `perf.mjs`'s `setField` opens a
  `PlSelect` and times from the option's click; `shots.mjs`'s `choose` takes a test id.
- `npm run ui` whole: PASS 90, FAIL 0, XFAIL 3 (P8, P11, P10) over 95 rows. `npm run check`: PASS 312, FAIL 0, XFAIL 1.
  `npm test` (with `setupView.test.ts` and the 240 px default in `layout.test.ts`) and `npm run verify` pass.
- `npm run perf -- --budget=B-SETTING,B-HOVER --runs=9`: B-SETTING median 228 ms (p95 315 ms; the worker bimodal as
  before, 115–282 ms, the page's share 12–33 ms), B-HOVER p95 1.8 ms. A 5-run median came out at 250 ms with the
  worker at 234 ms: the budget is near its limit through the worker, not the page.
- `npm run shots -- --step=U1c-2a`: 130 shots; Light, Dark, High Contrast at 1440 and Norwegian look right at a glance.

## 4. For U1c-2b

- The plot takes 49.1 % of 1440×900 with both panels open (240 + 300 px, canvas 870×732, two toolbar rows). For 60 %
  Results must come down to about 220 px and the toolbar to one row (notes-U1c-1.md §3); P10's row stays XFAIL.
- FftTool still owns the samples (`dataRef`), the analysis, opening files, Snap and Coherent setup; SetupPanel's props
  are only those. Its split into consumers (P48) and the inventory check are U1c-2b's.
- An owner's browser with a stored `ys.fft.layout.v1` keeps its own left width (288 from U1c-1) until the splitter
  moves it.
