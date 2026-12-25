# Notes K13c: the legend's keys and the charts' context menu (BL431, BL454), 2026-12-20

Step K13c of [backlog-sweep.md](backlog-sweep.md) (the second part of K13; BL471 waits for the FFT coordinator's
answer and was not started). No plotter, FFT or Export tab file changed.

## What the visitor gets

- **BL431, the legend reached by keys.** After a chart (one Tab from it) comes its legend: a toolbar named "Legend of
  INL chart of A − B: ↑ ↓ between entries, Space shows or hides, Enter picks the colour, Shift+F10 the chart menu"
  ("Forklaringen til …" in Norwegian), one Tab stop (a roving tabindex), one button over each drawn entry (its swatch
  and name, within 1.5 px), named by the trace with `aria-pressed` while shown. ↓ → next, ↑ ← back, Home, End (no
  wrap); Space hides or shows the trace (the button's own press: one undo entry "hide INL", as a click on the name);
  Enter opens the entry's colour (the legend's popover, focus in the picker; Escape gives the focus back to the entry);
  Shift+F10 or the Menu key opens the chart menu for that trace; "+ n more" opens the Traces tab. The buttons are seen
  only while focused (a `--pl-focus` ring and a faint tint over the entry) and let the pointer through, so the drawn
  legend keeps its clicks, double-clicks and drags. Every chart with the page's legend has it: the results charts, the
  More ▾ charts (comparison, bits, Allan, drift), the ADC box and the Sweep.
- **BL454, the chart menu.** A right click on a plot area or its axis strips without a drag (under `DRAG_PX` 5 px)
  opens the chart's menu at the pointer on release; a right drag still box-zooms and opens none; outside the plot areas
  the browser's own menu stays. The menu is drawn as the plotter's canvas menu (its CSS classes; the header in mono:
  the trace and the values at the point, "INL · 31.5, 0.0006401"), its items: **Fit: show everything**, **Back to the
  previous view** (disabled with "No earlier view of this chart"), **Properties of INL…** (the Inspector's section
  Trace), **Hide INL** / **Show INL** (one undo entry), **Add a note here** (a text box at the point with its editor
  open, as the Text tool; one undo entry "add text" once written; disabled where the chart takes no notes, when it
  holds the most notes it can, or when the menu opened off a plot area, each with its reason), **Export the figure…**
  (what the toolbar's export button does: the Export tab with this chart). The trace is the legend entry under the
  point, else the first shown trace of the panel there. Keys as the WAI-ARIA menu: the first item focused, ↓ ↑ wrap and
  skip disabled items, Home, End, Enter or Space chooses, Escape or Tab closes with the focus back on the chart; a
  press outside, a scroll, a resize or leaving the window closes it. **Shift+F10 or the Menu key** on a focused chart
  opens it at the centre of the panel last under the pointer. On a phone, **a long press** (the browser's menu event
  from a touch) opens it in Select, inside the window (196 px wide at 390 px); it opens nothing during a pinch, a pan
  or a K16 box drag, so the touch gestures are as before (k16Touch passes). Words in English and Norwegian
  (`inlMenu.ts`).

## Code

- `lib/inl/plot/chartMenu.ts` (new, the part): `panelValueAt` (log-aware), `menuNumber`, `menuTrace`, `menuStep`,
  `legendStep`, `menuPlace`; re-exports `menuKeys.ts` (new, first load): `isMenuKey`, `keyMenuPoint`. Tests
  `chartMenu.test.ts` (8).
- `components/Inl/menuStore.ts` (new, first load): `MenuAt`, `openChartMenu`, `closeChartMenu`, `chartMenuOpen`,
  `useChartMenu(key)`.
- `components/Inl/usePlotView.ts`: a right press on a panel or strip is remembered (`right`); released under
  `DRAG_PX` it opens the menu (no zoom); `onMenu` opens it for a menu event with no right press before it (long press,
  Ctrl+click on a Mac, a keyboard menu event) unless a drag or pinch is under way, and swallows the event a keyboard
  opening just made; `onKey` (Shift+F10, ContextMenu) on the box.
- `components/Inl/useChartLegend.tsx`: a store of the legend as laid out (`LegendKeysStore`, a new value only when
  `data-legend`'s JSON changes); `popover` also renders `MenuSlot`, which fetches the part `chartMenu` without a wait
  once a legend is drawn and asks for it with its wait while a menu is open on its key; `Pop.back` (the focus back to
  the legend key after the colour popover).
- The part `chartMenu` (`menuPart.ts` → `menuParts.ts`): `ChartMenu.tsx` (Plotter.module.css `contextMenu`,
  `contextMenuHeader`, `contextMenuItem`, `contextMenuSep`, the plotter's icons) and `LegendKeys.tsx`; styles `.ctxMenu`,
  `.ctxItem`, `.legendKeys`, `.legendKey` in InlResults.module.css.
- `plotNotes.ts`: `askNoteAt`, `noteAsked`, `takeNoteAsk`; `useChartNotes.tsx` asks for the part `notes` while a note
  is asked on its key; `ChartNotes.tsx` takes the ask (`tryAsk`, after a frame is laid out) and opens the editor.
- `FigureButton.tsx`: `canExportShown`, `exportShown` (the toolbar button's press).
- Words: `lib/ui/i18n/inlMenu.ts` / `inlMenuNb.ts` (registered by `lib/ui/i18nRegister/inlMenu.ts`, Norwegian in
  the loader of `i18nRegister/inl.ts` and in `translations.ts`); `inl.part.chartMenu` in inl.ts / inlNb.ts (the part
  is not called `menu`: `inl.part.menu` is already the log file's menu, "File {file}").

## Checks

- `npm run ui -- --area toolbar,plotview,plotlooks,annotate,a11y,bjs`: **628 PASS, no FAIL** (bjs 3, toolbar 30,
  plotview 391, plotlooks 71, annotate 69, a11y 64). New checks in `scripts/harness/inl/ui-k13c.mjs`, hooked into the
  areas as ui-k13b.mjs (and `--area k13c` runs them alone): toolbar 2 (`k13cExport`), plotview 21 (`k13cMenu`: light,
  dark, High Contrast at 1440×900 and a long press at 390×844), plotlooks 15 (`k13cLegend`: 1440 light EN, 1440 dark
  NB, 390 High Contrast EN), annotate 4 (`k13cNote`), a11y 3 (`k13cA11y`: axe with the legend's keys focused and the
  menu open, light EN, dark NB, High Contrast EN: 0 violations of any impact).
- B-JS **111.4 kB** in the areas' run, **111.6 kB** in the last `--area k13c,bjs` run after the part's rename (with K19a's
  work of the moment in the tree; 110.8 before; ≤ 112). A first version with the whole of chartMenu.ts in the first load measured
  111.8 kB; the keys that open the menu moved to `menuKeys.ts`. Per module: usePlotView.ts 2.83 → about 3.2 kB,
  useChartLegend.tsx 1.70 → about 2.0 kB; the menu, the legend's keys and their words are the part `chartMenu`.
- Unit tests: `chartMenu.test.ts` 8 of 8. Node 22 (TZ=Europe/Oslo), the whole suite: 2 347 tests, 2 343 pass, 3
  skipped, 1 fail: the plotter's sliced analysis 10 ms yield (`lib/plotter/worker/sliced.test.ts`, known load-sensitive),
  2 of 2 when rerun alone. The last `--area k13c,bjs` run (after the rename): 49 PASS, no FAIL.
- `npm run check:repo`: 9 checks pass (the first run found `inl.part.menu` defined twice; renamed). `npm run
  typecheck`: both configs pass.
- Screenshots looked at (scripts/harness/inl/out): `k13c-legend-1440-light.png`, `-1440-dark.png`, `-390-hc.png`
  (the ring on the focused entry), `k13c-legend-colour-light.png`, `k13c-menu-light|dark|hc.png` (the first item's
  tint, Back faded), `k13c-menu-phone-dark.png` (inside the window at 390 px), `k13c-note.png`.

## Left

- **BL471** (notes in the Traces tab) waits for the FFT coordinator's answer (part of BL464?).
- A **shared kit (BL464)** would need from the plotter's `CanvasContextMenu.tsx`, which this step could not import
  unchanged (its props are the plotter's model: markers, Send to FFT, alignment, clock items): a generic menu taking a
  header and a list of items (id, label, icon, `why` for a disabled one, run), with what the analyser's has and the
  plotter's lacks: the first item focused, ↓ ↑ Home End skipping disabled items, Escape and Tab giving the focus back,
  `position: fixed` kept inside the window (`menuPlace`), a scroll or resize closing it, disabled and focus looks
  (`.ctxItem`). The plotter's opens from its own pointer hook (a right click under 8 px); the analyser's from
  usePlotView.ts. Both could then share ChartMenu's shell; each tool keeps its own items.
- The plotter's long press places a cursor (docs/plotter/ux.md §10); the analyser has no cursors, so its long press
  opens the menu. A real phone was not tried: the check dispatches the browser's `contextmenu` (a PointerEvent with
  `pointerType: 'touch'`) as Chrome on Android sends after a long press.
- "Add a note here" from the legend's keys (Shift+F10 on an entry) is disabled: the legend's keys do not know the
  panel under the entry; the menu opened on the chart itself has it.
- The menu's header shows the values at the point without units (the panels carry none); the chart's own hover
  readout has them.

## For the coordinator to merge

- Backlog: BL431 and BL454 done in K13c → done-inl.md ("K13c, notes-K13c.md"). BL464's row: add "the chart menu's
  shell (ChartMenu.tsx: keys, placing, disabled reasons) beside the plotter's CanvasContextMenu.tsx; notes-K13c.md".
- backlog-sweep.md: K13c done (BL431, BL454; BL471 still waits for the FFT coordinator); B-JS 111.4 kB at K13c.
- modules.md (lib/inl/plot): `chartMenu.ts` (K13c: `panelValueAt`, `menuNumber`, `menuTrace`, `menuStep`,
  `legendStep`, `menuPlace`; the part `chartMenu`) with chartMenu.test.ts; `menuKeys.ts` (`isMenuKey`, `keyMenuPoint`;
  first load, usePlotView.ts).
- modules-page-view.md: usePlotView.ts K13c (the right click without a drag, the long press, Shift+F10 / ContextMenu
  → `openChartMenu`; the browser's menu still only off the plot areas); useChartLegend.tsx K13c (`LegendKeysStore`,
  `MenuSlot` in `popover`, `Pop.back`); new lines: `menuStore.ts` (`MenuAt`, `openChartMenu`, `closeChartMenu`,
  `chartMenuOpen`, `useChartMenu`), `menuPart.ts` / `menuParts.ts` (the part `chartMenu`), `ChartMenu.tsx`
  (`inl-chart-menu` with `data-key`, `data-trace`, `data-keyboard`; items `inl-menu-fit|back|props|hide|note|export`),
  `LegendKeys.tsx` (`inl-legend-keys`, `inl-legend-key-<id>` with `data-trace`, `inl-legend-key-more`).
- modules-page.md (or its notes part): plotNotes.ts `askNoteAt`, `noteAsked`, `takeNoteAsk`; useChartNotes.tsx asks
  for `notes` on an ask; ChartNotes.tsx `tryAsk`; FigureButton.tsx `canExportShown`, `exportShown`; lazyPart.tsx
  PartName `chartMenu`.
- modules-harness*.md: ui-k13c.mjs (`k13cLegend` plotlooks, `k13cMenu` plotview, `k13cNote` annotate, `k13cExport`
  toolbar, `k13cA11y` a11y; `--area k13c` runs them alone).
- Words (EN/NB): `inl.menu.*` (label, fit, back, noBack, props, noTrace, hide, show, note, notesFull, noteOff, export,
  at) and `inl.legendKeys.label`, `.more` in inlMenu.ts / inlMenuNb.ts; `inl.part.chartMenu` (inl.ts / inlNb.ts).
