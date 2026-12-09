# Notes from step P6c-1: room under B-JS for the export dialog

Step P6c-1 of [milestones-4.md](milestones-4.md) (D56 in [decisions-2.md](decisions-2.md)). The parts are in
[modules-page-parts.md](modules-page-parts.md), the check in areas `bjs` and `parts` of `npm run ui`.

## What moved

- **The Export menu's items: part `exportMenu`** ([exportMenuPart.ts](../../components/Inl/exportMenuPart.ts),
  [ExportItems.tsx](../../components/Inl/ExportItems.tsx), 2.2 kB gzip). ExportMenu.tsx keeps the button, the message,
  the session file's input and `exportRun()`; the items render inside ToolbarMenu only while it is open, so the part is
  asked for on the first opening (and fetched on idle with the others). Their wait is in the open menu and on the
  status line ("Loading the export menu…"). Items that arrive after the menu opened take the focus (ToolbarMenu found
  none to focus) and move the popup back inside the window if it now runs off it. The items' words (23 `inl.exp.*` and
  the three `inl.adc.exp.*`) moved to lib/ui/i18n/inlExportMenu.ts (+Nb), registered by the part; three unused keys
  (`inl.exp.tables`, `figures`, `session`) were removed.
- **The looks' drawing: part `lookDraw`** ([lookDrawPart.ts](../../components/Inl/lookDrawPart.ts),
  lib/inl/plot/restyle.ts, 0.8 kB gzip): `restyle`, `lineMarkers` and the look branch of `TraceSink.put` (`putLook`).
  Importing restyle.ts sets frame.ts' `setLookPut`; until then `put` draws a trace with a look in its colour alone (as
  before P5a), and a chart without a look draws the same list as ever (the goldens). plotLooks.ts' `useKindLook` asks
  for the part while the style has a look and `lookDrawn()` is false; `styleFor` keys its cache on `lookDrawn()`, so
  the render after the part arrives gets a new style and every chart with a look draws again. exportRun.ts imports
  restyle.ts, so figures and the report never draw without it (whatever the screen showed); looks.test.ts imports it
  too. The legend's swatch drawing of looks stayed in legend.ts (too small to be worth a second gate).

## B-JS

| | B-JS | Chunks (gzip) |
|---|---|---|
| Before (HEAD de954a53's build) | **117.6 kB** | 44.5, 24.7, 12.6, 12.4, 12.0, 10.3, 1.0 |
| The Export menu's items alone | 116.36 kB | 44.0, 20.7, 15.9, 13.4, 11.7, 9.6, 1.1 |
| After (both) | **116.08 kB** | 44.0, 20.7, 15.9, 13.0, 11.7, 9.7, 1.1 |

1.5 kB out: the items 1.2 kB (their JSX, `run`/`copyLink`, about 1 kB of words), the looks' drawing 0.3 kB, less the
part loaders and the gate. The bundler regrouped the middle chunks; the 7 chunks stay.

## For P6c-2

- Room: 0.7 kB under P6c-2's ≤ 116.8 kB (3.9 kB under the 120 kB budget).
- "Figure for publication…" goes in ExportItems.tsx (the part `exportMenu`), its words in inlExportMenu.ts or the
  dialog's own `inlFig.ts`; the charts' FigureButton.tsx is still first load (1.8 kB source): its new item and its
  dialog opener should load with the part `figExport`, not add to FigureButton.
- A preview drawn outside exportRun.ts (`figureList`) must import lib/inl/plot/restyle.ts first, or it draws the
  looks' colours alone.

## Checks

Areas `bjs` (116.1 kB), `parts` (31, with the export menu's and the looks' slowed waits), `plotlooks` (32), `exports`
(47), `report` (10) pass; `npm test` (1057, the 29 chart goldens with and without looks), `npm run typecheck`,
`npm run check:repo` and the harness's `npm run check` pass. A reload with INL at width 4, dashed, square markers
draws them (screenshot looked at). The whole `npm run ui`: **1438 PASS, 0 FAIL** (B-JS 116.1 kB).
