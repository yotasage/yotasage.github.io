# Plotter S0: survey notes (S0a: code and page)

S0 was split by the coordinator: S0a (this part) surveyed the code and the page; S0b fills "Workstation tools". No product code was changed.

## Run and machine

- **Run:** Claude Code (plan.md "Two runs side by side"), on the owner's workstation, branch `plotter` (from tag `plotter-plan`, plotter code equal to `1fa5977`), 2026-12-04.
- **Machine:** AMD Ryzen 9 7950X, 16 cores / 32 threads, 31.2 GB RAM, AMD Radeon RX 7900 XTX, Windows 11 Home 10.0.26300.
- **Node** 26.12.1, npm 11.20.0, Next.js 16.4.6 (Turbopack), `playwright-core` 1.65.0 (from `scripts/harness/smith/node_modules`).
- **Browsers:** Edge 158.0.4370.45 (all page measurements, headless), Chrome 158.0.8127.108, Firefox 161.0.1 installed at `C:\Program Files\Mozilla Firefox\` (not driven; Playwright's Firefox build is S0b's job).
- `npm install` rewrote the lockfile's top `"name"` from `applet` to `yotasage.github.io` (the folder name; `package.json` has no `name`). S0a restored `package-lock.json` with `git checkout`.

## Reported findings resolved

19 rows: 16 Verified, 1 Verified with one part Wrong (F23), 1 partly Wrong (F43), 1 Verified with part of the check left for U6 (F40). None Changed: the plotter code on `plotter` equals `1fa5977`, so line numbers match the register.

| ID | New label | file:line | One line |
|---|---|---|---|
| F18 | Verified | `AnalysisPanel.tsx:926`, `:908` | Function chips append `+ fn`; signal chips append with a space; the caret is never read. |
| F24 | Verified | `PlotCanvasStage.tsx:785-788`, `:296`; `PlotStageFooter.tsx:351` | Hint strip under the minimap, and a second hint line in the readout bar. A plain wheel away from the axis strips is not handled and scrolls the page. |
| F29 | Verified | `PlotCanvasStage.tsx:409-423` | `V`/`H` add a cursor if `createCursorAtPointer` finds a subplot under the last hover point; otherwise `V` selects the Cursors tool and `H` the Pan tool. |
| F5 (memos) | Verified | `AnalysisPanel.tsx:171-229` | Every Analysis memo is keyed on `activeTrace` or `analogTraces` (see Analysis memos). |
| F9 | Verified | `engineExtras.ts:432`, `:391`; `engine.ts:496` | `runDecoder` and `sliceAnalogToDigital` run inside every base paint; no cache. |
| F10 | Verified | `AnalysisPanel.tsx:171-229`; `PlotterTool.tsx:863` | No memo depends on `tab`; the panel is always mounted. The fit runs even when the fit is off. |
| F12 (unsorted X) | Verified | `OverviewMinimap.tsx:39-41`, `:104` | The full range is `x[0]`..`x[n-1]`; the draw effect has no size dependency. |
| F13 | Verified | `engine.ts:159`, `:179`, `:388` | Digital lanes loop every transition (skip test only). XY draws every point at any size; nothing reduces it, not only above 100k. |
| F42 | Verified | see "First-load size" | 1349 kB raw, 394 kB gzip. |
| F22 | Verified | `TracesAndInspectorPanel.tsx:436`, `RightInspectorPanel.tsx:211`, `:603`, `:618`, `:638`, `:662`, `FloatingSelectionBar.tsx`, `PlotStageFooter.tsx:98` | Four places; left has swatches, opacity, marker size, text box style; right has native colour, deskew, gain, fill-between, slice, peak/pit jumps. |
| F23 | Verified, toolbar part Wrong | `PlotStageFooter.tsx:356`, `StyleAndAxesPanel.tsx:164-176`, `AxisPopover.tsx`, `PlotStageToolbar.tsx:252`, `:259`, `:332` | Limits are in three places; the toolbar holds only log X/Y and Reset view. Active trace is in three places (`PlotStageFooter.tsx:297`, `AnalysisPanel.tsx:344`, `:656`), snap in two (`PlotStageToolbar.tsx:172`, `CanvasToolRail.tsx:46`), Y1/Y2 in two (`TracesAndInspectorPanel.tsx:863`, `RightInspectorPanel.tsx:566`). |
| F25 | Verified | measured | 1719 px tall, canvas 714×520, sidebars 276 and 292 px wide, 7 bars. |
| F26 | Verified | measured | Traces panel and a 199 px toolbar come first; the canvas starts at 649 px. |
| F27 | Verified | `RightInspectorPanel.tsx:211`, `:237` | 5 native `<select>` and 1 `<input type="color">`. The panel follows the site theme: white in Light, `color-scheme: dark` in Dark and HC. |
| F28 | Verified | `SiNumberInput.tsx:234-237` | The `↔` glyph shows whenever the field is not being edited, with no width or value test. 10 fields at 1440 px, 4 empty, narrowest 76 px. |
| F20 | Verified | `PlotterStudio.module.css:263` | No dark override. Shaded vs unshaded: 1.013:1 on the Dark minimap (rgb 28,28,33), 1.009:1 on HC (rgb 18,18,18), 1.60:1 on Light. |
| F40 (contrast) | Partly checked | `PlotterTool.tsx:111`, `types.ts:469-484`, `:547` | Table below. Lines under 3:1 are the spine, grid and legend border. Overlay colours (selection, HUD, drafts, axis popover) are unchecked: U6. |
| F43 | Partly Wrong | `PlotterTool.tsx:113`, `:454`, `:759`; `PlotCanvasStage.tsx:769` | The page never opens empty: it loads `PLOTTER_PRESETS[0]`. The last dataset cannot be removed. Examples are offered in the header's **Examples** tab, not on a start screen. With every trace removed, the plot keeps empty 0–1 axes and the old title. The Traces tab then says "Click a signal above or load an example to start plotting". The drop overlay shows only while a file is dragged. |
| F19 (the rest) | Verified | `exportPdf.ts:571-577`, `:581` | Mini-FFT, fill-between, decoders, Y1/Y2 cursors, extra cursors and eye heatmaps: no match in `exportSvg.ts`, `exportPdf.ts` or `exportCode.ts`. A PDF arrow is a bare `drawLine`. A PDF text box is only `drawText`: no fill, border, padding or alignment. |

**F40 contrast.** HC draws the `dark-scope` theme. The canvas background `#0b1018` against the HC page `#000` is 1.10:1.

| Token | vs axesBg `#0f1722` | vs bg `#0b1018` |
|---|---|---|
| fg `#e5edf7` | 15.26 | 16.15 |
| muted `#94a3b8` | 7.02 | 7.44 |
| spine `#475569` | 2.38 | 2.52 |
| grid `#1e293b` | 1.23 | 1.30 |
| minorGrid `#162032` | 1.10 | 1.17 |
| legendBorder `#334155` | 1.74 | 1.84 |
| cursorA `#fb7185` / cursorB `#38bdf8` | 6.69 / 8.41 | 7.08 / 8.90 |
| palette (8 colours) | 6.69 to 11.76 | 7.08 to 12.45 |

## Page measurements

Edge 158, headless, dev server (`next dev`), site theme Dark, wide view off. "Loaded" is the default page (preset 0: RLC step, 4 traces). "Empty" means every dataset but the last was removed and its traces were deleted. Positions are page y in CSS px. Every result was within ±1 px between runs.

**1440×900**

| Element | Loaded: y, w×h | Empty: y, w×h |
|---|---|---|
| Document height | 1719 | 1137 |
| Site header | 0, 1440×59 | same |
| Left sidebar | 75, 276×790 (ends 865) | same |
| Centre stage card | 75, 790×848 | 75, 790×764 |
| Toolbar stack (2 rows) | 86, 764×78 | same |
| Tool rail (left of canvas) | 172, 40×599 | 172, 40×546 |
| Canvas | 173, 714×520 (backing 714×520 at DPR 1) | same |
| Minimap | 701, 716×46 | absent |
| Hint strip | 754, 716×17 (one line) | 701, 716×17 |
| Readout bar (incl. hint line) | 779, 764×86 | 726, 764×56 |
| Limits bar | 873, 764×38 | 790, 764×38 |
| Analysis card | 933, 790×701 | 850, 790×202 |
| Right Inspector | 75, 292×820 (ends 895) | same |
| Site footer | 1670, 1440×49 | 1088, 1440×49 |

Below the sidebars the gutters stay empty: under the left sidebar from 865 px, and under the right Inspector from 895 px, down to the end of the Analysis card (1634 px).

**390×844** (`isMobile`, touch, DPR 3)

| Element | Loaded: y, w×h | Empty: y, w×h |
|---|---|---|
| Document height | 3212 | 1914 |
| Site header | 0, 390×87 | same |
| Traces sidebar (first) | 99, 368×270 | 99, 368×135 |
| Toolbar stack | 392, 342×199 | 257, 342×199 |
| Tool rail (horizontal) | 600, 342×40 | 464, 342×40 |
| Canvas | 649, 340×437 (backing 680×874: DPR capped at 2) | 513, 340×437 |
| Minimap | 1094, 342×46 | absent |
| Hint strip | 1147, 342×42 (two lines) | 958, 342×42 |
| Readout bar | 1196, 342×126 | 1008, 342×73 |
| Limits bar | 1330, 342×102 | 1089, 342×102 |
| Analysis card | 1455, 368×1163 | 1213, 368×436 |
| Right Inspector | 2629, 368×460 | 1660, 368×131 |
| Site footer | 3117, 390×95 | 1819, 390×95 |

At 390 px, only the top 195 px of the 437 px canvas is on the first screen (844 px).

## First-load size

From `npm run build:export` (`out/plotter/main.html`, every `/_next/static/**/*.js` the HTML references; gzip level 9):

| Route | Scripts | Raw | Gzip |
|---|---|---|---|
| `/plotter/main` | 16 | 1349.2 kB | 393.7 kB |
| `/` (for scale) | 13 | 609.5 kB | 186.0 kB |
| `/fft/main` (for scale) | 18 | 1096.1 kB | 338.9 kB |

The plotter's own chunks:
- **Page chunk:** 430.8 kB raw, 112.1 kB gzip. It holds PDF/SVG/TikZ/matplotlib export code, readers, decoders and fits.
- **KaTeX chunk:** 258.2 kB raw, 74.9 kB gzip, shared with FFT. The plotter pulls it in only through `PlotterGuide.tsx:1`, and the guide is imported statically at `PlotterTool.tsx:61`.
- Other chunks: 45.9, 35.8 and 21.8 kB raw.

`@cantoo/pdf-lib` is already loaded on demand (`exportPdf.ts:106`), and so is the worker. Other static imports that pull export code into first load: `exporters.ts` (`PlotterTool.tsx:10`, `StyleAndAxesPanel.tsx:13`), `ExportModal` (`PlotterTool.tsx:59`), `curveFit` (`AnalysisPanel.tsx:15`, `engineExtras.ts:11`).

## Key map, tools, Analysis memos

**Keys.** Two `window` listeners handle the keys.

`PlotCanvasStage.tsx:481` listens in the capture phase. It fires anywhere on the page, not only over the plot. Inputs, textareas and selects are skipped from `:395`.

| Key | Action | Line |
|---|---|---|
| Ctrl/Cmd+K | plotter palette, `stopPropagation` (F21) | `:380` |
| Ctrl/Cmd+Shift+C | copy PNG | `:386` |
| (with Ctrl/Meta/Alt, the rest is ignored) | | `:397` |
| `[` / `]` (Shift = pit), marker selected | jump marker to peak/pit | `:400` |
| `V` / `H` | cursor under pointer, else tool (F29) | `:409` |
| `1` | Cursors tool | `:425` |
| `2` or `Z` | Zoom tool | `:426` |
| `3` | Pan tool | `:427` |
| `4` | Marker tool | `:428` |
| `5` or `T` | Text box tool | `:429` |
| `6` or `A` | Arrow tool | `:430` |
| `7` | Span tool | `:431` |
| `C` | A/B cursors on/off | `:432` |
| `G` | grid | `:433` |
| `S` | cycle snap | `:434` |
| `F` | fullscreen | `:435` |
| `R` | reset view | `:436` |
| `?` | shortcuts sheet | `:437` |
| `M` | marker at pointer, else Marker tool | `:439` |
| Delete / Backspace | delete selection | `:469` |
| Escape | close menus, leave fullscreen, deselect, Cursors tool | `:472` |

`PlotterTool.tsx:253` listens in the bubble phase and skips inputs:

| Key | Action | Line |
|---|---|---|
| Ctrl+Z | undo | `:246` |
| Ctrl+Shift+Z or Ctrl+Y | redo | `:247` |
| Alt+`[` or Alt+← | zoom back | `:249` |
| Alt+`]` or Alt+→ | zoom forward | `:250` |

Other keys and events:
- The `paste` event is handled at `PlotterTool.tsx:398`.
- The site palette binds Ctrl+K at `lib/ui/commandPalette.tsx:34` (bubble, `window`).
- Escape closes each of these: the palette (`CommandPalette.tsx:65`, which also handles ↑, ↓ and Enter at `:68-74`), the shortcuts sheet (`ShortcutsModal.tsx:63`), the CSV dialog (`CsvImportModal.tsx:53`), the export dialog (`ExportModal.tsx:60`), the context menu (`CanvasContextMenu.tsx:72`) and the swatch picker (`ColorSwatchPicker.tsx:31`).
- The shortcut sheet `ShortcutsModal.tsx` is a hand-written list.

**Wheel and pointer** (`PlotCanvasStage.tsx:284-374`, `usePlotCanvasPointer.ts`):
- **Plain wheel:**
  - Over an axis strip, it zooms that axis.
  - Elsewhere, it does nothing, and the page scrolls (`:296`).
- **Wheel with a modifier:**
  - Ctrl+wheel zooms X (`:320`, `:355`).
  - Alt+wheel zooms the Y of the subplot under the pointer (`:319`).
  - Shift+wheel pans X (`:303`), without history (`recordHistory=false`).
  - Ctrl and Alt zooms go into the undo history (default `true`, `PlotterTool.tsx:192`).
- **Pointer-down order** (`usePlotCanvasPointer.ts:201-498`):
  1. Middle button pans anywhere (`:211`).
  2. Right button: a drag does a box zoom; outside a subplot it zooms X only (`:218`). A click without a drag opens the context menu (`:827`).
  3. A subplot divider resizes (`:239`).
  4. Legend: a swatch click or Alt-click toggles or solos the trace; a drag moves the legend (`:262-266`).
  5. An axis-strip drag pans that axis.
  6. Creation tools: marker `:306`, text box `:326`, arrow `:346`, span `:365`.
  7. Marker or annotation hit, with Shift adding to the selection.
  8. Zoom tool `:402`, Pan tool `:409`.
  9. Cursor hit, then drag.
  10. Edge of the selected span.
  11. Trace hit: select it, and dragging moves it between lanes.
  12. Span hit `:482`.
  13. Otherwise, deselect (`:498`).
- **Double-click** (`:917`) acts on the first hit:
  - an axis strip opens the axis popover;
  - axis text is edited inline;
  - a marker or annotation focuses its text.
- **Touch:** a two-finger pinch zooms X (`PlotCanvasStage.tsx:542-560`).
- **Minimap:** drag the window or its edges, click to move, double-click to reset (`OverviewMinimap.tsx:166-202`), without history.
- **SiNumberInput:** drag sideways to scrub; Alt+wheel changes the value, ×10 with Shift (`SiNumberInput.tsx:98`, `:140`).

**Tools:** `InteractionTool` = `cursors | zoom | pan | marker | textbox | arrow | span` (`types.ts:32`). They are on the rail with keys 1–7 (`CanvasToolRail.tsx:37-43`), plus the rail's snap toggle (`:46`). The toolbar holds the mode, theme, snap select, A/B, Y1/Y2, FFT, Log X, Log Y, grid, stacked, undo/redo, zoom back/forward, reset, the palette, fullscreen, copy PNG and Export (`PlotStageToolbar.tsx:119-393`).

**Analysis memos** (`AnalysisPanel.tsx`, mounted always at `PlotterTool.tsx:863`, `tab` state `:108`):
- `useDeferredValue` is applied to `cursors` and `figure.xLim` (`:117-118`). Only `rangeBounds` uses them.
- `activeTrace` and `traces` arrive as new objects on every figure change (F5), so every memo below runs again on every pan or zoom frame, **whatever tab is open**.
- No memo has a `useEffect`.

| Memo | Line | Computes | Deps |
|---|---|---|---|
| `analogTraces` | `:120` | filter visible analog | `[traces]` |
| `derivedTraces` | `:125` | filter with expression | `[traces]` |
| `rangeBounds` | `:130` | full / visible / cursor range | `[rangeScope, deferredCursors, deferredXLim]` |
| `cursorReadout` | `:148` | A/B samples, Δ, slope | `[activeTrace, cursors, snapMode, traces]` |
| `cursorTableRows` | `:171` | `sampleAtX` for each analog trace | `[analogTraces, cursors]` |
| `measurements` | `:183` | `computeWaveformMeasurements` | `[activeTrace, rangeBounds]` |
| `delayMeas` | `:188` | `computePropagationDelay` (full arrays) | `[activeTrace, analogTraces, delayRefId]` |
| `eyeResult` | `:202` | `computeEyeDiagram` + mask (eye mode only) | `[figure.mode, figure.eye, activeTrace]` |
| `stats` | `:213` | `computeStats` (copy and sort) | `[activeTrace, rangeBounds]` |
| `regression` | `:219` | `computeScientificFit`, even with the fit off | `[activeTrace, fitModel, figure.regression.degree, rangeBounds]` |

Where the results are used:
- **Measurements tab:** `cursorReadout`, `measurements`, `delayMeas`, `eyeResult` and `cursorTableRows`, plus `stats.min`/`max` for the Y-cursor toggle (`:457`).
- **Stats tab:** `stats` and `regression`.

## Browser capabilities

Probed on `http://127.0.0.1:3000/licenses`. Worker checks ran in a blob worker.

| Check | Edge 158.0.4370.45 | Chrome 158.0.8127.108 | Pixel 7 emulation (Edge engine) | iPhone 14 emulation (Edge engine) | Playwright Firefox 159.0 (S0b) | Playwright WebKit 27.2, Windows port (S0b) |
|---|---|---|---|---|---|---|
| `OffscreenCanvas` | yes | yes | yes | yes | yes | **no** |
| `transferControlToOffscreen` (and it works) | yes | yes | yes | yes | yes | **no** |
| `OffscreenCanvas` 2D in a worker | yes | yes | yes | yes | yes | **no** |
| `OffscreenCanvas` WebGL2 in a worker | yes (ANGLE D3D11, RX 7900 XTX) | yes | yes | yes | yes (ANGLE D3D11) | **no** |
| `window.launchQueue` | yes | yes | yes | yes | no | no |
| `longtask` entry type | yes | yes | yes | yes | no | no |
| `long-animation-frame` entry type | yes | yes | yes | yes | no | no |
| `measureUserAgentSpecificMemory` on the site (not isolated) | absent | absent | absent | absent | absent | absent |
| ... on a page with COOP/COEP (Playwright route) | works (0.45 MB) | works (0.46 MB) | not run | not run | absent (isolated: `crossOriginIsolated` true, `SharedArrayBuffer` present) | absent (isolated: `crossOriginIsolated` true, `SharedArrayBuffer` **absent**) |
| `crossOriginIsolated` / `SharedArrayBuffer` on the site | false / absent | false / absent | false / absent | false / absent | false / absent | false / absent |

The mobile emulations change only the viewport, user agent and touch. They run on Edge's Chromium engine, so the iPhone row says nothing about real Safari or WebKit. The Firefox and WebKit columns are Playwright's own builds, probed by S0b on a `page.route` page at `http://127.0.0.1:3029/` (see "Workstation tools (S0b)"); the installed Firefox 161 was not driven.

## Port and service worker

- **3026 is free.** `netstat -ano` showed no listener on 3021–3026 during S0a. The only plotter-area port in use was the dev server on 3000.
- **The dev server runs on 3000, not 3020.** `package.json:5` (`next dev -H 0.0.0.0 -p 3000`, the same on `main`) disagrees with CLAUDE.md. See the open questions.
- **The Python playground is on this branch.** The `python` branch is an ancestor of `plotter`.
  - **Registration:** `registerPythonServiceWorker` (`lib/python/tiers.ts:122`) calls `navigator.serviceWorker.register('/python/coi-sw.js', { scope: '/python/' })` (`:135-136`).
  - **Caller:** `components/Python/PythonPlayground.tsx:159`, on mount.
  - **Guards:** it handles `register()` resolving to `undefined`, and it reloads at most once through `sessionStorage` `python:coi-reload-attempted` (`tiers.ts:6`).
- **The worker (`public/python/coi-sw.js`) is limited in three ways:**
  - The scope is `/python/`.
  - Only same-origin requests under an allow-list of prefixes are touched (`:14-20`, `:150-158`), and `coi-sw.js` itself is skipped.
  - Worker policy is taken only from window clients under `/python/` (`:118-140`).
- **Headers it adds:**
  - CORP `same-origin` on proxied responses (`:174`).
  - COOP `same-origin`, COEP `require-corp` and a CSP on navigations under `/python/` (`:184-188`).
  - The same on its worker scripts (`:193-200`).
- **For D23:** a page outside `/python/` (the plotter) is neither controlled nor isolated by it. A plotter service worker would need its own scope (`/plotter/`). Isolation (for `measureUserAgentSpecificMemory`, `SharedArrayBuffer`) would need the same COOP/COEP technique.

## Workstation tools (S0b)

Found with `command -v`, the registry's uninstall keys and `Test-Path` on known install paths only (no search of the home or OneDrive folders). Experiments ran in the session scratchpad; no generated file is in the repo.

| Tool | Version | Path | How found |
|---|---|---|---|
| LTspice | 26.1.1 (absent at S0b; **installed 2026-12-04**, see I9) | `%LOCALAPPDATA%\Programs\ADI\LTspice\LTspice.exe` | Test-Path |
| MATLAB | R2023a Update 2 (9.14.0.2254940) | `C:\Program Files\MATLAB\R2023a\bin\matlab.exe` (on PATH) | `command -v`, registry |
| ngspice | ngspice-47 (built 2026-08-11) | `C:\Spice64\bin\ngspice_con.exe` (console), `ngspice.exe` (GUI); not on PATH | **installed by S0b** (I1) |
| Python (default `py`, `python`) | 3.14.4 | `C:\Python314\python.exe`; user packages in `%APPDATA%\Python\Python314\site-packages` | `py -0p` |
| ... its packages | numpy 2.4.4, scipy 1.17.1, pandas 3.1.1, matplotlib 3.10.9; **h5py 3.16.0, pyarrow 26.0.1, npTDMS 1.14.0, RigolWFM 1.6.0** (installed by S0b, with kaitaistruct 0.11, MIT, RigolWFM's dependency) | | import check |
| Python 3.12 | 3.12.0 | `%LOCALAPPDATA%\Programs\Python\Python312\python.exe` (`py -3.12`) | `py -0p` |
| ... its packages | numpy 1.26.4, scipy 1.11.3, pandas 2.2.2, matplotlib 3.10.0, h5py 3.10.0, pyarrow 21.0.0; no npTDMS, no RigolWFM | | import check |
| Excel | Microsoft 365, 16.0.20625.20142 | `C:\Program Files\Microsoft Office\root\Office16\EXCEL.EXE` | Test-Path |
| TeX | TeX Live 2026 (pdfTeX 1.40.29, LuaHBTeX 1.24.0); TeX Live 2023 also in `C:\texlive\2023` | `C:\texlive\2026\bin\windows\` (on PATH) | `command -v` |
| Edge | 158.0.4370.45 | `C:\Program Files (x86)\Microsoft\Edge\Application` | registry |
| Chrome | 158.0.8127.108 | `C:\Program Files\Google\Chrome\Application` | registry |
| Firefox | 161.0.1 | `C:\Program Files\Mozilla Firefox` | registry |
| Playwright Firefox | 159.0 (build firefox-1572) | `%LOCALAPPDATA%\ms-playwright\firefox-1572` | already present (I5) |
| Playwright WebKit | 27.2 (build webkit-2388) | `%LOCALAPPDATA%\ms-playwright\webkit-2388` | already present (I5) |
| 7-Zip | 22.01 | `C:\Program Files\7-Zip\7z.exe` | Test-Path |
| sigrok-cli | 0.8.0-git-f44dd91 (absent at S0b, I8; installed by the owner 2026-12-04 with its 15 example `.sr` files in `examples\`) | `C:\Program Files\sigrok\sigrok-cli\sigrok-cli.exe` | Test-Path |

### Installs

- **I1 ngspice:** `ngspice-47_64.7z` (13.8 MB, SHA-256 `59225971…518f5a`) from the download page's SourceForge link (`ng-spice-rework/47/`), tested and unpacked with 7-Zip to `C:\` (gives `C:\Spice64`, as its readme says). No admin needed. Not added to PATH.
- **I2–I4, I7:** `py -m pip install --user h5py pyarrow npTDMS RigolWFM` (Python 3.14). Python 3.12 left as it was.
- **I5:** `npx playwright@1.65.0 install firefox webkit` found both builds already installed (firefox-1572, webkit-2388 are the builds `playwright-core` 1.65.0 wants; `--dry-run` confirms); nothing downloaded.
- **I6:** skipped as briefed (S1 creates the harness's `package.json`).
- **I8 sigrok-cli:** skipped. sigrok.org offers only NSIS installers for Windows (`sigrok-cli-0.7.2-x86_64-installer.exe`, no zip); its manifest says `requireAdministrator`, so it needs a UAC prompt. The download was deleted.
- **Other scope-file readers on PyPI (not installed):** `lecroyparser` 1.4.2 (MIT, LeCroy `.trc`), `isfreader` 1.2.0 (MIT, Tektronix `.isf`), `tm-data-types` 0.6.0 (Apache-2.0, Tektronix's own `.wfm` reader/writer), `wavebin` 2.3.1 (MIT, Agilent/Keysight/Rigol `.bin`). N1a decides.
- **LTspice** is not on the approved list (it was expected to be present), so it was not installed: question for the owner.
- **I9 LTspice (2026-12-04, owner's approval):** `LTspice64.msi` (144.7 MB, SHA-256 `f22163f1…eebc357`, Authenticode signed by Analog Devices International UC, product 26.1.1.2) from `https://ltspice.analog.com/software/LTspice64.msi` (analog.com's page did not answer from here), installed with `msiexec /i LTspice64.msi /qn ALLUSERS=2 MSIINSTALLPERUSER=1` (the MSI's own default is per user): no admin prompt, to `%LOCALAPPDATA%\Programs\ADI\LTspice\`.

### ngspice batch recipes (run and inspected)

`NG=C:\Spice64\bin\ngspice_con.exe`; netlists: RC (1 kΩ, 100 nF) with a 1 kHz pulse, `.tran 1u 2m`; `.ac dec 10 10 100k`.

- **The Windows build writes ASCII by default:** `C:\Spice64\share\ngspice\scripts\spinit:7` has `set filetype=ascii`. `.options filetype=binary`, `-D filetype=binary` and the env `SPICE_ASCIIRAWFILE` do not change that with `-r`.
- **ASCII:** `ngspice_con -b -r out.raw rc.cir`. CRLF line endings. Header: `Title: rc transient` / `Date: …` / `Command: ngspice-47, Build Aug 11 2026 13:55:25` / `Plotname: Transient Analysis` / `Flags: real` / `No. Variables: 4` / `No. Points: 2073` (padded with spaces) / `Variables:` with tab-separated `0 time time`, `1 v(in) voltage`, `2 v(out) voltage`, `3 i(v1) current` / `Values:`, then `0\t\t0.000000000000000e+00` and one value per line (`%.15e`). AC: `Plotname: AC Analysis`, `Flags: complex`, `0 frequency frequency grid=3`, values as `re,im`.
- **Binary:** a `.spiceinit` in the working directory with `set filetype=binary`, then the same command (or `set filetype=binary` before `write` in a `.control` block). Header as above in ASCII with **LF** endings, `Binary:\n`, then rows of **float64** for real (time included; 2073×4×8 = 66 336 bytes, checked) and **complex128** (re, im float64) for every variable of an AC run, frequency included (imaginary part 0).
- **Stepped (no `.step` in ngspice):** a `.control` loop `set appendwrite` / `foreach rval 500 1k 2k` / `alter R1 = $rval` / `tran 10u 2m` / `write rc_loop.raw v(out) v(in)` / `end`, run with `ngspice_con -b rc_loop.cir`, gives **one complete header + data block per run, appended** (3× `Plotname: Transient Analysis`, `No. Points: 289` each, own time axis each). Without `appendwrite`, `write` keeps only the current plot. No parameter value is written into the file (only the netlist/`.log` knows it).
- Run time about 0.3 s per netlist.

### MATLAB batch recipe (run and inspected)

`matlab -batch "cd('<dir>'); mkmat"` with `t=(0:999)'*1e-6; v=sin(2*pi*1e3*t); vs=single(v); s.t=t; s.v=v; s.name='rc'; s.fs=1e6;` and `save('v6.mat',…,'-v6')`, `'-v7'`, `'-v7.3'`. **About 11 s** per call from start to exit (warm disk). Files:

- **`-v6`** (v5 format, uncompressed, 36.6 kB): text `MATLAB 5.0 MAT-file, Platform: PCWIN64, Created on: Fri Dec  4 15:19:01 2026`, version `0x0100`, endian `IM`; elements are `miMATRIX` (type 14).
- **`-v7`** (v5 format, compressed, 22.2 kB): same header text; elements are `miCOMPRESSED` (type 15, zlib).
- **`-v7.3`** (HDF5, 46.3 kB): text `MATLAB 7.3 MAT-file, … HDF5 schema 1.00 .` in a 512-byte user block, HDF5 signature at 512. Datasets carry `MATLAB_class` (`double`, `single`); `v` is stored transposed as (1, 1000); the struct is a group with `MATLAB_class=struct` and one dataset per field; a `#refs#` group exists; small arrays are not compressed.
- scipy reads both v5 files (double `<f8`, single `<f4`, struct as a record array); h5py reads v7.3.

### LTspice batch recipes (run and inspected, 2026-12-04)

LTspice 26.1.1; netlists as for ngspice (`.tran 0 2m 0 1u`, `.ac dec 10 10 100k`), each run once; sizes checked against header + points × row.

- **Binary:** `LTspice.exe -b rc.net` (about 0.1 s) writes `rc.raw`, `rc.op.raw` (operating point, `Plotname: Operating Point`) and `rc.log` beside the netlist. Header UTF-16LE with LF: `Title: <netlist path>` / `Date: …` / `Plotname: Transient Analysis` / `Flags: real forward` / `No. Variables: 6` / `No. Points:         2042` / `Offset:    0.0000000000000000e+00` / `Command: Linear Technology Corporation LTspice` / `Variables:` (`0 time time`, `1 V(in) voltage`, …, `I(C1) device_current`) / `Binary:`. Rows: time float64, the rest float32 (874 + 2042 × 28 bytes).
- **Compression:** `.options plotwinsize=0` adds `nocompression` to the flags. The default dropped no point and wrote no negative time in any run here (all set a maximum step; also 50 018 points for a 5 ms sine at 100 ns with `plotwinsize=300`).
- **Double:** `.options numdgt=7` gives `Flags: real double forward nocompression` (with `plotwinsize=0`), float64 for every variable.
- **AC:** `Flags: complex forward log`, complex128 for every variable, frequency included (890 + 41 × 6 × 16 bytes).
- **ASCII:** `LTspice.exe -b -ascii rc.net`: single-byte text with CRLF, `Values:`, then per point `<index>\t\t<time>` and one `\t<value>` line per variable (`%.15e`).
- **`.step param R list 500 1k 2k`:** `Flags: real forward nocompression stepped`, one block with `No. Points: 772` (259 + 257 + 256; time restarts at 0); step values only in the `.log` (`.step r=500`).

### Firefox and WebKit capabilities

Probed by `playwright-core` 1.65.0 (`scripts/harness/smith/node_modules`), headless, on a page fulfilled by `page.route` at `http://127.0.0.1:3029/` (a secure context), once plain and once with COOP/COEP. Results are the last two columns of the table in "Browser capabilities". In short: Firefox has `OffscreenCanvas` (2D and WebGL2 in a worker) but none of `launchQueue`, `longtask`, `long-animation-frame`, `measureUserAgentSpecificMemory`; WebKit has none of them, not even `OffscreenCanvas`.

Playwright's WebKit on Windows is not Safari: Safari has had `OffscreenCanvas` since 16.4/17. Still, it is the only WebKit the harness has, and it exercises the main-thread fallback of P3c.

### Processes

All MATLAB, ngspice and Playwright browser processes ended with their runs. None was left (checked with `Get-Process`).

## Open questions for the coordinator

1. **Dev port.** `npm run dev` binds 3000 (`package.json:5`, on `main` too), but CLAUDE.md says 3020. VS Code Live Preview also uses 3000. Should the harness or S1 treat 3000 as the dev port, or should `package.json` move back to 3020?
2. **F43.** There is already an Examples tab, and the page never starts empty. Should X1 keep preset 0 as the first view, or make an empty start screen that lists the examples?
   *Coordinator:* D22 (approved) already decides it: X1's start screen replaces opening with preset 0 (findings.md F43).
3. **F13.** XY is never reduced, at any size. Should P2's budget for XY apply from the first point, not from 100k?
   *Coordinator:* yes, P2 reduces XY plots at every size (findings.md F13).
4. **LTspice is not installed on the workstation** (only its library folder `%LOCALAPPDATA%\LTspice` is left), and it is not on the approved install list. Should the owner install it (or approve an install by S1: the official per-user installer from analog.com), or does S1 make LTspice-style `.raw` only from the harness's own writer until then?
5. **sigrok-cli (I8)** needs an admin installer. Install it by hand, or leave the decoders checked against our own vectors only?

Questions 1, 4 and 5 were put to the owner on 2026-12-04; until answered, S1 skips LTspice and sigrok-cli with a note (rule 2 of plan.md "Two runs side by side"). Answered the same day: LTspice may be installed (done, I9) and the owner installed sigrok-cli; see test-files.md for both.
