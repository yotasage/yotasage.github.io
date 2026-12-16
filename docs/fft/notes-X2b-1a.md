# X2b-1a notes: the page's keys on one router

Step X2b-1a of the FFT plan's X2 ([notes-X2-research.md](notes-X2-research.md) §7, [notes-X2a.md](notes-X2a.md) §1):
the page's existing key handlers moved onto one key router built on `lib/fft/keys.ts`, and their old listeners deleted.

## 1. The router (components/Fft/useFftKeys.ts)

- `useFftKeys(store)` (called once in FftTool) adds one window `keydown` listener (bubble, so a widget that handles a
  key and calls `preventDefault` wins through the guard's `defaultPrevented`). It calls `routeKey(e, { away: keysOff(),
  meter: strip.meter })` and runs the action registered for `row.id`; `preventDefault` unless the action returns
  `false`. A row with no action does nothing and leaves the key to the browser.
- Mod+O: where the guard leaves it alone (a field, the Theory tab, a held key) the router still `preventDefault`s it,
  as useOpenAnywhere did: never the browser's own Open file.
- **Registry API**: `useKeyActions(acts: Partial<Record<RunKeyId, KeyAction>>)`, `KeyAction = (e) => boolean | void`.
  The ids are read on the first render; each press runs the latest function (a ref). One part per id: the action is
  set on mount and deleted on unmount. A module-level `Map` (one FFT tool per page).

## 2. What moved where

| Row | Registered in | Notes |
|---|---|---|
| `view.fit/back/forward/tone/band`, `tool.pointer/pan/zoom/arrow` (R B Shift+B T Shift+T V H Z A) | usePlotKeys.ts | each returns false until the plot has a scene (`ready()`); the document listener keeps only Space held over the plot |
| `edit.undo`, `edit.redo` (Mod+Z, Mod+Shift+Z, Mod+Y) | useCoherent.tsx | false while Coherent setup is open (the old `blocked`); fftStore's `useUndoKeys` and `isTextEntry` are gone (`typesInto` covers SELECT too) |
| `cursor.a/b`, `peak.top/lower/higher` (C Shift+C P N Shift+N) | usePlotCursors.ts | false on a view without cursors; the document listener keeps only ← → on the focused canvas (listed-only rows) |
| `marker.pin` (M, Shift+M) | usePlotMarkers.ts | the controller has no key listener any more |
| `edit.delete` (Delete, Backspace) | PlotStage.tsx | one action: the notes part's `del` prop (NotesLayer), else usePlotMarkers' `del`, else usePlotCursors' `del` |
| `file.open` (Mod+O) | useOpenAnywhere.ts | clicks the page's input unless `theirs` (a field, a menu, list or dialog, or the Theory tab) |

**Delete's order** is today's: the selected note (not while its text is edited or the plot is inert), then the
selected marker, then the active cursor (on a view with cursors). It used to be decided by NotesLayer's capture listener
and `stopImmediatePropagation`; now it is one `||` chain in PlotStage. NotesLayer keeps its own capture listener for
the drag's Escape, Enter and F2 (`note.edit`, listed only) and Escape back to Pointer.

`keysOff()` (fftStore.tsx) is now only the Theory flag; Space (usePlotKeys) and `theirs` (useOpenAnywhere) call
keys.ts `typesInto`, so keys.ts is imported only by page modules and lands in the page chunk (−0.12 kB of B-JS).

## 3. Behaviour that changed (the guard's fixes)

- A plain letter inside an open menu, dialog, listbox or `[data-sheet]` no longer acts: R in the Export ▾ menu, V in
  the Coherent setup dialog. **keys.ts change**: the FFT's toolbar menus (ToolbarMenu.tsx) are disclosures whose panel
  is `role=group`, with the focus on the button, so `OWN_KEYS` did not see them; the menu's wrap is now
  `data-own-keys` while open and `OWN_KEYS` lists `[data-own-keys]`. keys.test.ts stays green.
- Plot rows do nothing under the meter view (Mod+Z still undoes there); ⌘ works as Mod on a Mac (Mod+Z with metaKey).
- Held keys follow the table: B, Shift+B, N, Shift+N and undo repeat (B and N did not before); the others act once per
  press (a held Delete no longer removes one marker after another).
- **keys.ts change 2**: Alt+C, Shift+Alt+C and Alt+M placed a cursor or pinned a marker at the exact bin under the
  pointer (Alt held is the hover's exact bin; areas `cursors` and `markers` use it), but were no rows of the table, so
  the router did not run them. They are rows now (`cursor.a! C Alt+C`, `cursor.b! Shift+C Shift+Alt+C`, `marker.pin! M
  Shift+M Alt+M`; keys.test.ts asserts them, `keyHint('marker.pin')` is "M / Shift+M / Alt+M"), also on a Mac (Option+C
  read by its place), which the old handler missed. 0.01 kB in the table; reading Alt in the router cost 0.09.

## 4. B-JS and counts

B-JS 250.8 kB before; with the router 251.68 kB (over). Then: Delete as one action in PlotStage instead of an ordered
list per id, keys.ts out of the shared fftStore chunk (−0.12), Alt+C and Alt+M as table rows instead of a reading in the
router (−0.08), the cursors' rows registered in loops with one shared `on()` check (−0.01): **251.464 kB** (the
build's script list, gzip 9). The budget is 0.75 × 335.3 = **251.475 kB** (perf shows it rounded as 251.5): 11 bytes
left. Inlining `routeKey` as `matchKey` + `keyMay` in the router cost 0.03 kB more, so it stays `routeKey`.

Counts: npm test 1182 pass, 0 fail (the plotter's timing test sliced.test.ts failed once under load in the first
`npm run verify`, passed alone and in the next); FFT check 488 PASS, 0 FAIL, 1 XFAIL; the whole `npm run ui` 583
PASS, 0 FAIL (573 before, plus area `keys` 10); the last B-JS trims after it (no change in behaviour) rechecked with
areas keys, cursors, markers and notes (94 PASS, 0 FAIL); `npm run verify` passes.

## 5. What X2b-1b needs

- **New rows**: register with `useKeyActions({ 'view.fitY': …, 'view.zoomIn': …, 'view.zoomOut': … })` in
  usePlotKeys.ts (a `ready()` check as the others), `tab.spectrum` … `tab.intnoise` where the plot's tab is set
  (PlotToolbar/PlotStage), `strip.meter` where the meter view is toggled (HeadlineStrip is lazy: register in a
  first-load part that dispatches the strip's action, or it will not answer before the strip loads), `file.export` to
  open `fft-export-menu`. One part per id. Each action returns false when it did nothing.
- **B-JS**: there is no room (11 bytes). Pay for the new actions first (the research's §5: the tooltips keep their written keys
  unless the `keyHint` calls are cheaper than the strings they replace; measure with the build's script list).
- **Tooltips and `aria-keyshortcuts`**: PlotViewBar.tsx's tool buttons (`key` per tool), fftStore.tsx `UndoRedo`
  ("Control+Z", "Control+Shift+Z Control+Y"), PlotToolbar's view tabs and the strip's meter button; `keyHint(id,
  isMacPlatform(navigator.platform))` for the text (it joins every key: cursor A's is "C / Alt+C"), ARIA's
  "Control+…"/"Meta+…" for the attribute.
- The harness area `keys` (scripts/harness/fft/ui-keys.mjs): add rows to `ROWS` (key, predicate on the state `st`)
  and the guards.
