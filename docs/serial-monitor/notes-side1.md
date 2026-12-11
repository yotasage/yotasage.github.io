# Side step 1: the colour picker shared, the serial icon

## What changed
- `components/Plotter/ColorSwatchPicker.tsx` → `components/UI/ColorSwatchPicker.tsx` (git mv), styled by its own
  `styles/ColorSwatchPicker.module.css` (3 kB) instead of `Plotter.module.css` (28 kB): each value is the `--pl-*`
  token with its `--ds-*` value as fallback, so it looks the same in the plotter and follows the site's theme elsewhere.
- `DEFAULT_PALETTES` and `CURATED_SWATCHES` moved from `lib/plotter/types.ts` to `lib/ui/swatches.ts`; `types.ts`
  re-exports `DEFAULT_PALETTES`. Importers updated: `components/Plotter/inspector/{Item,Span,Trace}Parts.tsx`.
- `Plotter.module.css` lost the `swatch*` classes and `.cssText` (unused elsewhere).
- `ToolIcon.tsx`: `'serial'` (a UART frame over a DE-9 connector with nine pins). No card.

## How it was checked
- typecheck, check:repo and build:export pass; npm test: failures only in S5a1's serial work and plotter timing under load.
- Picker opened in the plotter's trace Inspector in Light, Dark and HC, built before and after: computed styles of
  every part (with `::before`, hover, focus) equal, screenshots byte-identical.
- Plotter harness areas a11y, axe, inspector, inspectorNb, onehome, legend on that build: 78 PASS, 0 FAIL.

## For the coordinator to merge
- D90 | **The colour picker is shared:** `components/UI/ColorSwatchPicker.tsx`, `styles/ColorSwatchPicker.module.css`
  (`var(--pl-*, var(--ds-*))`), `lib/ui/swatches.ts`; swatch names keep `plotter.swatch.*` keys | Chosen 2026-12-09
  (side 1) | Users no longer load the plotter's stylesheet or types; identical in the plotter (measured).
- Module map: `components/UI/ColorSwatchPicker.tsx` (5.1 kB) with `styles/ColorSwatchPicker.module.css` and
  `lib/ui/swatches.ts`: colour picker (swatches, custom hex, keys) for colour rules (S5b), tile and logger colours (S5c).
- Updated: `docs/plotter/modules-page-a11y.md` and `modules-page-dialogs.md` (new path).
