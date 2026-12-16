# X2b-1b notes: the new keys and the key hints

Step X2b-1b of the FFT plan's X2 ([notes-X2b-1a.md](notes-X2b-1a.md) §5, [notes-X2-research.md](notes-X2-research.md)
§7): the key table's remaining rows on the router of X2b-1a, and every button that has a key takes it from the table.

## 1. Room in B-JS first

B-JS was 251.466 kB (the build's script list, gzip 9) of 251.475. The research's candidate, the store's `auto` DocAction,
was already `a.edit(doc)` (a few bytes). A source-map count of the first load's code (a temporary `next.config.mjs`
with `productionBrowserSourceMaps`, removed) showed lib/fft/data/open.ts and what only it pulled in (the readers'
dispatcher: pairing, pasted text, read problems and their fixes, the page's own read) on the first load, though every
one of them runs only after a file, a paste or a kept file's read. Now:

- `OPEN_ACCEPT` is in the new lib/fft/data/accept.ts (open.ts re-exports it), so the page's file inputs do not load open.ts;
- components/Fft/session.ts `loadOpen()` fetches open.ts by `await import`; useFftOpen.ts fetches it when the page is
  idle (`whenIdle`) and awaits it on a file, a paste or a recent file; `rereadKept` for a kept pasted text; a failed
  fetch says `fft.data.readerFailed` (EN, NB) in the Datasets section;
- lib/fft/worker/client.ts's read on the page (no worker) loads it by `await import`;
- `onUploadFiles` copies the FileList before its first `await` (an input clears its live list once the handler
  returns: without the copy no file opened; areas undo and a11y caught it).

**251.466 → 245.346 kB** (−6.1 kB) before any key; 246.453 kB at the end (the keys and hints +1.1 kB).

## 2. The new keys (each action returns false when it did nothing)

| Row | Registered in | What it does |
|---|---|---|
| `view.fitY` (Y) | usePlotKeys.ts, from usePlotView `fitY` | lib/fft/plot/scene.ts `fitYLim(scene, x)` (the scene chunk, through `ViewPainter.fitY`): min and max of the shown traces on the axis the view moves (the right one on Integrated noise) over the X range shown, padded by the plotter's `AUTO_Y_PAD` (7 %) on a linear axis, none on a log one; one zoom history entry (B goes back); false with no finite value |
| `view.zoomIn` / `view.zoomOut` (+ −, `=` as +) | usePlotKeys.ts, from usePlotView `zoomIn`/`zoomOut` | `wheelView` with a Mod+wheel notch (deltaY ∓100) at the plot area's centre, shown and committed as a wheel run (`wheel`: one entry after 250 ms without a step; held keys repeat into the same entry) |
| `tab.spectrum` … `tab.intnoise` (1–5) | PlotToolbar.tsx | PlotStage's `onTab` (Window opens its dock tab as a click does); false on the view shown |
| `strip.meter` (6) | FftTool.tsx (first load) | lib/fft/strip.ts `toggleMeter(store)` (`setMeter` moved there from stripView.ts, which re-exports it; label as `changeLabel`'s); false without a result; works before the strip's chunk loads |
| `file.export` (Mod+E) | ToolbarMenu.tsx `keyId` (PlotExports passes `file.export`) | opens the menu with the focus on its first item (`:scope > [role=group] button`: a bare `[role=group] button` matched the menu's own button, the toolbar being a group); if open, moves the focus there; false when disabled |

The plot rows (Y, + −) are `!` rows: off under the meter view. 1–6 and Mod+E are not.

## 3. Tooltips and aria-keyshortcuts

components/Fft/useFftKeys.ts adds `useMac()` (`useSyncExternalStore`, false while hydrating, so the static page and the
first client render agree) and `keyAttrs(id, mac)` → `{ hint, aria }`: `keyHint` for the tooltip ("Ctrl+Shift+Z /
Ctrl+Y", "⇧B" on a Mac) and the row's keys with Mod as Control or Meta for `aria-keyshortcuts`. Used by:
PlotViewBar (the tool and zoom words take `{key}`, EN and NB: "Zoom back ({key})", so the tooltip reads as before on
Windows and ⌘/⇧ on a Mac; Text has no key), PlotToolbar's tabs ("Spectrum (1)"), ToolbarMenu with `keyId` (Export:
"… (Ctrl+E)"), HeadlineStrip's meter toggle (FftTool passes `meterKeys`, so the lazy strip imports no page module) and
fftStore's UndoRedo. **Deviation:** Undo and Redo keep their step-only tooltips ("Undo Move label H3"), as the
plotter's; their keys are in `aria-keyshortcuts` only (a key in the tooltip would also change the text 15 harness files
compare exactly). The `keyHint` calls cost more than the written strings did, but well within the room found, so no written key string is left.

## 4. Harness and counts

Area `keys` (ui-keys.mjs): the two rounds add T, Y, +, −, B, B, 2 3 4 5 1, 6, 6, Ctrl+E; the guards add the new keys in
`#fft-fs`, with the Theory tab and (Y + −) under the meter view; a new check `tips` compares 18 controls'
`aria-keyshortcuts` and tooltip keys with lib/fft/keys.ts's `SPEC`, read from its source. 6 before the strip's chunk
loads is not tested (no cheap way to hold that chunk); it is registered in FftTool, on the first load.

Counts: npm test 1182 pass, 0 fail; FFT check 488 PASS, 0 FAIL, 1 XFAIL; the whole `npm run ui` 584 PASS, 0 FAIL
(583 before, plus `tips`); `npm run verify` passes; B-JS 251.466 kB before, 245.346 after step 0, **246.453 kB** at the
end (budget 251.475). Three area runs: the first found the FileList (undo, a11y) and the Export menu's focus (keys).

## 5. What X2b-2 needs

- The sheet (`?`, `help.shortcuts`) and the palette: `keyAttrs` and `useMac` are in useFftKeys.ts; the sheet's rows can
  show `keyHint(id, mac)`. `help.shortcuts` has no action yet (the router leaves `?` alone).
- Palette commands for Y, + −, 1–6 and Export can call the same actions: usePlotView's `fitY`, `zoomIn`, `zoomOut`,
  PlotStage's `onTab`, lib/fft/strip.ts `toggleMeter`, and the Export menu (ToolbarMenu's key action; a command could
  run the router's registered action for `file.export`).
- B-JS has 5.0 kB of room after this step.
